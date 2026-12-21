// Guarded load runner (brief §8.3, design §13.8). Plain Node ESM, no dependencies.
// `plan` is a dry run: no guard, no network. `run` sends GET requests only, and only after
// assertTargetAllowed, assertIsolatedDb and validateRoutes have all passed. Output carries route
// templates only: never paths, cookies, project refs or full URLs.
// Not run in PR 08: real numbers are BLOCKED (DEC-08).
import { appendFileSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { assertIsolatedDb, assertTargetAllowed, CONFIRM_FLAG } from './guard.mjs'
import { OPERATION_MIX, SCENARIOS, validateRoutes, vusAt } from './load/scenarios.mjs'
import { percentile } from './measure-api.mjs'

export const REQUEST_TIMEOUT_MS = 30_000
const ERROR_WINDOW_MS = 60_000
const ERROR_MIN_SAMPLES = 50
const ERROR_RATE_LIMIT = 0.02
const INFLIGHT_WINDOW_MS = 300_000
const TICK_MS = 1000

const sumStages = (scenario, fn) => scenario.stages.reduce((acc, stage) => acc + fn(stage), 0)

export function planScenario(scenario, { routesPerVuAction = 2 } = {}) {
  const [minThink, maxThink] = scenario.thinkTimeSec
  const totalSec = sumStages(scenario, s => s.durationSec)
  const peakVus = Math.max(0, ...scenario.stages.flatMap(s => [s.startVus, s.endVus]))
  const vuSeconds = sumStages(scenario, s => (s.durationSec * (s.startVus + s.endVus)) / 2)
  const meanThink = (minThink + maxThink) / 2
  return {
    totalSec,
    peakVus,
    estRequests: Math.round((vuSeconds * routesPerVuAction) / meanThink),
    estRps: { min: (peakVus * routesPerVuAction) / maxThink, max: (peakVus * routesPerVuAction) / minThink },
  }
}

// VU count per second, run-length encoded so long scenarios stay readable.
export function scheduleOf(scenario) {
  const total = sumStages(scenario, s => s.durationSec)
  const out = []
  for (let t = 0; t < total; t += 1) {
    const vus = vusAt(scenario, t)
    const last = out.at(-1)
    if (last && last.vus === vus) last.toSec = t + 1
    else out.push({ fromSec: t, toSec: t + 1, vus })
  }
  return out
}

// A redirect (redirect: 'manual') means the session was not accepted: like measure-api, it is an error.
const isRedirect = status => status >= 300 && status < 400
// An error is a 5xx, a 3xx, a timeout or a network failure (status 0, including a failure while reading
// the body after headers arrived). 429 and other 4xx are counted separately.
const isError = s => s.timeout === true || s.status === 0 || s.status >= 500 || isRedirect(s.status)

export function evaluateStop({ now, samples, inflightHistory, completed, maxRequests, inflight, inflightCap }) {
  // Any 401/403 or redirect on a route declared for the role means the role or session is wrong: stop at once.
  if (samples.some(s => s.authExpected !== false && (s.status === 401 || s.status === 403 || isRedirect(s.status)))) return 'auth_mismatch'
  const recent = samples.filter(s => s.t > now - ERROR_WINDOW_MS && s.t <= now)
  if (recent.length >= ERROR_MIN_SAMPLES && recent.filter(s => !s.ok).length / recent.length > ERROR_RATE_LIMIT) return 'error_rate'
  if (typeof inflightCap === 'number' && typeof inflight === 'number' && inflight > inflightCap) return 'inflight_cap'
  if (inflightGrowing(now, inflightHistory)) return 'inflight_growth'
  if (completed >= maxRequests) return 'budget'
  return null
}

// Sustained growth over a full 300 s window: the lowest inflight of the last 150 s is above the highest of the
// first 150 s. Tolerates the dips completions cause; a noisy plateau never trips it.
function inflightGrowing(now, history) {
  const from = now - INFLIGHT_WINDOW_MS
  const mid = now - INFLIGHT_WINDOW_MS / 2
  let startIndex = -1
  for (let i = 0; i < history.length; i += 1) if (history[i].t <= from) startIndex = i
  if (startIndex < 0) return false
  const points = history.slice(startIndex).filter(p => p.t <= now)
  const first = points.filter(p => p.t < mid).map(p => p.inflight)
  const second = points.filter(p => p.t >= mid).map(p => p.inflight)
  if (!first.length || !second.length) return false
  return Math.min(...second) > Math.max(...first)
}

export function summarizeRun(records) {
  const groups = new Map()
  for (const r of records) {
    const key = `GET ${r.template}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r)
  }
  const byTemplate = {}
  for (const [key, group] of groups) {
    const durations = group.filter(r => !r.timeout).map(r => r.durationMs)
    byTemplate[key] = {
      count: group.length,
      p50: percentile(durations, 50),
      p95: percentile(durations, 95),
      p99: percentile(durations, 99),
      errorRate: group.filter(isError).length / group.length,
      status429: group.filter(r => r.status === 429).length,
      timeouts: group.filter(r => r.timeout).length,
    }
  }
  const vus = records.map(r => r.vus).filter(v => typeof v === 'number')
  const spanMs = records.length ? Math.max(...records.map(r => r.t)) - Math.min(...records.map(r => r.startT)) : 0
  return {
    accounts: new Set(records.map(r => r.account)).size,
    maxVus: vus.length ? Math.max(...vus) : null,
    maxInflight: records.length ? Math.max(...records.map(r => r.inflight)) : 0,
    completedRps: spanMs > 0 ? records.length / (spanMs / 1000) : null,
    byTemplate,
  }
}

function pickerFor(routes, random, mix) {
  const byGroup = new Map()
  for (const r of routes) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, [])
    byGroup.get(r.group).push(r)
  }
  const weights = mix ?? OPERATION_MIX
  const weighted = [...byGroup.keys()].map(g => [g, Object.hasOwn(weights, g) ? weights[g] : 0]).filter(([, w]) => w > 0)
  if (!weighted.length) throw new Error('Refusing to run: every route group present has weight 0 in the operation mix')
  const total = weighted.reduce((a, [, w]) => a + w, 0)
  return () => {
    let x = random() * total
    let group = weighted.at(-1)[0]
    for (const [g, w] of weighted) {
      if (x < w) {
        group = g
        break
      }
      x -= w
    }
    const list = byGroup.get(group)
    return list[Math.min(list.length - 1, Math.floor(random() * list.length))]
  }
}

export async function runLoad({
  scenario,
  url,
  routes,
  cookies,
  fetchImpl,
  now,
  sleep,
  random,
  arrivalRate,
  maxRequests,
  out,
  routesPerVuAction = 2,
  timeoutSignal = ms => AbortSignal.timeout(ms),
  mix,
  inflightCap,
}) {
  if (!routes.length) throw new Error('Refusing to run: no routes given')
  for (const r of routes) {
    if (!cookies[r.role]) throw new Error(`Refusing to run: no cookie for role ${r.role}`)
  }
  const pick = pickerFor(routes, random, mix)
  // Open loop only: arrivals do not wait, so a hung target grows inflight without bound. Closed loop is capped by VUs.
  const cap = arrivalRate ? (inflightCap ?? 2 * planScenario(scenario).peakVus) : undefined
  const totalMs = sumStages(scenario, s => s.durationSec) * 1000
  const [minThink, maxThink] = scenario.thinkTimeSec
  const start = now()
  const elapsedSec = () => (now() - start) / 1000
  const state = { stopReason: null, stopped: false, issued: 0, completed: 0, inflight: 0, activeVus: 0 }
  const records = []
  let samples = []
  let inflightHistory = []

  const check = () => {
    if (state.stopped) return
    const t = now()
    samples = samples.filter(s => s.t > t - ERROR_WINDOW_MS)
    const reason = evaluateStop({ now: t, samples, inflightHistory, completed: state.completed, maxRequests, inflight: state.inflight, inflightCap: cap })
    if (reason) {
      state.stopReason = reason
      state.stopped = true
    }
  }
  const noteInflight = () => {
    const t = now()
    inflightHistory.push({ t, inflight: state.inflight })
    const keepFrom = inflightHistory.findLastIndex(p => p.t <= t - INFLIGHT_WINDOW_MS)
    if (keepFrom > 0) inflightHistory = inflightHistory.slice(keepFrom)
  }

  async function request(vu) {
    const route = pick()
    const target = new URL(route.path, url)
    if (target.origin !== url.origin) throw new Error('Refusing to request: route path leaves the guarded origin')
    state.issued += 1
    state.inflight += 1
    const inflight = state.inflight
    const vus = vu === null ? null : state.activeVus
    const startT = now()
    let status = 0
    let bytes = 0
    let timeout = false
    try {
      const response = await fetchImpl(target, {
        method: 'GET',
        redirect: 'manual',
        headers: { cookie: cookies[route.role] },
        signal: timeoutSignal(REQUEST_TIMEOUT_MS),
      })
      status = response.status
      bytes = (await response.arrayBuffer()).byteLength
    }
    catch (error) {
      // Covers failures before headers and while reading the body: either way the response did not complete.
      status = 0
      bytes = 0
      timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    }
    state.inflight -= 1
    state.completed += 1
    const t = now()
    const record = { t: t - start, startT: startT - start, vu, vus, account: route.role, inflight, group: route.group, template: route.template, status, durationMs: t - startT, bytes, timeout }
    records.push(record)
    samples.push({ t, ok: !isError({ status, timeout }), status, authExpected: true })
    out.write(`${JSON.stringify({ t: record.t, vu, group: route.group, template: route.template, status, durationMs: record.durationMs, bytes })}\n`)
    check()
  }

  const canIssue = () => {
    if (state.stopped) return false
    if (state.issued >= maxRequests) return false
    return true
  }

  if (arrivalRate) {
    // Open loop: arrivals do not wait for responses, so a slow target shows up as growing inflight.
    const pending = []
    const intervalMs = 1000 / arrivalRate
    while (!state.stopped && now() - start < totalMs && canIssue()) {
      pending.push(request(null))
      noteInflight()
      check()
      await sleep(intervalMs)
    }
    await Promise.all(pending)
  }
  else {
    // Closed loop: VU i acts only while i < vusAt(t); each action is routesPerVuAction requests, then think time.
    const active = new Set()
    const workers = []
    const vuLoop = async (vu) => {
      state.activeVus += 1
      try {
        while (!state.stopped) {
          for (let k = 0; k < routesPerVuAction; k += 1) {
            if (vu >= vusAt(scenario, elapsedSec()) || !canIssue()) return
            await request(vu)
          }
          await sleep((minThink + random() * (maxThink - minThink)) * 1000)
        }
      }
      finally {
        state.activeVus -= 1
        active.delete(vu)
      }
    }
    while (!state.stopped && now() - start < totalMs) {
      const target = vusAt(scenario, elapsedSec())
      for (let vu = 0; vu < target; vu += 1) {
        if (!active.has(vu)) {
          active.add(vu)
          workers.push(vuLoop(vu))
        }
      }
      noteInflight()
      check()
      if (state.issued >= maxRequests && state.inflight === 0) break
      await sleep(TICK_MS)
    }
    await Promise.all(workers)
  }
  check()
  return { stopReason: state.stopReason, summary: { ...summarizeRun(records), stopReason: state.stopReason } }
}

// Seeded PRNG (mulberry32) so a run's pacing can be replayed.
export function seededRandom(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === CONFIRM_FLAG) args.confirmIsolated = true
    else if (arg === '--reweight-missing') args.reweightMissing = true
    else if (arg === '--scenario') args.scenario = argv[++i]
    else if (arg === '--base-url') args.baseUrl = argv[++i]
    else if (arg === '--routes') args.routes = argv[++i]
    else if (arg === '--allow-host') args.allowHost = argv[++i]
    else if (arg === '--arrival-rate') args.arrivalRate = Number(argv[++i])
    else if (arg === '--max-requests') args.maxRequests = Number(argv[++i])
    else if (arg === '--max-inflight') args.maxInflight = Number(argv[++i])
    else if (arg === '--out') args.out = argv[++i]
    else if (arg === '--seed') args.seed = Number(argv[++i])
    else if (arg === '--sha') args.sha = argv[++i]
    else args._.push(arg)
  }
  return args
}

function scenarioFor(id) {
  if (!id || !Object.hasOwn(SCENARIOS, id)) throw new Error(`Refusing: unknown scenario; use one of ${Object.keys(SCENARIOS).join(', ')}`)
  const scenario = SCENARIOS[id]
  if (!scenario.runnable) throw new Error(`Refusing: scenario ${id} is not runnable: ${scenario.reason}`)
  return scenario
}

const cookieVar = role => `PERF_LOAD_COOKIE_${String(role).toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
const defaultMaxRequests = plan => Math.ceil(plan.estRps.max * plan.totalSec)

const USAGE = `Usage: plan --scenario <id> | run --scenario <id> --base-url <url> --routes <file.json> ${CONFIRM_FLAG} [--allow-host <h>] [--arrival-rate <rps>] [--max-requests <n>] [--max-inflight <n>] [--out <file.ndjson>] [--seed <n>] [--sha <git sha>] [--reweight-missing]`

export async function main(argv, {
  env = process.env,
  fetchImpl = fetch,
  stdout = process.stdout,
  stderr = process.stderr,
  now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  random,
  readFile = path => readFileSync(path, 'utf8'),
} = {}) {
  const args = parseArgs(argv)
  const command = args._[0]
  try {
    if (command === 'plan') {
      const scenario = scenarioFor(args.scenario)
      const plan = planScenario(scenario)
      stdout.write(`${JSON.stringify({
        mode: 'plan (dry run, no network)',
        scenario: args.scenario,
        proves: scenario.proves,
        thinkTimeSec: scenario.thinkTimeSec,
        ...plan,
        defaultMaxRequests: defaultMaxRequests(plan),
        schedule: scheduleOf(scenario),
      }, null, 2)}\n`)
      return 0
    }
    if (command === 'run') {
      const scenario = scenarioFor(args.scenario)
      // Both guards, in this order, before the routes file is read or anything is sent.
      const url = assertTargetAllowed({ baseUrl: args.baseUrl, confirmIsolated: Boolean(args.confirmIsolated), allowHost: args.allowHost, env })
      assertIsolatedDb({ baseUrl: args.baseUrl, env })
      if (!args.routes) throw new Error('--routes <file.json> is required')
      let parsed
      try {
        parsed = JSON.parse(readFile(args.routes))
      }
      catch {
        throw new Error('Refusing to run: routes file is not valid JSON')
      }
      const { routes, mix, reweighted } = validateRoutes(Array.isArray(parsed) ? parsed : parsed?.routes, { reweightMissing: Boolean(args.reweightMissing) })
      const cookies = {}
      for (const role of new Set(routes.map(r => r.role))) {
        const value = (env[cookieVar(role)] ?? '').trim()
        if (!value) throw new Error(`Refusing to run: ${cookieVar(role)} is not set`)
        cookies[role] = value
      }
      const plan = planScenario(scenario)
      const maxRequests = Number.isInteger(args.maxRequests) && args.maxRequests > 0 ? args.maxRequests : defaultMaxRequests(plan)
      const arrivalRate = Number.isFinite(args.arrivalRate) && args.arrivalRate > 0 ? args.arrivalRate : undefined
      const seed = Number.isInteger(args.seed) ? args.seed : 1
      const inflightCap = Number.isInteger(args.maxInflight) && args.maxInflight > 0 ? args.maxInflight : undefined
      const out = args.out ? { write: line => appendFileSync(args.out, line) } : stdout
      const startedAt = new Date(now()).toISOString()
      const { stopReason, summary } = await runLoad({
        scenario,
        url,
        routes,
        cookies,
        fetchImpl,
        now,
        sleep,
        random: random ?? seededRandom(seed),
        arrivalRate,
        maxRequests,
        out,
        mix,
        inflightCap,
      })
      stdout.write(`${JSON.stringify({
        summary: { ...summary, mode: arrivalRate ? 'open-loop' : 'closed-loop', mix, reweighted },
        run: { scenario: args.scenario, seed, sha: args.sha ?? null, maxRequests, arrivalRate: arrivalRate ?? null, startedAt, node: process.version },
      })}\n`)
      if (stopReason && stopReason !== 'budget') {
        stderr.write(`Stopped early: ${stopReason}\n`)
        return 2
      }
      return 0
    }
    throw new Error(USAGE)
  }
  catch (error) {
    stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
