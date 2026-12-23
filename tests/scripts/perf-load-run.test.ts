import { afterEach, describe, expect, it, vi } from 'vitest'
import * as guard from '../../scripts/perf/guard.mjs'
import * as scenarios from '../../scripts/perf/load/scenarios.mjs'
import { evaluateStop, main, planScenario, runLoad, summarizeRun } from '../../scripts/perf/load-run.mjs'

// Pass-through spies: the real guard logic runs, the test only observes call order.
vi.mock('../../scripts/perf/guard.mjs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../scripts/perf/guard.mjs')>()
  return { ...real, assertTargetAllowed: vi.fn(real.assertTargetAllowed), assertIsolatedDb: vi.fn(real.assertIsolatedDb) }
})
vi.mock('../../scripts/perf/load/scenarios.mjs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../scripts/perf/load/scenarios.mjs')>()
  return { ...real, validateRoutes: vi.fn(real.validateRoutes) }
})

const { SCENARIOS, OPERATION_MIX, vusAt } = scenarios
const RUNNABLE = ['smoke', 'normal', 'expected', 'peak', 'burst', 'soak', 'stress'] as const
const LOAD = 'abcdefghij0123456789'
const PROD = 'zyxwvutsrq9876543210'
const HOST = 'load.example.test'
const COOKIE = 'sb-access=SECRET-COOKIE-VALUE-123'
const UUID = '7f3c2a10-5b6d-4e8f-9a1b-2c3d4e5f6a7b'
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const goodEnv = {
  PERF_LOAD_ALLOW: HOST,
  PERF_LOAD_DB_REF: LOAD,
  PERF_PRODUCTION_DB_REF: PROD,
  NUXT_NONPROD_DB_REF: LOAD,
  PERF_LOAD_COOKIE_ADMIN: COOKIE,
  PERF_LOAD_COOKIE_TENANT: COOKIE,
}
const route = (group: string, template: string, path = template, role = 'admin') => ({ group, role, template, path })
const goodRoutes = [
  route('portal', '/api/tenant/invoices', '/api/tenant/invoices?limit=20', 'tenant'),
  route('dashboard', '/api/dashboard/summary'),
  route('property', '/api/buildings/:id', `/api/buildings/${UUID}`),
  route('tenant_contract', '/api/contracts/:id', `/api/contracts/${UUID}`),
  route('billing', '/api/invoices'),
  route('payment', '/api/contracts/:id/payments', `/api/contracts/${UUID}/payments`),
  route('meter', '/api/meter-readings/latest'),
  route('ai', '/api/ai/suggestions', '/api/ai/suggestions?screen=dashboard'),
]

function sink() {
  let text = ''
  return { write: (s: string) => { text += s; return true }, get text() { return text } }
}

// Virtual clock: sleeps resolve in wake-up order, and time only moves once all pending microtasks have settled.
function fakeClock() {
  let t = 0
  let scheduled = false
  const timers: Array<{ at: number, seq: number, resolve: () => void }> = []
  let seq = 0
  const tick = () => {
    scheduled = false
    if (!timers.length) return
    timers.sort((a, b) => a.at - b.at || a.seq - b.seq)
    const next = timers.shift()!
    t = Math.max(t, next.at)
    next.resolve()
    if (timers.length) schedule()
  }
  const schedule = () => {
    if (!scheduled) {
      scheduled = true
      setTimeout(tick, 0)
    }
  }
  return {
    now: () => t,
    sleep: (ms: number) => new Promise<void>((resolve) => {
      timers.push({ at: t + ms, seq: seq++, resolve })
      schedule()
    }),
  }
}

function okResponse(status = 200) {
  return { status, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(10) }
}

function runArgs(extra: string[] = []) {
  return ['run', '--scenario', 'smoke', '--base-url', `https://${HOST}`, '--allow-host', HOST, '--routes', 'routes.json', guard.CONFIRM_FLAG, ...extra]
}

function deps(over: Record<string, unknown> = {}) {
  const clock = fakeClock()
  const stdout = sink()
  const stderr = sink()
  return {
    env: goodEnv,
    fetchImpl: vi.fn(async () => okResponse()),
    stdout,
    stderr,
    now: clock.now,
    sleep: clock.sleep,
    random: () => 0.5,
    readFile: () => JSON.stringify({ routes: goodRoutes }),
    ...over,
  }
}

