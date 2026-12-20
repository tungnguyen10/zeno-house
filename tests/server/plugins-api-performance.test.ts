import { beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain .mjs script without types
import { parseLogLines, summarize } from '../../scripts/perf/measure-api.mjs'

const perf = vi.hoisted(() => ({
  startApiPerformance: vi.fn(),
  finishApiPerformance: vi.fn(),
}))
vi.mock('../../server/utils/performance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/utils/performance')>()
  return { ...actual, ...perf }
})
vi.mock('h3', () => ({ setResponseHeader: vi.fn() }))

let sampleRate: string = '0'

function result(slow: boolean) {
  return {
    requestId: 'r', durationMs: 5, slow, dbRoundTrips: 0, storageRoundTrips: 0, externalRoundTrips: 0,
    timings: { auth: 0, namespace: 0, db: 0, storage: 0, external: 0 }, region: null, coldStart: false, responseBytes: 0,
  }
}

async function load() {
  vi.stubGlobal('defineNitroPlugin', (fn: (app: unknown) => void) => fn)
  vi.stubGlobal('useRuntimeConfig', () => ({ apiPerfSampleRate: sampleRate }))
  const hooks: Record<string, (...args: never[]) => void> = {}
  const { default: plugin } = await import('../../server/plugins/api-performance')
  ;(plugin as unknown as (app: unknown) => void)({ hooks: { hook: (name: string, fn: never) => { hooks[name] = fn } } })
  return hooks
}

function apiEvent(path: string, matched: string | undefined, status = 200) {
  return { path, method: 'GET', context: matched ? { matchedRoute: { path: matched } } : {}, node: { res: { statusCode: status } } }
}

function logged(warn: { mock: { calls: unknown[][] } }) {
  return warn.mock.calls.map((call) => {
    expect(call).toHaveLength(1)
    const line = call[0] as string
    expect(line.startsWith('[api-performance] ')).toBe(true)
    expect(line).not.toContain('\n')
    return JSON.parse(line.slice('[api-performance] '.length)) as Record<string, unknown>
  })
}

describe('api-performance plugin', () => {
  beforeEach(() => { sampleRate = '0' })

  it('logs the route without the query string', async () => {
    perf.finishApiPerformance.mockReturnValue(result(true))
    const hooks = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    hooks.beforeResponse!(apiEvent('/api/search?q=Nguy%E1%BB%85n', '/api/search') as never, { body: '' } as never)
    expect(logged(warn)[0]).toMatchObject({ route: '/api/search', kind: 'slow' })
    warn.mockRestore()
  })

  it('logs a template, never the concrete path', async () => {
    perf.finishApiPerformance.mockReturnValue(result(true))
    const hooks = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    hooks.beforeResponse!(
      apiEvent('/api/buildings/vinh-tan/summary', '/api/buildings/:id/summary') as never,
      { body: '' } as never,
    )
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('vinh-tan')
    expect(logged(warn)[0]).toMatchObject({ route: '/api/buildings/:id/summary' })
    warn.mockRestore()
  })

  it('logs a sampled fast request only when the sample rate allows it', async () => {
    perf.finishApiPerformance.mockReturnValue(result(false))
    const hooks = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    sampleRate = '0'
    hooks.beforeResponse!(apiEvent('/api/buildings/vinh-tan', undefined) as never, { body: '' } as never)
    expect(warn).not.toHaveBeenCalled()
    sampleRate = '1'
    hooks.beforeResponse!(apiEvent('/api/buildings/vinh-tan', undefined) as never, { body: '' } as never)
    expect(logged(warn)[0]).toMatchObject({ kind: 'sample', route: '/api/*' })
    warn.mockRestore()
  })

  it('keeps logging slow and 5xx requests with kind slow and error', async () => {
    const hooks = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    perf.finishApiPerformance.mockReturnValue(result(true))
    hooks.beforeResponse!(apiEvent('/api/x', '/api/x') as never, { body: '' } as never)
    perf.finishApiPerformance.mockReturnValue(result(false))
    hooks.beforeResponse!(apiEvent('/api/x', '/api/x', 502) as never, { body: '' } as never)
    expect(logged(warn).map(r => r.kind)).toEqual(['slow', 'error'])
    warn.mockRestore()
  })

  it('writes single-line records that measure-api parseLogLines summarizes', async () => {
    perf.finishApiPerformance.mockReturnValue(result(true))
    const hooks = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    hooks.beforeResponse!(apiEvent('/api/dashboard/summary', '/api/dashboard/summary') as never, { body: '' } as never)
    const text = warn.mock.calls.map(c => c[0]).join('\n')
    warn.mockRestore()
    const parsed = parseLogLines(text)
    expect(parsed.invalidLines).toBe(0)
    expect(parsed.records).toHaveLength(1)
    const rows = summarize(parsed.records)
    expect(rows).toHaveLength(1)
    expect(rows[0].key).toBe('GET /api/dashboard/summary')
  })
})
