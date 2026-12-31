import { describe, expect, it, vi } from 'vitest'
import {
  assertRunAllowed,
  main,
  parseLogLines,
  parseServerTiming,
  percentile,
  runSequential,
  summarize,
} from '../../scripts/perf/measure-api.mjs'

const FLAG = '--i-confirm-isolated-environment'
const route = { template: '/api/dashboard/summary', path: '/api/dashboard/summary' }

describe('percentile', () => {
  it('uses nearest-rank', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(percentile(values, 50)).toBe(50)
    expect(percentile(values, 95)).toBe(95)
    expect(percentile(values, 99)).toBe(99)
  })
  it('returns null for empty input', () => {
    expect(percentile([], 50)).toBeNull()
  })
})

describe('parseServerTiming', () => {
  it('reads app, db and round-trips', () => {
    expect(parseServerTiming('app;dur=12.5, db;dur=4.0;desc="3 round-trips"'))
      .toEqual({ appMs: 12.5, dbMs: 4, dbRoundTrips: 3 })
  })
  it('returns nulls for an empty header', () => {
    expect(parseServerTiming('')).toEqual({ appMs: null, dbMs: null, dbRoundTrips: null })
  })
})

describe('parseLogLines', () => {
  it('accepts plain JSON and prefixed lines, rejects concrete routes, counts bad lines', () => {
    const ok = { method: 'GET', route: '/api/buildings/:id/summary', status: 200, durationMs: 10 }
    const text = [
      JSON.stringify(ok),
      `[api-performance] ${JSON.stringify(ok)}`,
      JSON.stringify({ ...ok, route: '/api/buildings/0b6f1c2e-1111-2222-3333-444455556666' }),
      JSON.stringify({ ...ok, route: '/api/invoices/INV-2026-001' }),
      'not json at all',
      '',
    ].join('\n')
    const result = parseLogLines(text)
    expect(result.records).toHaveLength(2)
    expect(result.rejectedRoutes).toBe(2)
    expect(result.invalidLines).toBe(1)
  })
})

describe('parseLogLines route filter', () => {
  it('keeps templates containing digits but rejects id segments', () => {
    const rec = (route: string) => JSON.stringify({ method: 'GET', route, status: 200, durationMs: 1 })
    const result = parseLogLines([
      rec('/api/v2/buildings/:id'),
      rec('/api/s3/files'),
      rec('/api/rooms/12345'),
      rec('/api/buildings/0b6f1c2e-1111-2222-3333-444455556666/summary'),
    ].join('\n'))
    expect(result.records.map((r: { route: string }) => r.route)).toEqual(['/api/v2/buildings/:id', '/api/s3/files'])
    expect(result.rejectedRoutes).toBe(2)
  })
})

describe('summarize', () => {
  it('separates cold starts, computes error rate and 429s', () => {
    const base = { method: 'GET', route: '/api/dashboard/summary', dbRoundTrips: 3, responseBytes: 100 }
    const records = [
      { ...base, status: 200, durationMs: 10 },
      { ...base, status: 200, durationMs: 20 },
      { ...base, status: 500, durationMs: 30 },
      { ...base, status: 429, durationMs: 40 },
      { ...base, status: 200, durationMs: 900, coldStart: true },
    ]
    const [row] = summarize(records)
    expect(row.key).toBe('GET /api/dashboard/summary')
    expect(row.count).toBe(5)
    expect(row.coldStarts).toBe(1)
    expect(row.p95Ms).toBe(40)
    expect(row.errorRate).toBeCloseTo(1 / 5)
    expect(row.status429).toBe(1)
    expect(row.dbRoundTripsMax).toBe(3)
    expect(row.responseBytesMax).toBe(100)
  })
})

