import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, createLatestApiRequest } from '../../app/utils/api-fetch'
import { usePwaWorkStatus } from '~/composables/usePwaWorkGuard'

const originalFetch = Object.getOwnPropertyDescriptor(globalThis, '$fetch')

describe('apiFetch', () => {
  afterEach(() => {
    if (originalFetch) Object.defineProperty(globalThis, '$fetch', originalFetch)
    else Reflect.deleteProperty(globalThis, '$fetch')
  })

  it('shares a request with the same explicit in-flight dedupe key', async () => {
    let resolveRequest: ((value: { data: string }) => void) | undefined
    const fetchMock = vi.fn(() => new Promise<{ data: string }>((resolve) => {
      resolveRequest = resolve
    }))
    vi.stubGlobal('$fetch', fetchMock)

    const first = apiFetch('/api/example', { dedupeKey: 'example:list' })
    const second = apiFetch('/api/example', { dedupeKey: 'example:list' })
    resolveRequest?.({ data: 'ok' })

    await expect(first).resolves.toEqual({ data: 'ok' })
    await expect(second).resolves.toEqual({ data: 'ok' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('adds request defaults without retrying mutations', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ data: 'ok' })
    vi.stubGlobal('$fetch', fetchMock)

    await apiFetch('/api/example', { method: 'POST', body: { name: 'Example' } })

    expect(fetchMock).toHaveBeenCalledWith('/api/example', expect.objectContaining({
      method: 'POST',
      retry: 0,
      timeout: 15_000,
      headers: expect.any(Headers),
    }))
  })

  it('preserves a standardized API error nested by Nitro', async () => {
    const nitroError = {
      data: {
        error: true,
        statusCode: 409,
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Thay đổi này ảnh hưởng báo cáo vận hành đã chốt',
          },
        },
      },
    }
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(nitroError))

    await expect(apiFetch('/api/prepaid-expenses/p-1', { method: 'DELETE' }))
      .rejects.toMatchObject({
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Thay đổi này ảnh hưởng báo cáo vận hành đã chốt',
          },
        },
      })
  })

  it('uses the connectivity message only when no API envelope exists', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))

    await expect(apiFetch('/api/example')).rejects.toMatchObject({
      data: {
        error: {
          code: 'INTERNAL',
          message: 'Yêu cầu mất quá nhiều thời gian hoặc kết nối bị gián đoạn.',
        },
      },
    })
  })

  it('aborts a superseded request so it cannot win a newer search', async () => {
    const resolvers: Array<(value: { data: string }) => void> = []
    const fetchMock = vi.fn((_request: string, options: { signal?: AbortSignal }) => new Promise<{ data: string }>((resolve, reject) => {
      options.signal?.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      })
      resolvers.push(resolve)
    }))
    vi.stubGlobal('$fetch', fetchMock)
    const latest = createLatestApiRequest()

    const stale = latest<{ data: string }>('/api/audit?q=old')
    const current = latest<{ data: string }>('/api/audit?q=new')
    resolvers[1]!({ data: 'newest' })

    await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
    await expect(current).resolves.toEqual({ data: 'newest' })
    expect(fetchMock.mock.calls[0]?.[1].signal.aborted).toBe(true)
  })

  it('tracks an imperative mutation independently of the page until it settles', async () => {
    let settle!: (value: unknown) => void
    vi.stubGlobal('$fetch', vi.fn(() => new Promise(resolve => { settle = resolve })))
    const state = usePwaWorkStatus()
    const mutation = apiFetch('/api/example', { method: 'PATCH', body: { value: 'private' } })
    expect(state.busy.value).toBe(true)
    expect(JSON.stringify(useState('pwa-work').value)).not.toContain('private')
    settle({ data: 'done' })
    await mutation
    expect(state.busy.value).toBe(false)
  })

  it('releases mutation guards on network failure and does not guard ordinary reads', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new TypeError('network')))
    await expect(apiFetch('/api/example', { method: 'DELETE' })).rejects.toBeDefined()
    expect(usePwaWorkStatus().busy.value).toBe(false)
    let settle!: (value: unknown) => void
    vi.stubGlobal('$fetch', vi.fn(() => new Promise(resolve => { settle = resolve })))
    const read = apiFetch('/api/example')
    expect(usePwaWorkStatus().busy.value).toBe(false)
    settle({ data: [] })
    await read
  })
})