afterEach(() => vi.clearAllMocks())

describe('plan', () => {
  it('plan never fetches', async () => {
    for (const id of RUNNABLE) {
      const d = deps({ env: {} })
      const code = await main(['plan', '--scenario', id], d)
      expect(code, id).toBe(0)
      expect(d.fetchImpl).not.toHaveBeenCalled()
      const out = JSON.parse(d.stdout.text)
      expect(out.estRps).toEqual(planScenario(SCENARIOS[id]).estRps)
      expect(out.schedule.length).toBeGreaterThan(0)
    }
    expect(guard.assertTargetAllowed).not.toHaveBeenCalled()
    expect(guard.assertIsolatedDb).not.toHaveBeenCalled()
  })
  it('estimates the brief example: 30 VUs at a 10 s pace is 6 RPS', () => {
    const p = planScenario(SCENARIOS.expected)
    expect(p).toMatchObject({ totalSec: 1800, peakVus: 30, estRps: { min: 6, max: 12 } })
    // 30 VU x 1800 s x 2 requests / 7.5 s mean pace
    expect(p.estRequests).toBe(14400)
    expect(planScenario(SCENARIOS.burst).peakVus).toBe(50)
  })
  it('plan refuses month_end and unknown scenarios', async () => {
    for (const id of ['month_end', 'nope']) {
      const d = deps()
      expect(await main(['plan', '--scenario', id], d)).not.toBe(0)
      expect(d.fetchImpl).not.toHaveBeenCalled()
    }
  })
})

