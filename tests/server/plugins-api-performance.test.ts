import { describe, expect, it, vi } from 'vitest'

const perf = vi.hoisted(() => ({
  startApiPerformance: vi.fn(),
  finishApiPerformance: vi.fn(),
}))
vi.mock('../../server/utils/performance', () => perf)
vi.mock('h3', () => ({ setResponseHeader: vi.fn() }))

describe('api-performance plugin', () => {
  it('logs the route without the query string', async () => {
    vi.stubGlobal('defineNitroPlugin', (fn: (app: unknown) => void) => fn)
    perf.finishApiPerformance.mockReturnValue({
      requestId: 'r', durationMs: 5, slow: true, dbRoundTrips: 0, storageRoundTrips: 0, externalRoundTrips: 0,
      timings: { auth: 0, namespace: 0, db: 0, storage: 0, external: 0 }, region: null, coldStart: false, responseBytes: 0,
    })
    const hooks: Record<string, (...args: never[]) => void> = {}
    const { default: plugin } = await import('../../server/plugins/api-performance')
    ;(plugin as unknown as (app: unknown) => void)({ hooks: { hook: (name: string, fn: never) => { hooks[name] = fn } } })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const event = { path: '/api/search?q=Nguy%E1%BB%85n', method: 'GET', node: { res: { statusCode: 200 } } }
    hooks.beforeResponse!(event as never, { body: '' } as never)
    expect(warn).toHaveBeenCalledWith('[api-performance]', expect.objectContaining({ route: '/api/search' }))
    warn.mockRestore()
  })
})
