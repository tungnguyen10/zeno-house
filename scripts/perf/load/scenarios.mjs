// Load scenario definitions (brief §8.3) as pure data. Nothing here touches the network.
const THINK = [5, 10]
const flat = (vus, minutes) => [{ durationSec: minutes * 60, startVus: vus, endVus: vus }]

export const SCENARIOS = {
  smoke: { stages: flat(5, 5), thinkTimeSec: THINK, runnable: true, proves: 'The tool and the target environment work end to end at minimal load.' },
  normal: { stages: flat(15, 15), thinkTimeSec: THINK, runnable: true, proves: 'Normal daily load stays within latency and error targets.' },
  expected: { stages: flat(30, 30), thinkTimeSec: THINK, runnable: true, proves: 'The expected production load is sustained within targets.' },
  peak: { stages: flat(50, 15), thinkTimeSec: THINK, runnable: true, proves: 'Peak load is sustained and the headroom is known.' },
  burst: { stages: [{ durationSec: 300, startVus: 10, endVus: 50 }], thinkTimeSec: THINK, runnable: true, proves: 'A sudden ramp does not cause errors or latency collapse, and degradation is not hidden by waiting.' },
  soak: { stages: flat(20, 120), thinkTimeSec: THINK, runnable: true, proves: 'No leak or slow degradation over two hours.' },
  stress: { stages: [{ durationSec: 600, startVus: 50, endVus: 100 }], thinkTimeSec: THINK, runnable: true, proves: 'The saturation point and the failure mode beyond peak.' },
  month_end: {
    stages: [],
    thinkTimeSec: THINK,
    runnable: false,
    reason: 'needs writes and push; BLOCKED until an isolated DB and write fixture exist (DEC-08)',
    proves: 'Month-end billing, payment and notification bursts behave correctly.',
  },
}

export const OPERATION_MIX = {
  portal: 35,
  dashboard: 15,
  property: 10,
  tenant_contract: 10,
  billing: 15,
  payment: 5,
  meter: 5,
  ai: 5,
}

const AI_TEMPLATE = '/api/ai/suggestions'

export function validateRoutes(routes, { reweightMissing = false } = {}) {
  if (!Array.isArray(routes)) throw new Error('Refusing to run: routes must be an array')
  for (const route of routes) {
    if (!route || !Object.hasOwn(OPERATION_MIX, route.group)) throw new Error('Refusing to run: route group is unknown')
    if ((route.method ?? 'GET') !== 'GET') throw new Error('Refusing to run: only GET routes are allowed')
    if (typeof route.path !== 'string' || !/^\/(?!\/)/.test(route.path) || route.path.includes('\\')) {
      throw new Error('Refusing to run: route path must start with a single "/" (no absolute or protocol-relative URLs)')
    }
    if (typeof route.template !== 'string' || /\d/.test(route.template)) {
      throw new Error('Refusing to run: route template must not contain digits')
    }
    if (route.group === 'ai' && (route.template !== AI_TEMPLATE || new URL(route.path, 'http://x.invalid').pathname !== AI_TEMPLATE)) {
      throw new Error(`Refusing to run: the ai group only allows GET ${AI_TEMPLATE}`)
    }
  }
  if (!routes.length) throw new Error('Refusing to run: no routes given')
  const present = new Set(routes.map(r => r.group))
  const missing = Object.keys(OPERATION_MIX).filter(g => !present.has(g))
  if (missing.length && !reweightMissing) {
    throw new Error(`Refusing to run: no routes for group(s) ${missing.join(', ')}; add routes or pass --reweight-missing`)
  }
  return { routes, mix: reweight(present), reweighted: missing }
}

// Redistribute the mix over present groups; integers, largest remainder, always sums to 100.
function reweight(present) {
  const groups = Object.keys(OPERATION_MIX).filter(g => present.has(g))
  const total = groups.reduce((sum, g) => sum + OPERATION_MIX[g], 0)
  const mix = Object.fromEntries(Object.keys(OPERATION_MIX).map(g => [g, 0]))
  if (!total) return mix
  const exact = groups.map(g => ({ g, v: (OPERATION_MIX[g] * 100) / total }))
  for (const e of exact) mix[e.g] = Math.floor(e.v)
  let left = 100 - Object.values(mix).reduce((a, b) => a + b, 0)
  for (const e of [...exact].sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)))) {
    if (left <= 0) break
    mix[e.g] += 1
    left -= 1
  }
  return mix
}

export function vusAt(scenario, tSec) {
  let start = 0
  for (const stage of scenario.stages) {
    if (tSec <= start + stage.durationSec) {
      const ratio = stage.durationSec ? (tSec - start) / stage.durationSec : 1
      return Math.ceil(stage.startVus + (stage.endVus - stage.startVus) * Math.max(0, ratio))
    }
    start += stage.durationSec
  }
  return 0
}
