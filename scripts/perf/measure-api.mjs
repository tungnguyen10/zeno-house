// Guarded API measurement. Plain Node, no dependencies.
// Only GET, sequential, one connection. Run mode requires an explicit isolated-environment flag.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const CONFIRM_FLAG = '--i-confirm-isolated-environment'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])
const BUILTIN_DENY_SUFFIXES = ['supabase.co', 'vercel.app']
const LOG_PREFIX = '[api-performance]'

export function percentile(values, p) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.ceil((p * sorted.length) / 100)
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))]
}

export function parseServerTiming(header) {
  const text = header ?? ''
  const num = value => (value === undefined ? null : Number(value))
  const app = text.match(/(?:^|,)\s*app;dur=([\d.]+)/)?.[1]
  const dbPart = text.split(',').map(part => part.trim()).find(part => part.startsWith('db;')) ?? ''
  const dbMs = dbPart.match(/dur=([\d.]+)/)?.[1]
  const trips = dbPart.match(/desc="(\d+) round-trips?"/)?.[1]
  return { appMs: num(app), dbMs: num(dbMs), dbRoundTrips: num(trips) }
}

function isConcreteRoute(route) {
  if (typeof route !== 'string') return true
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  return route.split('/').some(seg => uuid.test(seg) || /^\d+$/.test(seg) || /^[A-Za-z]+-\d/.test(seg))
}

export function parseLogLines(text) {
  const records = []
  let rejectedRoutes = 0
  let invalidLines = 0
  for (const raw of text.split('\n')) {
    let line = raw.trim()
    if (!line) continue
    if (line.startsWith(LOG_PREFIX)) line = line.slice(LOG_PREFIX.length).trim()
    let record
    try {
      record = JSON.parse(line)
    }
    catch {
      invalidLines += 1
      continue
    }
    if (!record || typeof record !== 'object' || typeof record.route !== 'string') {
      invalidLines += 1
      continue
    }
    if (isConcreteRoute(record.route)) {
      rejectedRoutes += 1
      continue
    }
    records.push(record)
  }
  return { records, rejectedRoutes, invalidLines }
}

const numbers = (records, field) => records.map(r => r[field]).filter(v => typeof v === 'number')