describe('run guard', () => {
  it('passes every guard and fetches with a valid isolated setup (positive control)', async () => {
    const d = deps()
    const code = await main(runArgs(['--max-requests', '3']), d)
    expect(d.stderr.text).not.toMatch(/Refusing/)
    expect(code).toBe(0)
    expect(d.fetchImpl).toHaveBeenCalled()
    const order = [
      vi.mocked(guard.assertTargetAllowed).mock.invocationCallOrder[0],
      vi.mocked(guard.assertIsolatedDb).mock.invocationCallOrder[0],
      vi.mocked(scenarios.validateRoutes).mock.invocationCallOrder[0],
      d.fetchImpl.mock.invocationCallOrder[0],
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  const cases: Array<[string, string[], Record<string, string>, (() => string) | undefined, RegExp]> = [
    ['no confirmation flag', runArgs().filter(a => a !== guard.CONFIRM_FLAG), goodEnv, undefined, /--i-confirm-isolated-environment/],
    // Allow-listed for assertIsolatedDb, so only the deny list in assertTargetAllowed can refuse.
    ['host *.supabase.co', ['run', '--scenario', 'smoke', '--base-url', 'https://abc.supabase.co', '--allow-host', 'abc.supabase.co', '--routes', 'r.json', guard.CONFIRM_FLAG], { ...goodEnv, PERF_LOAD_ALLOW: 'abc.supabase.co' }, undefined, /deny list/],
    ['host *.vercel.app', ['run', '--scenario', 'smoke', '--base-url', 'https://zeno.vercel.app', '--allow-host', 'zeno.vercel.app', '--routes', 'r.json', guard.CONFIRM_FLAG], { ...goodEnv, PERF_LOAD_ALLOW: 'zeno.vercel.app' }, undefined, /deny list/],
    // Target is allowed, so only assertIsolatedDb can refuse.
    ['missing PERF_LOAD_ALLOW', runArgs(), { ...goodEnv, PERF_LOAD_ALLOW: '' }, undefined, /PERF_LOAD_ALLOW/],
    ['NUXT_NONPROD_DB_REF equals PERF_PRODUCTION_DB_REF', runArgs(), { ...goodEnv, NUXT_NONPROD_DB_REF: PROD }, undefined, /NUXT_NONPROD_DB_REF/],
    ['month_end scenario', runArgs().map(a => (a === 'smoke' ? 'month_end' : a)), goodEnv, undefined, /month_end|not runnable/],
    ['POST route', runArgs(), goodEnv, () => JSON.stringify([{ ...goodRoutes[1], method: 'POST' }, ...goodRoutes.slice(2), goodRoutes[0]]), /only GET/],
    ['missing cookie for a role', runArgs(), { ...goodEnv, PERF_LOAD_COOKIE_TENANT: '' }, undefined, /PERF_LOAD_COOKIE_TENANT/],
  ]
  for (const [name, argv, env, readFile, message] of cases) {
    it(`run refuses before any fetch: ${name}`, async () => {
      const d = deps({ env, ...(readFile ? { readFile } : {}) })
      const code = await main(argv, d)
      expect(code).not.toBe(0)
      expect(d.fetchImpl).not.toHaveBeenCalled()
      expect(d.stderr.text).toMatch(message)
      for (const secret of [LOAD, PROD, COOKIE]) expect(d.stderr.text + d.stdout.text).not.toContain(secret)
    })
  }

  it('the deny list alone blocks run (assertIsolatedDb would pass)', async () => {
    const env = { ...goodEnv, PERF_LOAD_ALLOW: 'x.vercel.app' }
    expect(() => guard.assertIsolatedDb({ baseUrl: 'https://x.vercel.app', env })).not.toThrow()
    const d = deps({ env })
    expect(await main(['run', '--scenario', 'smoke', '--base-url', 'https://x.vercel.app', '--allow-host', 'x.vercel.app', '--routes', 'r.json', guard.CONFIRM_FLAG], d)).not.toBe(0)
    expect(d.fetchImpl).not.toHaveBeenCalled()
    expect(guard.assertIsolatedDb).toHaveBeenCalledTimes(1) // only the direct call above
  })
  it('assertIsolatedDb alone blocks run (assertTargetAllowed passes)', async () => {
    const env = { ...goodEnv, NUXT_NONPROD_DB_REF: PROD }
    const d = deps({ env })
    expect(await main(runArgs(), d)).not.toBe(0)
    expect(guard.assertTargetAllowed).toHaveReturned()
    expect(guard.assertIsolatedDb).toHaveBeenCalledTimes(1)
    expect(scenarios.validateRoutes).not.toHaveBeenCalled()
    expect(d.fetchImpl).not.toHaveBeenCalled()
  })
})

describe('runLoad', () => {
  it('closed loop follows the VU schedule', async () => {
    const clock = fakeClock()
    const scenario = { stages: [{ durationSec: 60, startVus: 1, endVus: 4 }, { durationSec: 30, startVus: 4, endVus: 4 }], thinkTimeSec: [1, 2] as [number, number], runnable: true, proves: 'test' }
    const start = clock.now()
    let inflight = 0
    const violations: string[] = []
    let maxSeen = 0
    const fetchImpl = vi.fn(async () => {
      inflight += 1
      maxSeen = Math.max(maxSeen, inflight)
      const allowed = vusAt(scenario, (clock.now() - start) / 1000)
      if (inflight > allowed) violations.push(`${inflight}>${allowed}@${clock.now()}`)
      await clock.sleep(200)
      inflight -= 1
      return okResponse()
    })
    const out = sink()
    const { stopReason, summary } = await runLoad({ scenario, url: new URL(`https://${HOST}`), routes: goodRoutes, cookies: { admin: COOKIE, tenant: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: Math.random, maxRequests: 10_000, out })
    expect(stopReason).toBeNull()
    expect(violations).toEqual([])
    expect(maxSeen).toBeGreaterThan(1)
    expect(maxSeen).toBeLessThanOrEqual(4)
    expect(summary.maxVus).toBe(4)
    const records = out.text.trim().split('\n').map(l => JSON.parse(l))
    expect(new Set(records.map(r => r.vu))).toEqual(new Set([0, 1, 2, 3]))
    // VU 3 joins only once the ramp reaches 4 (t > 40 s on a 1 -> 4 ramp over 60 s).
    expect(Math.min(...records.filter(r => r.vu === 3).map(r => r.t))).toBeGreaterThan(40_000)
    for (const r of records) expect(r.vu).toBeLessThan(vusAt(scenario, r.t / 1000) || 4)
    expect(records.at(-1).t).toBeLessThanOrEqual(91_000)
    for (const call of fetchImpl.mock.calls as unknown as Array<[URL, RequestInit]>) {
      expect(call[1]).toMatchObject({ method: 'GET', redirect: 'manual' })
      expect(call[1].signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('stops through runLoad when a fake 500 pushes the error rate over 2%', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => okResponse(500))
    const { stopReason, summary } = await runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: goodRoutes, cookies: { admin: COOKIE, tenant: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, arrivalRate: 2, maxRequests: 10_000, out: sink() })
    expect(stopReason).toBe('error_rate')
    expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(50)
    expect(fetchImpl.mock.calls.length).toBeLessThan(60)
    expect(summary.stopReason).toBe('error_rate')
  })

  it('records timeouts as errors without a status', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => {
      throw new DOMException('timed out', 'TimeoutError')
    })
    const out = sink()
    const { summary } = await runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, maxRequests: 2, out })
    expect(summary.byTemplate['GET /api/dashboard/summary']).toMatchObject({ count: 2, timeouts: 2, errorRate: 1 })
  })

  it('a 302 login redirect stops the run as auth_mismatch and counts as an error', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => okResponse(302))
    const { stopReason, summary } = await runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, maxRequests: 100, out: sink() })
    expect(stopReason).toBe('auth_mismatch')
    expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(5) // the five VUs already in flight at t = 0
    expect(summary.byTemplate['GET /api/dashboard/summary'].errorRate).toBe(1)
  })

  it('a timeout while reading the body is an error with status 0 and trips the 2% stop', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => ({
      status: 200,
      headers: new Headers(),
      arrayBuffer: async () => {
        throw new DOMException('timed out', 'TimeoutError')
      },
    }))
    const out = sink()
    const { stopReason, summary } = await runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, arrivalRate: 2, maxRequests: 10_000, out })
    expect(stopReason).toBe('error_rate')
    expect(summary.byTemplate['GET /api/dashboard/summary']).toMatchObject({ errorRate: 1 })
    expect(summary.byTemplate['GET /api/dashboard/summary'].timeouts).toBe(summary.byTemplate['GET /api/dashboard/summary'].count)
    const statuses = new Set(out.text.trim().split('\n').map(l => JSON.parse(l).status))
    expect(statuses).toEqual(new Set([0]))
  })

  it('open loop sends at the arrival rate without waiting for responses', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => {
      await clock.sleep(1500)
      return okResponse()
    })
    const scenario = { stages: [{ durationSec: 20, startVus: 5, endVus: 5 }], thinkTimeSec: [5, 10] as [number, number], runnable: true, proves: 'test' }
    const { stopReason, summary } = await runLoad({ scenario, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, arrivalRate: 2, maxRequests: 10_000, out: sink() })
    expect(stopReason).toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(40) // 2/s for 20 s
    expect(summary.maxInflight).toBe(3) // 1.5 s latency at 2/s
    expect(summary.maxVus).toBeNull()
  })

  it('open loop stops at the inflight cap (default 2 x peak VUs)', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => {
      await clock.sleep(60_000) // a hung target
      return okResponse()
    })
    const scenario = { stages: [{ durationSec: 300, startVus: 5, endVus: 5 }], thinkTimeSec: [5, 10] as [number, number], runnable: true, proves: 'test' }
    const args = { scenario, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, arrivalRate: 1, maxRequests: 10_000, out: sink() }
    const first = await runLoad(args)
    expect(first.stopReason).toBe('inflight_cap')
    expect(fetchImpl).toHaveBeenCalledTimes(11) // stops once inflight passes 10
    fetchImpl.mockClear()
    const second = await runLoad({ ...args, inflightCap: 3 })
    expect(second.stopReason).toBe('inflight_cap')
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })

  it('refuses before any fetch when every present group has weight 0', async () => {
    const clock = fakeClock()
    const fetchImpl = vi.fn(async () => okResponse())
    const zero = Object.fromEntries(Object.keys(OPERATION_MIX).map(g => [g, 0]))
    await expect(runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: [goodRoutes[1]], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, maxRequests: 10, out: sink(), mix: zero })).rejects.toThrow(/weight 0/)
    await expect(runLoad({ scenario: SCENARIOS.smoke, url: new URL(`https://${HOST}`), routes: [{ ...goodRoutes[1], group: 'nope' }], cookies: { admin: COOKIE }, fetchImpl, now: clock.now, sleep: clock.sleep, random: () => 0.5, maxRequests: 10, out: sink() })).rejects.toThrow(/weight 0/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('records only templates', async () => {
    const d = deps()
    expect(await main(runArgs(['--max-requests', '40']), d)).toBe(0)
    const lines = d.stdout.text.trim().split('\n')
    const records = lines.map(l => JSON.parse(l)).filter(r => r.template)
    expect(records.length).toBe(40)
    for (const r of records) {
      expect(Object.keys(r).sort()).toEqual(['bytes', 'durationMs', 'group', 'status', 't', 'template', 'vu'])
    }
    const all = d.stdout.text + d.stderr.text
    expect(all).not.toMatch(UUID_RE)
    expect(all).not.toContain('?limit=20')
    expect(all).not.toContain('screen=dashboard')
    expect(all).not.toContain('SECRET-COOKIE-VALUE')
    expect(all).not.toMatch(/"path"/)
    // The cookie does reach the request headers.
    const headers = (d.fetchImpl.mock.calls as unknown as Array<[URL, RequestInit]>).map(c => (c[1].headers as Record<string, string>).cookie)
    expect(new Set(headers)).toEqual(new Set([COOKIE]))
  })
})

