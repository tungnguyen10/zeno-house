import { beforeEach, describe, expect, it, vi } from 'vitest'
import { streamText } from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { AiRuntimePolicy } from '../../../server/utils/ai-runtime'

import { AiModelPolicyError, AiQuotaDeniedError, AiQuotaStoreError, createQuotaFetch } from '../../../server/services/ai/quota-fetch'
import { AiQuotaObjectMissingError, __resetProviderCallQuotaState } from '../../../server/services/ai/provider-call-quota'

const { repo, telemetry } = vi.hoisted(() => ({
  repo: { reserve: vi.fn(), complete: vi.fn() },
  telemetry: vi.fn(),
}))
vi.mock('../../../server/repositories/ai/provider-calls', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../server/repositories/ai/provider-calls')>()),
  AiProviderCallRepository: repo,
}))
vi.mock('../../../server/utils/ai-telemetry', () => ({ emitAiTelemetry: telemetry }))

const PRIMARY = 'nvidia/nemotron-3-super-120b-a12b:free'
const FALLBACK = 'google/gemma-4-31b-it:free'
const SUBJECT = 'b'.repeat(64)
const URL_ = 'https://openrouter.ai/api/v1/chat/completions'

const policy = {
  globalDailyLimit: 40,
  globalMinuteLimit: 15,
  userDailyProviderLimit: 10,
  circuitCooldownMs: 90_500,
} as AiRuntimePolicy

function body(value: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }
}

