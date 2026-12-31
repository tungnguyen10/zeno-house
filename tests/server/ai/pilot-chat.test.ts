import { vi } from 'vitest'
import type { H3Event } from 'h3'
import { streamText } from 'ai'
import type { AiReadAnswer, AiStreamEvent } from '~/types/ai'
import { parseAiSseFrames } from '~/composables/useAiChat'
import { streamAiChat } from '../../../server/services/ai/chat'
import { classifyFailure, PILOT_SUGGESTIONS, streamPilotTurn, type PilotChatDeps } from '../../../server/services/ai/pilot-chat'
import { AiModelPolicyError } from '../../../server/services/ai/quota-fetch'
import { __resetProviderCallQuotaState } from '../../../server/services/ai/provider-call-quota'
import { buildPilotTools } from '../../../server/services/ai/pilot-tools'
import { detectIntent, normalizeText } from '../../../server/services/ai/read'
import { BI_AS_OF_INSTANT } from '../../__fixtures__/property/finance'
import { makeFakePorts, owner, stubCapabilities } from './read/fake-ports'

const { rpc, telemetry, conversations } = vi.hoisted(() => ({
  rpc: vi.fn(),
  telemetry: vi.fn(),
  conversations: { beginTurn: vi.fn(), appendAssistantMessage: vi.fn() },
}))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc })),
  serverSupabaseClient: vi.fn(() => ({ rpc })),
}))
vi.mock('../../../server/utils/ai-telemetry', () => ({ emitAiTelemetry: telemetry }))
vi.mock('../../../server/services/ai/conversations', () => ({ AiConversationService: conversations }))
vi.mock('../../../server/services/ai/pilot-tools', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../server/services/ai/pilot-tools')>()
  return { ...actual, buildPilotTools: vi.fn(actual.buildPilotTools) }
})
vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>()
  return { ...actual, streamText: vi.fn(actual.streamText) }
})

const PRIMARY = 'nvidia/nemotron-3-super-120b-a12b:free'
const DETERMINISTIC = 'Vĩnh Tân còn mấy phòng trống'
const LLM_QUESTION = 'Giải thích cách đọc báo cáo giúp tôi'
const FALLBACK_PREFIX = 'Trợ lý chưa thể trả lời câu này lúc này. Bạn có thể hỏi:'
const now = Date.parse(BI_AS_OF_INSTANT)

type ReserveRow = { allowed: boolean, reason: string | null, retry_after_seconds: number, reservation_id: string | null }
let reserveResult: () => { data: ReserveRow[] | null, error: { code: string, message: string } | null }
let reservations = 0
let runtime: Record<string, unknown>
const fetchMock = vi.fn<typeof fetch>()

function rpcNames(name: string): number {
  return rpc.mock.calls.filter(call => call[0] === name).length
}

