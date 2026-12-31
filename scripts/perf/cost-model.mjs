// Pure cost model (brief §9, design §13.8). Plain Node ESM, no dependencies, no network.
// Every figure is derived from labelled assumptions: this is a forecast, not a measurement.
// Real usage and prices: PENDING (DEC-09); real load numbers: BLOCKED (DEC-08).
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const BASES = ['source', 'measured-mock', 'public-pricing-unverified', 'assumption']
const DAYS = 30
const GB = 1e9 // decimal GB, as the brief's 100 MB x 30 = 3 GB example

export function thresholdStatus(pct) {
  if (pct >= 95) return 'shed'
  if (pct >= 85) return 'reduce'
  if (pct >= 70) return 'warn'
  return 'ok'
}

const isInput = node => node && typeof node === 'object' && 'value' in node

// Walks the assumptions and throws, naming the key path, on any input without a valid basis.
export function validateAssumptions(assumptions) {
  const walk = (node, path) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) throw new Error(`Invalid assumptions: ${path} must be an object`)
    if (isInput(node)) {
      if (!BASES.includes(node.basis)) throw new Error(`Invalid assumptions: ${path} has no valid basis (one of ${BASES.join(', ')})`)
      if (node.value !== null && (typeof node.value !== 'number' || !Number.isFinite(node.value) || node.value < 0)) throw new Error(`Invalid assumptions: ${path}.value must be a non-negative finite number or null`)
      if (typeof node.unit !== 'string' || !node.unit) throw new Error(`Invalid assumptions: ${path} has no unit`)
      if (typeof node.note !== 'string' || !node.note) throw new Error(`Invalid assumptions: ${path} has no note`)
      return
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('_')) continue
      walk(child, `${path}.${key}`)
    }
  }
  for (const group of ['ai', 'ocr', 'traffic', 'egress', 'functions']) {
    if (!assumptions || typeof assumptions[group] !== 'object') throw new Error(`Invalid assumptions: ${group} is missing`)
    walk(assumptions[group], group)
  }
}

const weakest = (...inputs) => inputs.reduce((worst, i) => (BASES.indexOf(i.basis) > BASES.indexOf(worst) ? i.basis : worst), 'source')
const needNumber = (input, path) => {
  if (input.value === null) throw new Error(`Invalid assumptions: ${path} must not be null`)
  return input.value
}