function sse(text: string): Response {
  const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({
    id: 'gen-1', object: 'chat.completion.chunk', created: 1, model: PRIMARY,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`
  const payload = chunk({ role: 'assistant', content: text }, null) + chunk({}, 'stop') + 'data: [DONE]\n\n'
  return new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function makeFetch(
  baseFetch: typeof fetch,
  signal: AbortSignal = new AbortController().signal,
  onProviderSuccess?: () => Promise<void>,
) {
  return createQuotaFetch({
    event: { context: {}, path: '/api/ai/chat' } as never,
    provider: 'openrouter',
    subjectHash: SUBJECT,
    requestId: 'request-1',
    policy,
    allowedModels: new Set([PRIMARY, FALLBACK]),
    signal,
    baseFetch,
    onProviderSuccess,
  })
}

let reservations = 0
beforeEach(() => {
  vi.clearAllMocks()
  __resetProviderCallQuotaState()
  reservations = 0
  repo.reserve.mockImplementation(async () => ({
    allowed: true, reason: null, retryAfterSeconds: 0, reservationId: `res-${++reservations}`,
  }))
  repo.complete.mockResolvedValue(undefined)
})

describe('createQuotaFetch', () => {
  it('reserves once per outbound request', async () => {
    const baseFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))
    const quotaFetch = makeFetch(baseFetch)

    for (let i = 0; i < 3; i++) await quotaFetch(URL_, body({ model: PRIMARY, models: [FALLBACK] }))

    expect(repo.reserve).toHaveBeenCalledTimes(3)
    expect(repo.reserve).toHaveBeenCalledWith(expect.anything(), {
      provider: 'openrouter', model: PRIMARY, subjectHash: SUBJECT, requestId: 'request-1',
      dailyLimit: 40, minuteLimit: 15, userDailyLimit: 10, cooldownSeconds: 91,
    })
    expect(repo.complete.mock.calls.map(call => call[1])).toEqual([
      { reservationId: 'res-1', outcome: 'succeeded', httpStatus: 200 },
      { reservationId: 'res-2', outcome: 'failed', httpStatus: 500 },
      { reservationId: 'res-3', outcome: 'failed', httpStatus: 429 },
    ])
    const events = telemetry.mock.calls.map(call => call[1])
    expect(events).toHaveLength(3)
    for (const value of events) {
      expect(value).toMatchObject({ event: 'ai.provider_call', requestId: 'request-1', provider: 'openrouter' })
      expect(JSON.stringify(value)).not.toContain('messages')
    }
    expect(events.map(value => [value.outcome, value.httpStatus])).toEqual([
      ['succeeded', 200], ['failed', 500], ['failed', 429],
    ])
  })

  it('counts SDK retries', async () => {
    const baseFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'upstream' } }), {
        status: 500, headers: { 'content-type': 'application/json' },
      }))
      .mockResolvedValueOnce(sse('Xin chào'))
    const provider = createOpenAICompatible({
      name: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      fetch: makeFetch(baseFetch),
    })

    const result = streamText({ model: provider.chatModel(PRIMARY), prompt: 'hi', maxRetries: 1 })
    await expect(result.text).resolves.toBe('Xin chào')

    expect(baseFetch).toHaveBeenCalledTimes(2)
    expect(repo.reserve).toHaveBeenCalledTimes(2)
    expect(repo.complete.mock.calls.map(call => call[1].outcome)).toEqual(['failed', 'succeeded'])
  })

  it('does not send when denied', async () => {
    repo.reserve.mockResolvedValue({ allowed: false, reason: 'minute_quota', retryAfterSeconds: 12, reservationId: null })
    const baseFetch = vi.fn<typeof fetch>()

    const error = await makeFetch(baseFetch)(URL_, body({ model: PRIMARY })).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AiQuotaDeniedError)
    expect(error).toMatchObject({ reason: 'minute_quota', retryAfterSeconds: 12 })
    expect(baseFetch).not.toHaveBeenCalled()
    expect(repo.complete).not.toHaveBeenCalled()
    expect(telemetry).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      event: 'ai.provider_call', outcome: 'rejected', reason: 'minute_quota',
    }))
  })

  it.each([
    [{ model: 'openai/gpt-4o' }],
    [{ model: PRIMARY, models: ['openai/gpt-4o'] }],
    [{ messages: [] }],
  ])('blocks a paid model in the body: %j', async (value) => {
    const baseFetch = vi.fn<typeof fetch>()
    await expect(makeFetch(baseFetch)(URL_, body(value))).rejects.toBeInstanceOf(AiModelPolicyError)
    expect(repo.reserve).not.toHaveBeenCalled()
    expect(baseFetch).not.toHaveBeenCalled()
  })

  it('blocks a body that is not JSON', async () => {
    const baseFetch = vi.fn<typeof fetch>()
    await expect(makeFetch(baseFetch)(URL_, { method: 'POST', body: 'not json' }))
      .rejects.toBeInstanceOf(AiModelPolicyError)
    expect(repo.reserve).not.toHaveBeenCalled()
  })

  it('aborted', async () => {
    const controller = new AbortController()
    const baseFetch = vi.fn<typeof fetch>((_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const pending = makeFetch(baseFetch, controller.signal)(URL_, { ...body({ model: PRIMARY }), signal: controller.signal })
    await vi.waitFor(() => expect(baseFetch).toHaveBeenCalled())
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(repo.complete).toHaveBeenCalledWith(expect.anything(), {
      reservationId: 'res-1', outcome: 'aborted', httpStatus: null,
    })
  })

  it('does not send when the turn is aborted during reserve', async () => {
    const controller = new AbortController()
    repo.reserve.mockImplementation(async () => {
      controller.abort()
      return { allowed: true, reason: null, retryAfterSeconds: 0, reservationId: 'res-1' }
    })
    const baseFetch = vi.fn<typeof fetch>()

    await expect(makeFetch(baseFetch, controller.signal)(URL_, body({ model: PRIMARY })))
      .rejects.toMatchObject({ name: 'AbortError' })
    expect(baseFetch).not.toHaveBeenCalled()
    expect(repo.complete).toHaveBeenCalledWith(expect.anything(), {
      reservationId: 'res-1', outcome: 'aborted', httpStatus: null,
    })
  })

  it('passes the turn signal to the request even when the SDK gives none', async () => {
    const controller = new AbortController()
    let seen: AbortSignal | undefined
    const baseFetch = vi.fn<typeof fetch>((_input, init) => new Promise<Response>((_resolve, reject) => {
      seen = init?.signal ?? undefined
      seen?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const pending = makeFetch(baseFetch, controller.signal)(URL_, body({ model: PRIMARY }))
    await vi.waitFor(() => expect(baseFetch).toHaveBeenCalled())
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(seen?.aborted).toBe(true)
    expect(repo.complete).toHaveBeenCalledWith(expect.anything(), {
      reservationId: 'res-1', outcome: 'aborted', httpStatus: null,
    })
  })

  it('does not send when the quota functions are missing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    repo.reserve.mockRejectedValue(new AiQuotaObjectMissingError())
    const baseFetch = vi.fn<typeof fetch>()

    await expect(makeFetch(baseFetch)(URL_, body({ model: PRIMARY })))
      .rejects.toBeInstanceOf(AiQuotaObjectMissingError)
    expect(baseFetch).not.toHaveBeenCalled()
    expect(repo.complete).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('marks a network error as failed', async () => {
    const baseFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'))
    await expect(makeFetch(baseFetch)(URL_, body({ model: PRIMARY }))).rejects.toThrow('fetch failed')
    expect(repo.complete).toHaveBeenCalledWith(expect.anything(), {
      reservationId: 'res-1', outcome: 'failed', httpStatus: null,
    })
  })

  it('keeps the response when complete fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    repo.complete.mockRejectedValue(new Error('db down'))
    const response = await makeFetch(vi.fn<typeof fetch>().mockResolvedValue(new Response('ok')))(
      URL_, body({ model: PRIMARY }),
    )
    expect(response.status).toBe(200)
    expect(warn).toHaveBeenCalledWith('[ai] PROVIDER_CALL_COMPLETE_FAILED')
    warn.mockRestore()
  })

  it('I-1: reports the first ok response once, before it is returned, so the next step sees a closed circuit', async () => {
    const order: string[] = []
    const onProviderSuccess = vi.fn(async () => {
      order.push('success')
    })
    const baseFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    const quotaFetch = makeFetch(baseFetch, undefined, onProviderSuccess)

    await quotaFetch(URL_, body({ model: PRIMARY }))
    expect(onProviderSuccess).not.toHaveBeenCalled()
    await quotaFetch(URL_, body({ model: PRIMARY }))
    order.push('returned')
    await quotaFetch(URL_, body({ model: PRIMARY }))

    expect(onProviderSuccess).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['success', 'returned'])
  })

  it('I-1: a failing success report does not change the response', async () => {
    const response = await makeFetch(
      vi.fn<typeof fetch>().mockResolvedValue(new Response('ok')), undefined, () => Promise.reject(new Error('db down')),
    )(URL_, body({ model: PRIMARY }))
    expect(response.status).toBe(200)
  })

  it('M-5: a database error from our own reserve call is an AiQuotaStoreError, not a provider error', async () => {
    const cause = new Error('canceling statement due to lock timeout')
    repo.reserve.mockRejectedValue(cause)
    const baseFetch = vi.fn<typeof fetch>()

    const error = await makeFetch(baseFetch)(URL_, body({ model: PRIMARY })).catch((value: unknown) => value)
    expect(error).toBeInstanceOf(AiQuotaStoreError)
    expect((error as AiQuotaStoreError).cause).toBe(cause)
    expect(baseFetch).not.toHaveBeenCalled()
  })
})