function sse(text: string): Response {
  const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({
    id: 'gen-1', object: 'chat.completion.chunk', created: 1, model: PRIMARY,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`
  return new Response(chunk({ role: 'assistant', content: text }, null) + chunk({}, 'stop') + 'data: [DONE]\n\n', {
    status: 200, headers: { 'content-type': 'text/event-stream' },
  })
}

function toolCallResponse(): Response {
  const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({
    id: 'gen-0', object: 'chat.completion.chunk', created: 1, model: PRIMARY,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`
  const call = { index: 0, id: 'call_1', type: 'function', function: { name: 'list_buildings', arguments: '{}' } }
  return new Response(chunk({ role: 'assistant', tool_calls: [call] }, null) + chunk({}, 'tool_calls') + 'data: [DONE]\n\n', {
    status: 200, headers: { 'content-type': 'text/event-stream' },
  })
}

function makeEvent(): H3Event {
  return { method: 'POST', path: '/api/ai/chat', context: {}, waitUntil: vi.fn() } as unknown as H3Event
}

function deps(extra: Partial<PilotChatDeps> = {}): PilotChatDeps {
  return { ports: makeFakePorts({ dashboards: {} }), now: () => now, ...extra }
}

async function readEvents(response: Response): Promise<AiStreamEvent[]> {
  return parseAiSseFrames(await response.text()).events
}

function answerOf(events: AiStreamEvent[]): AiReadAnswer {
  const answers = events.filter(e => e.type === 'answer')
  expect(answers).toHaveLength(1)
  return (answers[0] as { answer: AiReadAnswer }).answer
}

function answerTelemetry() {
  return telemetry.mock.calls.map(call => call[1]).filter(value => value.event === 'ai.answer')
}

function expectUnavailable(events: AiStreamEvent[], reason: string) {
  expect(events.some(e => e.type === 'error')).toBe(false)
  const answer = answerOf(events)
  expect(answer.kind).toBe('unavailable')
  expect(answer.text.startsWith(FALLBACK_PREFIX)).toBe(true)
  expect(answer.choices).toHaveLength(3)
  expect(answer.links.length).toBeGreaterThan(0)
  expect(answerTelemetry().at(-1)).toMatchObject({ answerKind: 'unavailable', reason })
}

beforeEach(() => {
  vi.clearAllMocks()
  __resetProviderCallQuotaState()
  stubCapabilities()
  reservations = 0
  runtime = {
    aiChatEnabled: true, aiReadPilot: true, aiModelEnabled: true, aiProvider: 'openrouter',
    aiOpenrouterApiKey: 'key', public: {},
  }
  vi.stubGlobal('useRuntimeConfig', () => runtime)
  vi.stubGlobal('getRequestHeader', () => undefined)
  vi.stubGlobal('setResponseHeader', vi.fn())
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => sse('Xin chào'))
  vi.stubGlobal('fetch', fetchMock)
  reserveResult = () => ({
    data: [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: `res-${++reservations}` }],
    error: null,
  })
  rpc.mockImplementation(async (name: string) => {
    switch (name) {
      case 'consume_ai_rate_limit': return { data: [{ allowed: true, remaining: 10, retry_after_seconds: 0 }], error: null }
      case 'acquire_ai_provider_request': return { data: [{ allowed: true, reason: null, retry_after_seconds: 0 }], error: null }
      case 'record_ai_provider_outcome': return { data: null, error: null }
      case 'reserve_ai_provider_call': return reserveResult()
      case 'complete_ai_provider_call': return { data: true, error: null }
      default: throw new Error(`unexpected rpc ${name}`)
    }
  })
  conversations.beginTurn.mockImplementation(async (_e, _u, input: { content: string }) => ({
    conversation: { id: 'conversation-1' },
    userMessage: { id: 'message-1' },
    messages: [{ role: 'user', content: input.content }],
  }))
  conversations.appendAssistantMessage.mockResolvedValue(null)
})