export function computeCostModel(assumptions, { fixture = 'M' } = {}) {
  validateAssumptions(assumptions)
  const { ai, ocr, traffic, egress, functions } = assumptions
  if (!Object.hasOwn(egress.snapshotBytes, fixture)) throw new Error(`Unknown fixture: ${fixture}`)
  const lines = []
  const add = (id, label, value, unit, inputs, extra = {}) => {
    lines.push({ id, label, value, unit, basis: weakest(...inputs), ...extra })
    return lines.at(-1)
  }

  // AI provider calls: capped by whichever quota binds first.
  const gd = needNumber(ai.globalDaily, 'ai.globalDaily')
  const ud = needNumber(ai.userDaily, 'ai.userDaily') * needNumber(ai.activeAiUsers, 'ai.activeAiUsers')
  const gm = needNumber(ai.globalMinute, 'ai.globalMinute') * needNumber(ai.peakMinutes, 'ai.peakMinutes')
  const callsDay = Math.min(gd, ud, gm)
  const bindIn = [ai.globalDaily, ai.userDaily, ai.activeAiUsers, ai.globalMinute, ai.peakMinutes]
  add('ai.callsPerDay', 'Provider calls per day (min of quotas)', callsDay, 'calls/day', bindIn)
  const callsMonth = callsDay * DAYS
  add('ai.callsPerMonth', 'Provider calls per month', callsMonth, 'calls/month', bindIn)
  const dailyPct = (callsDay / needNumber(ai.providerFreeDaily, 'ai.providerFreeDaily')) * 100
  add('ai.providerDailyUsage', 'Provider free daily limit used', dailyPct, '% of daily limit', [...bindIn, ai.providerFreeDaily], { status: thresholdStatus(dailyPct) })
  const perMinute = Math.min(needNumber(ai.globalMinute, 'ai.globalMinute'), callsDay)
  const minutePct = (perMinute / needNumber(ai.providerFreeMinute, 'ai.providerFreeMinute')) * 100
  add('ai.providerMinuteUsage', 'Provider free per-minute limit used at peak', minutePct, '% of per-minute limit', [ai.globalMinute, ai.providerFreeMinute, ...bindIn], { status: thresholdStatus(minutePct) })

  const tokIn = (callsMonth * needNumber(ai.tokensInPerCall, 'ai.tokensInPerCall')) / 1e6
  const tokOut = (callsMonth * needNumber(ai.tokensOutPerCall, 'ai.tokensOutPerCall')) / 1e6
  add('ai.mtokIn', 'Input tokens per month', tokIn, 'MTok/month', [...bindIn, ai.tokensInPerCall])
  add('ai.mtokOut', 'Output tokens per month', tokOut, 'MTok/month', [...bindIn, ai.tokensOutPerCall])
  const priced = ai.pricePerMTokIn.value !== null && ai.pricePerMTokOut.value !== null
  const aiCost = priced ? tokIn * ai.pricePerMTokIn.value + tokOut * ai.pricePerMTokOut.value : 'UNPRICED'
  const aiInputs = [...bindIn, ai.tokensInPerCall, ai.tokensOutPerCall, ai.pricePerMTokIn, ai.pricePerMTokOut]
  add('ai.costUsdMonth', 'AI model cost per month', aiCost, 'USD/month', aiInputs)

  // OCR: disabled is a real 0 (nothing runs); enabled is the hard budget ceiling.
  if (ocr.enabled.value !== 0 && ocr.enabled.value !== 1) throw new Error('Invalid assumptions: ocr.enabled must be exactly 0 or 1')
  const ocrOn = ocr.enabled.value === 1
  const ocrCost = ocrOn ? needNumber(ocr.dailyBudgetUsd, 'ocr.dailyBudgetUsd') * DAYS : 0
  add('ocr.costUsdMonth', 'OCR cost ceiling per month', ocrCost, 'USD/month', [ocr.enabled, ocr.dailyBudgetUsd], {
    note: ocrOn ? 'Ceiling: daily budget x 30, not a forecast of actual spend' : 'OCR disabled: 0 because nothing runs, not because the price is known',
  })
  add('total.costUsdMonth', 'Total variable cost per month (AI + OCR)', aiCost === 'UNPRICED' ? 'UNPRICED' : aiCost + ocrCost, 'USD/month', [...aiInputs, ocr.enabled, ocr.dailyBudgetUsd], {
    note: 'Egress and function usage are quota usage, not priced here',
  })

  // Supabase egress: uncached and cached are separate pools and are never summed.
  const perDay = needNumber(traffic.requestsPerDay, 'traffic.requestsPerDay')
  const hit = needNumber(traffic.dashboardCacheHitRate, 'traffic.dashboardCacheHitRate')
  if (hit < 0 || hit > 1) throw new Error('Invalid assumptions: traffic.dashboardCacheHitRate must be within 0..1')
  const mixSum = Object.keys(traffic.operationMix).reduce((sum, group) => sum + needNumber(traffic.operationMix[group], `traffic.operationMix.${group}`), 0)
  if (Math.abs(mixSum - 100) > 1e-9) throw new Error('Invalid assumptions: traffic.operationMix must sum to 100')
  const share = group => needNumber(traffic.operationMix[group] ?? { value: 0 }, `traffic.operationMix.${group}`) / 100
  const snap = egress.snapshotBytes[fixture]
  const perOp = needNumber(traffic.apiRequestsPerOperation, 'traffic.apiRequestsPerOperation')
  if (perOp <= 0) throw new Error('Invalid assumptions: traffic.apiRequestsPerOperation must be positive')
  const dashOps = (perDay / perOp) * share('dashboard')
  const snapshotBuilds = dashOps * needNumber(traffic.snapshotCallsPerDashboardOperation, 'traffic.snapshotCallsPerDashboardOperation') * (1 - hit)
  const dashMissBytes = snapshotBuilds * snap.value
  let otherBytes = 0
  const otherInputs = []
  for (const group of Object.keys(traffic.operationMix)) {
    if (group === 'dashboard') continue
    if (!Object.hasOwn(traffic.bytesPerRequestByGroup, group)) throw new Error(`Invalid assumptions: traffic.bytesPerRequestByGroup.${group} is missing`)
  }
  for (const group of Object.keys(traffic.bytesPerRequestByGroup)) {
    if (!Object.hasOwn(traffic.operationMix, group)) throw new Error(`Invalid assumptions: traffic.operationMix.${group} is missing`)
  }
  for (const [group, bytes] of Object.entries(traffic.bytesPerRequestByGroup)) {
    otherBytes += perDay * share(group) * needNumber(bytes, `traffic.bytesPerRequestByGroup.${group}`)
    otherInputs.push(bytes, traffic.operationMix[group])
  }
  const backupBytes = needNumber(egress.backupMbPerNight, 'egress.backupMbPerNight') * 1e6
  const common = [traffic.requestsPerDay, traffic.apiRequestsPerOperation, traffic.snapshotCallsPerDashboardOperation, traffic.operationMix.dashboard, traffic.dashboardCacheHitRate, snap]
  add('egress.dashboardUncachedGbMonth', `Estimate from assumptions: Dashboard snapshot builds on cache misses (fixture ${fixture}); operations/day x dashboard share x snapshot calls x miss rate`, (dashMissBytes * DAYS) / GB, 'GB/month', common)
  add('egress.otherRoutesGbMonth', 'Estimate from assumptions: other routes (response bytes used as proxy for DB bytes)', (otherBytes * DAYS) / GB, 'GB/month', [traffic.requestsPerDay, ...otherInputs])
  add('egress.backupGbMonth', 'Backup download', (backupBytes * DAYS) / GB, 'GB/month', [egress.backupMbPerNight])
  const uncached = ((dashMissBytes + otherBytes + backupBytes) * DAYS) / GB
  const uncachedPct = (uncached / needNumber(egress.supabaseFreeUncachedGb, 'egress.supabaseFreeUncachedGb')) * 100
  add('egress.uncachedGbMonth', 'Estimate from assumptions: uncached egress per month (snapshot misses + other routes + backup)', uncached, 'GB/month', [...common, ...otherInputs, egress.backupMbPerNight])
  add('egress.uncachedUsage', 'Uncached egress vs free uncached limit', uncachedPct, '% of uncached limit', [...common, ...otherInputs, egress.backupMbPerNight, egress.supabaseFreeUncachedGb], { status: thresholdStatus(uncachedPct) })
  // Supabase cached egress (CDN) is its own input; the in-process Dashboard cache never produces it.
  const cachedIn = egress.cachedEgressGbPerMonth
  if (cachedIn.value === null) {
    add('egress.cachedGbMonth', 'Supabase cached egress per month', 'UNVERIFIED', 'GB/month', [cachedIn], { note: 'Needs Supabase usage (PENDING DEC-09); not derived from the Dashboard cache' })
    add('egress.cachedUsage', 'Cached egress vs free cached limit', 'UNVERIFIED', '% of cached limit', [cachedIn, egress.supabaseFreeCachedGb])
  }
  else {
    const cachedPct = (cachedIn.value / needNumber(egress.supabaseFreeCachedGb, 'egress.supabaseFreeCachedGb')) * 100
    add('egress.cachedGbMonth', 'Supabase cached egress per month', cachedIn.value, 'GB/month', [cachedIn])
    add('egress.cachedUsage', 'Cached egress vs free cached limit', cachedPct, '% of cached limit', [cachedIn, egress.supabaseFreeCachedGb], { status: thresholdStatus(cachedPct) })
  }

  // Function invocations: request volume plus cron; the plan limit is unverified when null.
  const cron = needNumber(functions.cronInvocationsPerDay, 'functions.cronInvocationsPerDay')
  const invocations = (perDay + cron) * DAYS
  add('functions.invocationsMonth', 'Function invocations per month (requests + cron)', invocations, 'invocations/month', [traffic.requestsPerDay, functions.cronInvocationsPerDay])
  const limit = functions.vercelMonthlyInvocationLimit
  if (limit.value === null) add('functions.limitUsage', 'Function invocations vs plan limit', 'UNVERIFIED', '% of plan limit', [traffic.requestsPerDay, functions.cronInvocationsPerDay, limit])
  else {
    const pct = (invocations / limit.value) * 100
    add('functions.limitUsage', 'Function invocations vs plan limit', pct, '% of plan limit', [traffic.requestsPerDay, functions.cronInvocationsPerDay, limit], { status: thresholdStatus(pct) })
  }

  return { notice: assumptions._notice, fixture, lines }
}

