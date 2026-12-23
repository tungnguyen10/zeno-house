import { describe, expect, it } from 'vitest'
import { OPERATION_MIX, SCENARIOS, validateRoutes, vusAt } from '../../scripts/perf/load/scenarios.mjs'

const total = (s: { stages: { durationSec: number }[] }) => s.stages.reduce((a, b) => a + b.durationSec, 0)
const ok = (group: string, template = `/api/${group}/list`) => ({ group, role: 'admin', template, path: template })
const allGroups = Object.keys(OPERATION_MIX)

describe('SCENARIOS', () => {
  it('matches brief §8.3', () => {
    const flat = { smoke: [5, 300], normal: [15, 900], expected: [30, 1800], peak: [50, 900], soak: [20, 7200] } as const
    for (const [id, [vus, sec]] of Object.entries(flat)) {
      const s = SCENARIOS[id as keyof typeof SCENARIOS]
      expect(s.stages).toEqual([{ durationSec: sec, startVus: vus, endVus: vus }])
      expect(s.runnable).toBe(true)
    }
    expect(SCENARIOS.burst.stages).toEqual([{ durationSec: 300, startVus: 10, endVus: 50 }])
    expect(SCENARIOS.stress.stages[0]).toMatchObject({ startVus: 50, endVus: 100 })
    expect(total(SCENARIOS.stress)).toBeLessThanOrEqual(600)
    for (const s of Object.values(SCENARIOS)) {
      expect(s.thinkTimeSec).toEqual([5, 10])
      expect(s.proves.length).toBeGreaterThan(0)
    }
  })
  it('month_end is not runnable and says why', () => {
    expect(SCENARIOS.month_end.runnable).toBe(false)
    expect(SCENARIOS.month_end.reason).toMatch(/DEC-08/)
  })
  it('operation mix sums to 100', () => {
    expect(Object.values(OPERATION_MIX).reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('vusAt interpolates burst', () => {
    expect(vusAt(SCENARIOS.burst, 0)).toBe(10)
    expect(vusAt(SCENARIOS.burst, 150)).toBe(30)
    expect(vusAt(SCENARIOS.burst, 300)).toBe(50)
    expect(vusAt(SCENARIOS.burst, 301)).toBe(0)
    expect(vusAt(SCENARIOS.smoke, 10)).toBe(5)
  })
})

describe('validateRoutes', () => {
  const full = allGroups.map(g => (g === 'ai' ? ok(g, '/api/ai/suggestions') : ok(g)))
  it('accepts a full GET route set with the base mix', () => {
    const r = validateRoutes(full, { reweightMissing: false })
    expect(r.reweighted).toEqual([])
    expect(r.mix).toEqual(OPERATION_MIX)
  })
  it('rejects POST, absolute paths, digits in templates', () => {
    expect(() => validateRoutes([{ ...full[0], method: 'POST' }], { reweightMissing: true })).toThrow(/only GET/)
    expect(() => validateRoutes([{ ...full[0], path: 'https://x.test/a' }], { reweightMissing: true })).toThrow(/single "\/"/)
    expect(() => validateRoutes([{ ...full[0], path: '//x.test/a' }], { reweightMissing: true })).toThrow(/single "\/"/)
    expect(() => validateRoutes([{ ...full[0], template: '/api/v2/list' }], { reweightMissing: true })).toThrow(/digits/)
  })
  it('ai group only allows suggestions', () => {
    expect(() => validateRoutes([ok('ai', '/api/ai/chat')], { reweightMissing: true })).toThrow(/suggestions/)
    expect(() => validateRoutes([ok('ai', '/api/ai/suggestions')], { reweightMissing: true })).not.toThrow()
    expect(() => validateRoutes([{ ...ok('ai', '/api/ai/suggestions'), path: '/api/ai/chat' }], { reweightMissing: true })).toThrow(/suggestions/)
    expect(() => validateRoutes([{ ...ok('ai', '/api/ai/suggestions'), path: '/api/ai/suggestions?x=1' }], { reweightMissing: true })).not.toThrow()
  })
  it('rejects unknown groups (including inherited keys) and empty route sets', () => {
    expect(() => validateRoutes([ok('toString')], { reweightMissing: true })).toThrow(/unknown/)
    expect(() => validateRoutes([ok('nope')], { reweightMissing: true })).toThrow(/unknown/)
    expect(() => validateRoutes([], { reweightMissing: true })).toThrow(/no routes/)
  })
  it('missing group refuses without reweight and is listed when reweighted', () => {
    const partial = full.filter(r => r.group !== 'meter' && r.group !== 'payment')
    expect(() => validateRoutes(partial, { reweightMissing: false })).toThrow(/meter, payment|payment, meter/)
    const r = validateRoutes(partial, { reweightMissing: true })
    expect(r.reweighted.sort()).toEqual(['meter', 'payment'])
    expect(Object.values(r.mix).reduce((a, b) => a + b, 0)).toBe(100)
    // 90 points remain; largest remainder gives the three leftover points to portal, dashboard, billing.
    expect(r.mix).toEqual({ portal: 39, dashboard: 17, property: 11, tenant_contract: 11, billing: 17, payment: 0, meter: 0, ai: 5 })
  })
})