describe('evaluateStop', () => {
  const base = { now: 600_000, samples: [], inflightHistory: [], completed: 0, maxRequests: 1000 }
  const samples = (n: number, errors: number, at = 590_000) => Array.from({ length: n }, (_, i) => ({ t: at, ok: i >= errors, status: i < errors ? 500 : 200, authExpected: true }))

  it('stops on error rate over 2% in 60s', () => {
    expect(evaluateStop({ ...base, samples: samples(100, 2) })).toBeNull() // exactly 2%
    expect(evaluateStop({ ...base, samples: samples(100, 3) })).toBe('error_rate')
    expect(evaluateStop({ ...base, samples: samples(49, 10) })).toBeNull() // below 50 samples
    expect(evaluateStop({ ...base, samples: samples(100, 50, 500_000) })).toBeNull() // outside the window
  })
  it('stops on any 403', () => {
    const s = [...samples(10, 0), { t: 599_000, ok: false, status: 403, authExpected: true }]
    expect(evaluateStop({ ...base, samples: s })).toBe('auth_mismatch')
    expect(evaluateStop({ ...base, samples: [{ t: 599_000, ok: false, status: 401, authExpected: true }] })).toBe('auth_mismatch')
  })
  it('stops at max-requests', () => {
    expect(evaluateStop({ ...base, completed: 999 })).toBeNull()
    expect(evaluateStop({ ...base, completed: 1000 })).toBe('budget')
  })
  it('stops on monotonic inflight growth', () => {
    const rising = Array.from({ length: 31 }, (_, i) => ({ t: 300_000 + i * 10_000, inflight: 5 + i }))
    expect(evaluateStop({ ...base, inflightHistory: rising })).toBe('inflight_growth')
    // A dip in the last 150 s down to the first-half level means the backlog drained: no stop.
    const dip = rising.map((p, i) => (i === 25 ? { ...p, inflight: 1 } : p))
    expect(evaluateStop({ ...base, inflightHistory: dip })).toBeNull()
    // Less than 300 s of history is not enough.
    expect(evaluateStop({ ...base, inflightHistory: rising.slice(1) })).toBeNull()
    const flat = rising.map(p => ({ ...p, inflight: 5 }))
    expect(evaluateStop({ ...base, inflightHistory: flat })).toBeNull()
  })
  it('stops on noisy inflight growth (min of the last 150 s above max of the first 150 s)', () => {
    // One sample per second at 1 arrival/s; every 4th second two completions dip it, but the backlog keeps climbing.
    const noisy = Array.from({ length: 301 }, (_, i) => ({ t: 300_000 + i * 1000, inflight: 4 + i - (i % 4 === 0 ? 2 : 0) }))
    expect(noisy.some((p, i) => i > 0 && p.inflight < noisy[i - 1].inflight)).toBe(true)
    expect(evaluateStop({ ...base, inflightHistory: noisy })).toBe('inflight_growth')
  })
  it('does not stop on a noisy flat plateau', () => {
    const plateau = Array.from({ length: 301 }, (_, i) => ({ t: 300_000 + i * 1000, inflight: 10 + ((i * 7) % 7) - 3 + (i % 5) }))
    expect(evaluateStop({ ...base, inflightHistory: plateau })).toBeNull()
  })
  it('stops when inflight exceeds the absolute cap', () => {
    expect(evaluateStop({ ...base, inflight: 100, inflightCap: 100 })).toBeNull()
    expect(evaluateStop({ ...base, inflight: 101, inflightCap: 100 })).toBe('inflight_cap')
    expect(evaluateStop({ ...base, inflight: 1000 })).toBeNull() // no cap given
  })
  it('stops on a redirect (expired or wrong session) like any 401/403', () => {
    for (const status of [301, 302, 303, 307, 308]) {
      expect(evaluateStop({ ...base, samples: [{ t: 599_000, ok: false, status, authExpected: true }] }), String(status)).toBe('auth_mismatch')
    }
  })
})