const fmt = (value) => {
  if (typeof value !== 'number') return String(value)
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, '')
}

export function formatMarkdown(result) {
  const rows = result.lines.map(l => `| \`${l.id}\` | ${l.label} | ${fmt(l.value)} | ${l.unit} | ${l.status ?? ''} | ${l.basis} | ${l.note ?? ''} |`)
  return [
    result.notice,
    '',
    `## Dự toán từ giả định — không phải số đo (fixture ${result.fixture})`,
    '',
    '| id | Mục | Giá trị | Đơn vị | Trạng thái | basis | Ghi chú |',
    '|---|---|---:|---|---|---|---|',
    ...rows,
    '',
    'Egress cached và uncached được tính riêng, không cộng thành một quỹ. `UNPRICED` = chưa biết giá (không phải 0); `UNVERIFIED` = chưa xác minh hạn mức.',
    '',
  ].join('\n')
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) throw new Error(`Unexpected argument: ${argv[i]}`)
    out[argv[i].slice(2)] = argv[i + 1]
    i += 1
  }
  return out
}

const USAGE = 'Usage: --assumptions <file.json> [--fixture S|M|L] [--format md|json]'

export async function main(argv, {
  stdout = process.stdout,
  stderr = process.stderr,
  readFile = path => readFileSync(path, 'utf8'),
} = {}) {
  try {
    const args = parseArgs(argv)
    if (!args.assumptions) throw new Error(USAGE)
    const format = args.format ?? 'md'
    if (!['md', 'json'].includes(format)) throw new Error(USAGE)
    const result = computeCostModel(JSON.parse(readFile(args.assumptions)), { fixture: args.fixture ?? 'M' })
    stdout.write(format === 'json' ? `${JSON.stringify(result, null, 2)}\n` : formatMarkdown(result))
    return 0
  }
  catch (error) {
    stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