describe('assertRunAllowed', () => {
  const ok = { baseUrl: 'https://localhost:3000', confirmIsolated: true, routes: [route] }
  it('accepts localhost with the flag', () => {
    expect(assertRunAllowed(ok).hostname).toBe('localhost')
  })
  it('refuses a missing flag', () => {
    expect(() => assertRunAllowed({ ...ok, confirmIsolated: false })).toThrow(FLAG)
  })
  it('refuses a missing base url', () => {
    expect(() => assertRunAllowed({ ...ok, baseUrl: undefined })).toThrow(/base-url/)
  })
  it('refuses a foreign host without a matching allow-host', () => {
    const foreign = { ...ok, baseUrl: 'https://app.example.com' }
    expect(() => assertRunAllowed(foreign)).toThrow(/allow-host/)
    expect(() => assertRunAllowed({ ...foreign, allowHost: 'other.example.com' })).toThrow(/allow-host/)
    expect(assertRunAllowed({ ...foreign, allowHost: 'app.example.com' }).hostname).toBe('app.example.com')
  })
  it('refuses absolute and protocol-relative route paths', () => {
    for (const path of ['https://evil.example/x', '//evil.example/x', 'api/x']) {
      expect(() => assertRunAllowed({ ...ok, routes: [{ template: '/api/x', path }] })).toThrow(/path/)
    }
  })
  it('refuses production hosts even with a matching allow-host', () => {
    for (const host of ['abc.supabase.co', 'zeno.vercel.app', 'prod.example.com', 'www.site.example.org']) {
      expect(() => assertRunAllowed({
        ...ok,
        baseUrl: `https://${host}`,
        allowHost: host,
        env: { MEASURE_DENY_HOSTS: 'prod.example.com', NUXT_PUBLIC_SITE_URL: 'https://www.site.example.org' },
      })).toThrow(/deny list/)
    }
  })
  it('refuses non-GET methods', () => {
    expect(() => assertRunAllowed({ ...ok, routes: [{ ...route, method: 'POST' }] })).toThrow(/GET/)
  })
  it('refuses templates with digits', () => {
    expect(() => assertRunAllowed({ ...ok, routes: [{ template: '/api/buildings/123', path: '/x' }] })).toThrow(/template/)
  })
})

describe('runSequential', () => {
  it('refuses a path that escapes the guarded origin before fetching', async () => {
    const fetchImpl = vi.fn()
    await expect(runSequential({
      url: new URL('https://localhost:3000'),
      routes: [{ template: '/api/x', path: '//evil.example/x' }],
      iterations: 1,
      cookie: 'secret',
      fetchImpl,
    })).rejects.toThrow(/guarded origin/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
  it('treats redirects as error samples without following them', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://evil.example' } }))
    const [sample] = await runSequential({ url: new URL('https://localhost:3000'), routes: [route], iterations: 1, cookie: 'c', fetchImpl })
    expect(sample.status).toBe(599)
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ redirect: 'manual' })
  })
  it('never prints the concrete path or cookie, and marks the first sample cold', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"a":1}', {
      status: 200,
      headers: { 'server-timing': 'app;dur=5, db;dur=2;desc="2 round-trips"' },
    }))
    const samples = await runSequential({
      url: new URL('https://localhost:3000'),
      routes: [{ template: '/api/buildings/:id/summary', path: '/api/buildings/vinh-tan/summary' }],
      iterations: 3,
      cookie: 'secret',
      fetchImpl,
    })
    expect(samples).toHaveLength(3)
    expect(samples.map(s => s.cold)).toEqual([true, false, false])
    expect(samples[0]).toMatchObject({ status: 200, appMs: 5, dbRoundTrips: 2, bytes: 7 })
    const json = JSON.stringify(samples)
    expect(json).not.toContain('vinh-tan')
    expect(json).not.toContain('secret')
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })
})

describe('main', () => {
  it('refuses before any network call', async () => {
    const fetchImpl = vi.fn()
    const code = await main(['run', '--base-url', 'https://localhost:3000', '--routes', '/dev/null'], { fetchImpl })
    expect(code).not.toBe(0)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