describe('summarizeRun', () => {
  it('summary reports accounts, VUs, inflight and RPS separately', () => {
    const records = [
      { t: 1000, startT: 800, vu: 0, vus: 1, account: 'admin', inflight: 1, group: 'dashboard', template: '/api/dashboard/summary', status: 200, durationMs: 200, bytes: 10, timeout: false },
      { t: 2000, startT: 1500, vu: 1, vus: 2, account: 'tenant', inflight: 3, group: 'portal', template: '/api/tenant/invoices', status: 429, durationMs: 500, bytes: 10, timeout: false },
      { t: 3000, startT: 2900, vu: 2, vus: 3, account: 'admin', inflight: 2, group: 'dashboard', template: '/api/dashboard/summary', status: 500, durationMs: 100, bytes: 10, timeout: false },
      { t: 4800, startT: 4000, vu: 2, vus: 3, account: 'admin', inflight: 1, group: 'dashboard', template: '/api/dashboard/summary', status: 0, durationMs: 800, bytes: 0, timeout: true },
    ]
    const s = summarizeRun(records)
    expect(s.accounts).toBe(2)
    expect(s.maxVus).toBe(3)
    expect(s.maxInflight).toBe(3)
    expect(s.completedRps).toBe(1) // 4 requests over 4 s
    // latency percentiles exclude the timeout: [100, 200]
    expect(s.byTemplate['GET /api/dashboard/summary']).toEqual({ count: 3, p50: 100, p95: 200, p99: 200, errorRate: 2 / 3, status429: 0, timeouts: 1 })
    expect(s.byTemplate['GET /api/tenant/invoices']).toMatchObject({ count: 1, status429: 1, errorRate: 0 })
  })
})

describe('routes.example.json', () => {
  it('covers every group with empty paths, so it is refused until the runner fills them', async () => {
    const { readFileSync } = await import('node:fs')
    const text = readFileSync('scripts/perf/load/routes.example.json', 'utf8')
    const { routes } = JSON.parse(text)
    expect(new Set(routes.map((r: { group: string }) => r.group))).toEqual(new Set(Object.keys(OPERATION_MIX)))
    for (const r of routes) expect(r.path).toBe('')
    expect(text).not.toMatch(UUID_RE)
    expect(() => scenarios.validateRoutes(routes, { reweightMissing: false })).toThrow(/single "\/"/)
    const filled = routes.map((r: { template: string }) => ({ ...r, path: r.template.replace(':id', UUID) }))
    expect(() => scenarios.validateRoutes(filled, { reweightMissing: false })).not.toThrow()
  })
})

it('uses the eight-group operation mix', () => {
  expect(Object.keys(OPERATION_MIX)).toHaveLength(8)
})
