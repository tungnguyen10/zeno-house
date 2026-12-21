import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeCostModel, formatMarkdown, main, thresholdStatus } from '../../scripts/perf/cost-model.mjs'

const FILE = 'scripts/perf/cost-assumptions.json'
const load = () => JSON.parse(readFileSync(FILE, 'utf8'))
type Line = { id: string, value: number | string, basis: string, status?: string, unit: string }
const line = (r: { lines: Line[] }, id: string) => {
  const l = r.lines.find(x => x.id === id)
  if (!l) throw new Error(`missing line ${id}`)
  return l
}
const withValue = (path: string, value: number | null) => {
  const a = load()
  const keys = path.split('.')
  let node = a
  for (const k of keys.slice(0, -1)) node = node[k]
  node[keys.at(-1)!].value = value
  return a
}

describe('perf cost model', () => {
  it('provider calls are capped by the global daily quota', () => {
    const r = computeCostModel(withValue('ai.activeAiUsers', 100), { fixture: 'M' })
    expect(line(r, 'ai.callsPerDay').value).toBe(40)
    expect(line(r, 'ai.callsPerMonth').value).toBe(1200)
  })

  it('user cap binds when few users', () => {
    const r = computeCostModel(withValue('ai.activeAiUsers', 2), { fixture: 'M' })
    expect(line(r, 'ai.callsPerDay').value).toBe(20)
  })

  it('minute cap binds when peak minutes are few', () => {
    const a = withValue('ai.activeAiUsers', 100)
    a.ai.peakMinutes.value = 1
    expect(line(computeCostModel(a, { fixture: 'M' }), 'ai.callsPerDay').value).toBe(15)
  })

  it('unknown price is UNPRICED, never 0', () => {
    const r = computeCostModel(load(), { fixture: 'M' })
    expect(line(r, 'ai.costUsdMonth').value).toBe('UNPRICED')
    expect(line(r, 'total.costUsdMonth').value).toBe('UNPRICED')
    const a = load()
    a.ai.pricePerMTokIn.value = 1
    a.ai.pricePerMTokOut.value = 2
    const priced = computeCostModel(a, { fixture: 'M' })
    // 1200 calls: 3.6 MTok in x 1 + 1.44 MTok out x 2 = 6.48
    expect(line(priced, 'ai.costUsdMonth').value).toBeCloseTo(6.48, 6)
    expect(line(priced, 'total.costUsdMonth').value).toBeCloseTo(6.48, 6)
  })

  it('threshold statuses follow brief §9', () => {
    expect(thresholdStatus(69)).toBe('ok')
    expect(thresholdStatus(70)).toBe('warn')
    expect(thresholdStatus(84.9)).toBe('warn')
    expect(thresholdStatus(85)).toBe('reduce')
    expect(thresholdStatus(94.9)).toBe('reduce')
    expect(thresholdStatus(95)).toBe('shed')
    const r = computeCostModel(load(), { fixture: 'M' })
    expect(line(r, 'ai.providerDailyUsage').value).toBe(80) // 40 / 50
    expect(line(r, 'ai.providerDailyUsage').status).toBe('warn')
  })

  it('backup example from the brief', () => {
    const r = computeCostModel(withValue('egress.backupMbPerNight', 100), { fixture: 'M' })
    expect(line(r, 'egress.backupGbMonth').value).toBeCloseTo(3, 9)
    expect(line(r, 'egress.backupGbMonth').unit).toBe('GB/month')
  })

  it('cached and uncached egress are never summed', () => {
    const a = load()
    a.egress.cachedEgressGbPerMonth.value = 2.5
    const r = computeCostModel(a, { fixture: 'M' })
    const ids = r.lines.map((l: Line) => l.id)
    expect(ids.filter((i: string) => /total.*egress|egress.*total|egress\.(all|combined)/i.test(i))).toEqual([])
    const unc = line(r, 'egress.uncachedGbMonth').value as number
    expect(line(r, 'egress.uncachedUsage').value).toBeCloseTo((unc / 5) * 100, 9)
    expect(line(r, 'egress.cachedGbMonth').value).toBe(2.5)
    expect(line(r, 'egress.cachedUsage').value).toBe(50)
    expect(line(r, 'egress.cachedUsage').status).toBe('ok')
  })

  it('cached egress is UNVERIFIED without Supabase usage and never derived from the Dashboard cache', () => {
    const a = load()
    expect(a.egress.cachedEgressGbPerMonth.value).toBeNull()
    for (const rate of [0, 0.9]) {
      a.traffic.dashboardCacheHitRate.value = rate
      const r = computeCostModel(a, { fixture: 'M' })
      expect(line(r, 'egress.cachedGbMonth').value).toBe('UNVERIFIED')
      expect(line(r, 'egress.cachedUsage').value).toBe('UNVERIFIED')
    }
  })

  it('egress uses the fixture snapshot bytes, operations and cache hit rate', () => {
    const a = load()
    a.traffic.requestsPerDay.value = 1000
    a.traffic.dashboardCacheHitRate.value = 0
    a.egress.backupMbPerNight.value = 0
    for (const k of Object.keys(a.traffic.bytesPerRequestByGroup)) a.traffic.bytesPerRequestByGroup[k].value = 0
    const miss = computeCostModel(a, { fixture: 'M' })
    // 1000 requests / 2 per operation = 500 operations x 15% = 75 snapshot builds/day, all misses
    expect(line(miss, 'egress.uncachedGbMonth').value).toBeCloseTo((75 * 1806491 * 30) / 1e9, 9)
    a.traffic.dashboardCacheHitRate.value = 0.9
    const hit = computeCostModel(a, { fixture: 'M' })
    expect(line(miss, 'egress.uncachedGbMonth').value).toBeGreaterThan(line(hit, 'egress.uncachedGbMonth').value as number)
    expect(line(hit, 'egress.uncachedGbMonth').value).toBeCloseTo((7.5 * 1806491 * 30) / 1e9, 9)
    a.traffic.snapshotCallsPerDashboardOperation.value = 2
    expect(line(computeCostModel(a, { fixture: 'S' }), 'egress.uncachedGbMonth').value).toBeCloseTo((15 * 382859 * 30) / 1e9, 9)
    expect(line(hit, 'egress.dashboardUncachedGbMonth').label).toMatch(/estimate from assumptions/i)
  })

  it('rejects ocr.enabled other than 0 or 1, negatives and a mix group without bytes', () => {
    for (const bad of [2, 0.5]) expect(() => computeCostModel(withValue('ocr.enabled', bad), { fixture: 'M' })).toThrow(/ocr\.enabled/)
    expect(() => computeCostModel(withValue('traffic.requestsPerDay', -1), { fixture: 'M' })).toThrow(/requestsPerDay/)
    const a = load()
    delete a.traffic.bytesPerRequestByGroup.billing
    expect(() => computeCostModel(a, { fixture: 'M' })).toThrow(/billing/)
  })

  it('rejects an operation mix that does not sum to 100', () => {
    const a = withValue('traffic.operationMix.portal', 25)
    expect(() => computeCostModel(a, { fixture: 'M' })).toThrow(/traffic\.operationMix must sum to 100/)
    const b = withValue('traffic.operationMix.portal', 45)
    expect(() => computeCostModel(b, { fixture: 'M' })).toThrow(/traffic\.operationMix must sum to 100/)
  })

  it('rejects a bytes group that is not in the operation mix, naming the key', () => {
    const a = load()
    a.traffic.bytesPerRequestByGroup.unknown_group = { value: 1000, unit: 'bytes', basis: 'assumption', note: 'test' }
    expect(() => computeCostModel(a, { fixture: 'M' })).toThrow(/traffic\.operationMix\.unknown_group is missing/)
  })

  it('OCR disabled is 0 with a note; enabled is a 30 USD monthly ceiling', () => {
    const off = computeCostModel(load(), { fixture: 'M' })
    expect(line(off, 'ocr.costUsdMonth').value).toBe(0)
    expect((off.lines.find((l: Line) => l.id === 'ocr.costUsdMonth') as { note?: string }).note).toMatch(/disabled/i)
    const on = computeCostModel(withValue('ocr.enabled', 1), { fixture: 'M' })
    expect(line(on, 'ocr.costUsdMonth').value).toBe(30)
  })

  it('function limit is UNVERIFIED while the plan limit is unknown', () => {
    const r = computeCostModel(load(), { fixture: 'M' })
    expect(line(r, 'functions.limitUsage').value).toBe('UNVERIFIED')
    expect(line(r, 'functions.invocationsMonth').value).toBe((20000 + 300) * 30)
  })

  it('every line carries the weakest basis', () => {
    const r = computeCostModel(load(), { fixture: 'M' })
    expect(line(r, 'ai.callsPerDay').basis).toBe('assumption') // activeAiUsers is an assumption
    expect(line(r, 'ai.providerDailyUsage').basis).toBe('assumption')
    expect(line(r, 'egress.backupGbMonth').basis).toBe('assumption')
    const a = load()
    a.ai.activeAiUsers.basis = 'source'
    a.ai.peakMinutes.basis = 'source'
    expect(line(computeCostModel(a, { fixture: 'M' }), 'ai.callsPerDay').basis).toBe('source')
    expect(line(computeCostModel(a, { fixture: 'M' }), 'ai.providerDailyUsage').basis).toBe('public-pricing-unverified')
    expect(line(r, 'ai.costUsdMonth').basis).toBe('assumption')
    expect(r.lines.every((l: Line) => ['source', 'measured-mock', 'public-pricing-unverified', 'assumption'].includes(l.basis))).toBe(true)
  })

  it('markdown starts with the assumptions notice', () => {
    const r = computeCostModel(load(), { fixture: 'M' })
    const md = formatMarkdown(r)
    expect(md.startsWith('Dự toán từ giả định — không phải số đo.')).toBe(true)
    expect(md).toContain('UNPRICED')
    expect(md).toContain('| basis |')
  })

  it('rejects an input without basis', () => {
    const a = load()
    delete a.ai.userDaily.basis
    expect(() => computeCostModel(a, { fixture: 'M' })).toThrow(/ai\.userDaily/)
    const b = load()
    delete b.egress.snapshotBytes.M.basis
    expect(() => computeCostModel(b, { fixture: 'M' })).toThrow(/egress\.snapshotBytes\.M/)
  })

  it('cost-assumptions.json is valid and every value has a basis', () => {
    const a = load()
    expect(a._notice).toBe('Dự toán từ giả định — không phải số đo. Số thật: BLOCKED (DEC-08), usage/giá: PENDING (DEC-09).')
    const leaves: string[] = []
    const walk = (n: Record<string, unknown>, path: string) => {
      if ('value' in n) {
        leaves.push(path)
        expect(['assumption', 'source', 'measured-mock', 'public-pricing-unverified']).toContain(n.basis)
        expect(typeof n.unit).toBe('string')
        expect(typeof n.note).toBe('string')
        return
      }
      for (const [k, v] of Object.entries(n)) if (!k.startsWith('_')) walk(v as Record<string, unknown>, `${path}.${k}`)
    }
    for (const g of ['ai', 'ocr', 'traffic', 'egress', 'functions']) walk(a[g], g)
    expect(leaves.length).toBeGreaterThan(30)
    expect(a.ai.globalDaily.value).toBe(40)
    expect(a.ai.pricePerMTokIn.value).toBeNull()
    expect(a.egress.snapshotBytes).toMatchObject({ S: { value: 382859 }, M: { value: 1806491 }, L: { value: 5662153 } })
    expect(Object.values(a.traffic.operationMix).reduce((s: number, i) => s + (i as { value: number }).value, 0)).toBe(100)
    expect(() => computeCostModel(a, { fixture: 'L' })).not.toThrow()
  })

  it('main prints markdown or json and fails with a message on bad input', async () => {
    const out: string[] = []
    const err: string[] = []
    const io = { stdout: { write: (s: string) => out.push(s) }, stderr: { write: (s: string) => err.push(s) }, readFile: (p: string) => readFileSync(p, 'utf8') }
    expect(await main(['--assumptions', FILE, '--fixture', 'M', '--format', 'md'], io)).toBe(0)
    expect(out.join('')).toMatch(/^Dự toán từ giả định/)
    out.length = 0
    expect(await main(['--assumptions', FILE, '--format', 'json'], io)).toBe(0)
    expect(JSON.parse(out.join('')).lines.length).toBeGreaterThan(10)
    expect(await main(['--assumptions', FILE, '--fixture', 'XL'], io)).toBe(1)
    expect(await main([], io)).toBe(1)
    expect(err.join('')).toMatch(/Unknown fixture|Usage/)
  })
})