describe('streamPilotTurn', () => {
  it('answers deterministically without provider or quota', async () => {
    const response = await streamPilotTurn(makeEvent(), owner, { message: DETERMINISTIC }, deps())
    const events = await readEvents(response)

    expect(response.status).toBe(200)
    expect(answerOf(events)).toMatchObject({ kind: 'answer', source: 'deterministic' })
    expect(events[0]).toEqual({ type: 'text-delta', text: answerOf(events).text })
    expect(events.at(-1)).toMatchObject({
      type: 'done', conversationId: 'conversation-1', model: 'deterministic', provider: 'internal', fallbackUsed: false,
    })
    expect(rpcNames('reserve_ai_provider_call')).toBe(0)
    expect(rpcNames('acquire_ai_provider_request')).toBe(0)
    expect(rpcNames('record_ai_provider_outcome')).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(conversations.appendAssistantMessage).toHaveBeenCalledWith(
      expect.anything(), owner, 'conversation-1', answerOf(events).text,
      expect.objectContaining({ model: 'deterministic', tools: [], failed: false }),
    )
    expect(answerTelemetry()).toEqual([expect.objectContaining({ answerKind: 'answer', source: 'deterministic', intent: 'occupancy' })])
  })

  it('BI-08 quota exhausted: unavailable with HTTP 200, then a deterministic question still answers', async () => {
    reserveResult = () => ({ data: [{ allowed: false, reason: 'daily_quota', retry_after_seconds: 60, reservation_id: null }], error: null })

    const first = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expect(first.status).toBe(200)
    expectUnavailable(await readEvents(first), 'QUOTA_EXHAUSTED')
    expect(rpcNames('reserve_ai_provider_call')).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
    // No request reached the provider: the circuit is not charged with a failure.
    expect(rpcNames('record_ai_provider_outcome')).toBe(0)

    const second = await streamPilotTurn(makeEvent(), owner, { message: DETERMINISTIC }, deps())
    expect(answerOf(await readEvents(second)).kind).toBe('answer')
    expect(rpcNames('reserve_ai_provider_call')).toBe(1)
  })

  it('BI-08 model off: unavailable without fetch', async () => {
    runtime.aiModelEnabled = false
    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expectUnavailable(await readEvents(response), 'MODEL_DISABLED')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpcNames('reserve_ai_provider_call')).toBe(0)
    expect(streamText).not.toHaveBeenCalled()
  })

  it('BI-08 chat kill switch still answers 503', async () => {
    runtime.aiChatEnabled = false
    await expect(streamAiChat(makeEvent(), owner, { message: DETERMINISTIC })).rejects.toMatchObject({ statusCode: 503 })
    await expect(streamPilotTurn(makeEvent(), owner, { message: DETERMINISTIC }, deps())).rejects.toMatchObject({ statusCode: 503 })
    expect(conversations.beginTurn).not.toHaveBeenCalled()
  })

  it('BI-08 timeout: the turn deadline aborts the request and the answer is unavailable', async () => {
    const controller = new AbortController()
    const createTurnDeadline = vi.fn(() => controller.signal)
    fetchMock.mockImplementation((_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))

    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps({ createTurnDeadline }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    controller.abort()
    const events = await readEvents(response)

    expect(createTurnDeadline).toHaveBeenCalledWith(25_000)
    expect(response.status).toBe(200)
    expectUnavailable(events, 'TIMEOUT')
    expect(rpc).toHaveBeenCalledWith('complete_ai_provider_call', expect.objectContaining({ p_outcome: 'aborted' }))
    // The deadline is the SDK abort signal too.
    expect(vi.mocked(streamText).mock.calls[0]![0].abortSignal).toBe(controller.signal)
    // …and the signal every pilot tool checks.
    expect(vi.mocked(buildPilotTools).mock.calls[0]![0].signal).toBe(controller.signal)
    await vi.waitFor(() => expect(rpcNames('record_ai_provider_outcome')).toBe(1))
    expect(rpc).toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false }))
  })

  it('quota table missing: unavailable with QUOTA_UNAVAILABLE, never a 500', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    reserveResult = () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })

    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expect(response.status).toBe(200)
    expectUnavailable(await readEvents(response), 'QUOTA_UNAVAILABLE')
    expect(fetchMock).not.toHaveBeenCalled()

    // The LLM path stays closed without asking the database again.
    const again = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expectUnavailable(await readEvents(again), 'QUOTA_UNAVAILABLE')
    expect(rpcNames('reserve_ai_provider_call')).toBe(1)

    // Deterministic answers are not affected.
    const deterministic = await streamPilotTurn(makeEvent(), owner, { message: DETERMINISTIC }, deps())
    expect(answerOf(await readEvents(deterministic)).kind).toBe('answer')
    warn.mockRestore()
  })

  it('paid primary blocked: unavailable without fetch', async () => {
    runtime.aiAllowPaidPrimary = true
    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expectUnavailable(await readEvents(response), 'PAID_MODEL_BLOCKED')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('provider error: unavailable, keeps the streamed text, no error event', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 500 }))
    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    expectUnavailable(await readEvents(response), 'PROVIDER_ERROR')
    await vi.waitFor(() => expect(rpcNames('record_ai_provider_outcome')).toBe(1))
  })

  it('answers through the model with quota per request and the circuit record', async () => {
    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())
    const events = await readEvents(response)

    expect(events.filter(e => e.type === 'text-delta').map(e => (e as { text: string }).text).join('')).toBe('Xin chào')
    expect(events.some(e => e.type === 'answer' || e.type === 'error')).toBe(false)
    expect(events.at(-1)).toMatchObject({ type: 'done', provider: 'openrouter', model: PRIMARY })
    expect(rpcNames('reserve_ai_provider_call')).toBe(1)
    expect(rpcNames('acquire_ai_provider_request')).toBe(0)
    await vi.waitFor(() => expect(rpcNames('record_ai_provider_outcome')).toBe(1))
    expect(rpc).toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: true }))
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalledWith(
      expect.anything(), owner, 'conversation-1', 'Xin chào', expect.objectContaining({ model: PRIMARY, failed: false }),
    ))
  })

  it('a tool round is a second provider request with its own quota slot', async () => {
    fetchMock
      .mockResolvedValueOnce(toolCallResponse())
      .mockResolvedValueOnce(sse('Có 3 tòa.'))

    const events = await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    expect(events.filter(e => e.type === 'tool-status')).toEqual([
      { type: 'tool-status', tool: 'list_buildings', status: 'started' },
      expect.objectContaining({ type: 'tool-status', tool: 'list_buildings', status: 'succeeded' }),
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(rpcNames('reserve_ai_provider_call')).toBe(2)
    const second = JSON.parse(String(fetchMock.mock.calls[1]![1]!.body)) as { messages: Array<{ role: string, content: unknown }> }
    const toolMessage = second.messages.find(m => m.role === 'tool')
    expect(JSON.stringify(toolMessage)).toContain('building_list')
  })

  it('circuit: a later step refused by our own minute quota is not a provider failure', async () => {
    let calls = 0
    reserveResult = () => (++calls === 1
      ? { data: [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: 'res-1' }], error: null }
      : { data: [{ allowed: false, reason: 'minute_quota', retry_after_seconds: 30, reservation_id: null }], error: null })
    fetchMock.mockResolvedValueOnce(toolCallResponse())

    const events = await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    expectUnavailable(events, 'QUOTA_EXHAUSTED')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(rpcNames('reserve_ai_provider_call')).toBe(2)
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalled())
    expect(rpc).not.toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false }))
  })

  it('I-1 circuit half-open: the probe turn closes the circuit after its first ok response, so its tool step is allowed', async () => {
    // Simulates reserve_ai_provider_call over a half-open circuit: the first reservation takes the probe lease;
    // until a success is recorded every later reservation is refused with circuit_open.
    let circuit: 'half-open' | 'probing' | 'closed' = 'half-open'
    reserveResult = () => {
      if (circuit === 'probing') {
        return { data: [{ allowed: false, reason: 'circuit_open', retry_after_seconds: 30, reservation_id: null }], error: null }
      }
      if (circuit === 'half-open') circuit = 'probing'
      return { data: [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: `res-${++reservations}` }], error: null }
    }
    const baseRpc = rpc.getMockImplementation()!
    rpc.mockImplementation(async (name: string, args: { p_succeeded?: boolean }) => {
      if (name === 'record_ai_provider_outcome' && args.p_succeeded) circuit = 'closed'
      return baseRpc(name, args)
    })
    fetchMock
      .mockResolvedValueOnce(toolCallResponse())
      .mockResolvedValueOnce(sse('Có 3 tòa.'))

    const events = await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    expect(events.some(e => e.type === 'answer')).toBe(false)
    expect(events.filter(e => e.type === 'text-delta').map(e => (e as { text: string }).text).join('')).toBe('Có 3 tòa.')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(circuit).toBe('closed')
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalled())
    // One success per turn, not one per step and not again at the end of the turn.
    expect(rpcNames('record_ai_provider_outcome')).toBe(1)
  })

  it('I-1 circuit rule: an ok step then a provider failure records one success and one failure', async () => {
    fetchMock
      .mockResolvedValueOnce(toolCallResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 502 }))

    expectUnavailable(await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())), 'PROVIDER_ERROR')
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalled())
    const records = rpc.mock.calls.filter(call => call[0] === 'record_ai_provider_outcome').map(call => call[1].p_succeeded)
    expect(records).toEqual([true, false])
  })

  it('M-5 circuit: a database error from our own reserve after a sent request is not a provider failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let calls = 0
    reserveResult = () => (++calls === 1
      ? { data: [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: 'res-1' }], error: null }
      : { data: null, error: { code: '55P03', message: 'canceling statement due to lock timeout' } })
    fetchMock.mockResolvedValueOnce(toolCallResponse())

    const events = await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    expectUnavailable(events, 'QUOTA_UNAVAILABLE')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalled())
    expect(rpc).not.toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false }))
    warn.mockRestore()
  })

  it('telemetry keeps a paid model apart from an unconfirmed one', () => {
    const deadline = new AbortController().signal
    expect(classifyFailure(new AiModelPolicyError('openai/gpt-4o'), deadline)).toBe('PAID_MODEL_BLOCKED')
    expect(classifyFailure({ cause: new AiModelPolicyError('foo/bar:free') }, deadline)).toBe('UNCONFIRMED_MODEL')
    expect(classifyFailure(new AiModelPolicyError(null), deadline)).toBe('UNCONFIRMED_MODEL')
  })

  it('circuit: a timeout while a tool reads the database is not a provider failure', async () => {
    const controller = new AbortController()
    const ports = makeFakePorts({ dashboards: {} })
    ports.listBuildingRefs.mockImplementation(() => new Promise((_resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    fetchMock.mockResolvedValueOnce(toolCallResponse())

    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps({ ports, createTurnDeadline: () => controller.signal }))
    await vi.waitFor(() => expect(ports.listBuildingRefs).toHaveBeenCalled())
    controller.abort()
    expectUnavailable(await readEvents(response), 'TIMEOUT')
    await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalled())
    expect(rpc).not.toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false }))
  })

  it('circuit: a timeout while the provider streams the body is a provider failure; streamed text stays', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(async (_input, init) => {
      const first = `data: ${JSON.stringify({
        id: 'gen-1', object: 'chat.completion.chunk', created: 1, model: PRIMARY,
        choices: [{ index: 0, delta: { role: 'assistant', content: 'Đang' }, finish_reason: null }],
      })}\n\n`
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(first))
          // Never closes; only the request signal ends it.
          init?.signal?.addEventListener('abort', () => stream.error(new DOMException('Aborted', 'AbortError')))
        },
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    })

    const response = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps({ createTurnDeadline: () => controller.signal }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 20))
    controller.abort()
    const events = await readEvents(response)

    expectUnavailable(events, 'TIMEOUT')
    const deltas = events.filter(e => e.type === 'text-delta').map(e => (e as { text: string }).text)
    expect(deltas).toEqual(['Đang'])
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false })))
  })

  it('circuit: a provider 5xx is a provider failure', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 502 }))
    expectUnavailable(await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps())), 'PROVIDER_ERROR')
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('record_ai_provider_outcome', expect.objectContaining({ p_succeeded: false })))
  })

  it('a failed turn leaves no unhandled rejection', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 500 }))
      await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))
      const controller = new AbortController()
      fetchMock.mockImplementation((_input, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }))
      const timedOut = await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps({ createTurnDeadline: () => controller.signal }))
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
      controller.abort()
      await readEvents(timedOut)
      await vi.waitFor(() => expect(conversations.appendAssistantMessage).toHaveBeenCalledTimes(2))
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(unhandled).not.toHaveBeenCalled()
    }
    finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  it('redacts personal data before the model sees it', async () => {
    const response = await streamPilotTurn(makeEvent(), owner, { message: `${LLM_QUESTION}, gọi 0912345678` }, deps())
    await readEvents(response)
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as { messages: Array<{ content: unknown }> }
    const serialized = JSON.stringify(sent.messages)
    expect(serialized).not.toContain('0912345678')
    expect(serialized).toContain('[đã ẩn]')
  })

  it('budget: no retries, three steps, output tokens clamped to 600–1200', async () => {
    runtime.aiMaxOutputTokens = 4000
    await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))
    runtime.aiMaxOutputTokens = 100
    await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    const [high, low] = vi.mocked(streamText).mock.calls.map(call => call[0])
    expect(high!.maxRetries).toBe(0)
    expect(high!.maxOutputTokens).toBe(1200)
    expect(low!.maxOutputTokens).toBe(600)
    const stopWhen = high!.stopWhen as (input: { steps: unknown[] }) => boolean
    expect(stopWhen({ steps: [{}, {}] })).toBe(false)
    expect(stopWhen({ steps: [{}, {}, {}] })).toBe(true)
  })

  it('no plan tools in pilot even with mutation planning on', async () => {
    Object.assign(runtime, { aiMutationPlanningEnabled: true, aiReadToolsEnabled: true, aiInvoicePaymentEnabled: true })
    await readEvents(await streamPilotTurn(makeEvent(), owner, { message: LLM_QUESTION }, deps()))

    const tools = vi.mocked(streamText).mock.calls[0]![0].tools as Record<string, unknown>
    expect(Object.keys(tools).sort()).toEqual(['get_building_summary', 'get_portfolio_summary', 'list_buildings'])
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as { tools: Array<{ function: { name: string } }> }
    expect(sent.tools.map(t => t.function.name).sort()).toEqual(['get_building_summary', 'get_portfolio_summary', 'list_buildings'])
  })

  it('every fallback suggestion is answered deterministically', () => {
    for (const questions of Object.values(PILOT_SUGGESTIONS)) {
      for (const { message } of questions) {
        expect(detectIntent(normalizeText(message)).intent, message).not.toBeNull()
      }
    }
    expect(detectIntent(normalizeText(LLM_QUESTION)).intent).toBeNull()
  })
})

describe('streamAiChat', () => {
  it('pilot off keeps legacy path', async () => {
    runtime.aiReadPilot = false
    const response = await streamAiChat(makeEvent(), owner, { message: DETERMINISTIC })
    await response.text()

    expect(rpcNames('acquire_ai_provider_request')).toBe(1)
    expect(rpcNames('reserve_ai_provider_call')).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(answerTelemetry()).toEqual([])
  })

  it('pilot on routes to the pilot turn with the client context', async () => {
    const response = await streamAiChat(makeEvent(), owner, {
      message: 'Còn mấy phòng trống?', context: { screen: 'building', buildingRef: 'Vĩnh Tân' },
    }, deps())
    const answer = answerOf(await readEvents(response))
    expect(answer.kind).toBe('answer')
    expect(answer.text.startsWith('Vĩnh Tân')).toBe(true)
    expect(rpcNames('acquire_ai_provider_request')).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