export function summarize(records) {
  const groups = new Map()
  for (const record of records) {
    const key = `${record.method ?? 'GET'} ${record.route}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(record)
  }
  return [...groups.entries()].map(([key, group]) => {
    const warm = group.filter(r => !r.coldStart)
    const durations = numbers(warm, 'durationMs')
    const trips = numbers(group, 'dbRoundTrips')
    const bytes = numbers(group, 'responseBytes')
    return {
      key,
      count: group.length,
      p50Ms: percentile(durations, 50),
      p95Ms: percentile(durations, 95),
      p99Ms: percentile(durations, 99),
      errorRate: group.filter(r => r.status >= 500).length / group.length,
      status429: group.filter(r => r.status === 429).length,
      coldStarts: group.length - warm.length,
      dbRoundTripsP95: percentile(trips, 95),
      dbRoundTripsMax: trips.length ? Math.max(...trips) : null,
      responseBytesP95: percentile(bytes, 95),
      responseBytesMax: bytes.length ? Math.max(...bytes) : null,
    }
  })
}

function denyList(env) {
  const extra = (env.MEASURE_DENY_HOSTS ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
  try {
    if (env.NUXT_PUBLIC_SITE_URL) extra.push(new URL(env.NUXT_PUBLIC_SITE_URL).hostname.toLowerCase())
  }
  catch { /* ignore malformed site url */ }
  return [...BUILTIN_DENY_SUFFIXES, ...extra]
}

export function assertRunAllowed({ baseUrl, confirmIsolated, allowHost, routes, env = process.env }) {
  if (!confirmIsolated) {
    throw new Error(`Refusing to run: pass ${CONFIRM_FLAG} to confirm an isolated environment (never production or shared data)`)
  }
  if (!baseUrl) throw new Error('Refusing to run: --base-url is required')
  let url
  try {
    url = new URL(baseUrl)
  }
  catch {
    throw new Error('Refusing to run: --base-url is not a valid URL')
  }
  const host = url.hostname.toLowerCase()
  if (denyList(env).some(d => host === d || host.endsWith(`.${d}`))) {
    throw new Error(`Refusing to run: ${host} is on the production deny list (supabase.co, vercel.app, NUXT_PUBLIC_SITE_URL, MEASURE_DENY_HOSTS)`)
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    if (!allowHost || allowHost !== url.hostname) {
      throw new Error(`Refusing to run: host ${url.hostname} is not local; pass --allow-host ${url.hostname} to confirm`)
    }
  }
  for (const route of routes ?? []) {
    if ((route.method ?? 'GET') !== 'GET') throw new Error('Refusing to run: only GET routes are allowed')
    if (typeof route.path !== 'string' || !/^\/(?!\/)/.test(route.path) || route.path.includes('\\')) {
      throw new Error('Refusing to run: route path must start with a single "/" (no absolute or protocol-relative URLs)')
    }
    if (typeof route.template !== 'string' || /\d/.test(route.template)) {
      throw new Error('Refusing to run: route template must not contain digits')
    }
  }
  return url
}

export async function runSequential({ url, routes, iterations, cookie, fetchImpl = fetch }) {
  const samples = []
  for (const route of routes) {
    for (let index = 0; index < iterations; index += 1) {
      const started = performance.now()
      const target = new URL(route.path, url)
      if (target.origin !== url.origin) throw new Error('Refusing to request: route path leaves the guarded origin')
      const response = await fetchImpl(target, {
        method: 'GET',
        redirect: 'manual',
        headers: cookie ? { cookie } : {},
      })
      const body = await response.arrayBuffer()
      const redirected = response.status >= 300 && response.status < 400
      const timing = parseServerTiming(response.headers.get('server-timing') ?? '')
      samples.push({
        template: route.template,
        ms: performance.now() - started,
        status: redirected ? 599 : response.status,
        redirect: redirected,
        bytes: body.byteLength,
        appMs: timing.appMs,
        dbRoundTrips: timing.dbRoundTrips,
        cold: index === 0,
      })
    }
  }
  return samples
}

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === CONFIRM_FLAG) args.confirmIsolated = true
    else if (arg === '--log') args.log = argv[++i]
    else if (arg === '--base-url') args.baseUrl = argv[++i]
    else if (arg === '--routes') args.routes = argv[++i]
    else if (arg === '--iterations') args.iterations = Number(argv[++i])
    else if (arg === '--allow-host') args.allowHost = argv[++i]
    else args._.push(arg)
  }
  return args
}

export async function main(argv, { fetchImpl = fetch, stdout = process.stdout, stderr = process.stderr, env = process.env } = {}) {
  const args = parseArgs(argv)
  const command = args._[0]
  try {
    if (command === 'summarize') {
      if (!args.log) throw new Error('--log <file> is required')
      const { records, rejectedRoutes, invalidLines } = parseLogLines(readFileSync(args.log, 'utf8'))
      for (const row of summarize(records)) stdout.write(`${JSON.stringify({ ...row, rejectedRoutes, invalidLines })}\n`)
      return 0
    }
    if (command === 'run') {
      // Guard first: a missing flag must fail before the routes file is read or any request is made.
      assertRunAllowed({ baseUrl: args.baseUrl, confirmIsolated: Boolean(args.confirmIsolated), allowHost: args.allowHost, routes: [] })
      if (!args.routes) throw new Error('--routes <file.json> is required')
      const routes = JSON.parse(readFileSync(args.routes, 'utf8'))
      if (!Array.isArray(routes)) throw new Error('routes file must be a JSON array')
      const url = assertRunAllowed({ baseUrl: args.baseUrl, confirmIsolated: true, allowHost: args.allowHost, routes })
      const iterations = Number.isInteger(args.iterations) && args.iterations > 0 ? args.iterations : 30
      const startedAt = new Date().toISOString()
      const samples = await runSequential({ url, routes, iterations, cookie: env.MEASURE_COOKIE, fetchImpl })
      const records = samples.map(s => ({
        method: 'GET',
        route: s.template,
        status: s.status,
        durationMs: s.ms,
        dbRoundTrips: s.dbRoundTrips,
        responseBytes: s.bytes,
        coldStart: s.cold,
      }))
      for (const row of summarize(records)) {
        stdout.write(`${JSON.stringify({ ...row, runtime: { node: process.version, iterations, startedAt } })}\n`)
      }
      return 0
    }
    throw new Error('Usage: summarize --log <file> | run --base-url <url> --routes <file.json> [--iterations 30] [--allow-host <h>] ' + CONFIRM_FLAG)
  }
  catch (error) {
    stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
