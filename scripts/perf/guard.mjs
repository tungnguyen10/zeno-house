// Shared guard for perf tooling. Plain Node, no dependencies.
// Error messages name variables only; they never print ref values, cookies or full URLs.
export const CONFIRM_FLAG = '--i-confirm-isolated-environment'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])
const BUILTIN_DENY_SUFFIXES = ['supabase.co', 'vercel.app']
const REF_PATTERN = /^[a-z0-9]{20}$/
const SUPABASE_URL_KEYS = ['SUPABASE_URL', 'NUXT_PUBLIC_SUPABASE_URL']

// DNS treats `host.` and `host` as the same name, so strip trailing dots (and case) before any comparison.
export function normalizeHost(host) {
  return String(host ?? '').trim().toLowerCase().replace(/\.+$/, '')
}

export function denyList(env) {
  const extra = (env.MEASURE_DENY_HOSTS ?? '').split(',').map(normalizeHost).filter(Boolean)
  try {
    if (env.NUXT_PUBLIC_SITE_URL) extra.push(normalizeHost(new URL(env.NUXT_PUBLIC_SITE_URL).hostname))
  }
  catch { /* ignore malformed site url */ }
  return [...BUILTIN_DENY_SUFFIXES, ...extra]
}

export function assertTargetAllowed({ baseUrl, confirmIsolated, allowHost, env = process.env }) {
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
  const host = normalizeHost(url.hostname)
  if (denyList(env).some(d => host === d || host.endsWith(`.${d}`))) {
    throw new Error(`Refusing to run: ${host} is on the production deny list (supabase.co, vercel.app, NUXT_PUBLIC_SITE_URL, MEASURE_DENY_HOSTS)`)
  }
  if (!LOCAL_HOSTS.has(host)) {
    if (!allowHost || normalizeHost(allowHost) !== host) {
      throw new Error(`Refusing to run: host ${host} is not local; pass --allow-host ${host} to confirm`)
    }
  }
  return url
}

export function assertIsolatedDb({ baseUrl, env = process.env }) {
  let host = ''
  try {
    host = normalizeHost(new URL(baseUrl).hostname)
  }
  catch { /* handled below */ }
  const allow = normalizeHost(env.PERF_LOAD_ALLOW)
  if (!host || !allow || allow !== host) {
    throw new Error('Refusing to run: PERF_LOAD_ALLOW must be set to exactly the hostname of --base-url')
  }
  const loadRef = (env.PERF_LOAD_DB_REF ?? '').trim().toLowerCase()
  const prodRef = (env.PERF_PRODUCTION_DB_REF ?? '').trim().toLowerCase()
  if (!REF_PATTERN.test(loadRef)) throw new Error('Refusing to run: PERF_LOAD_DB_REF must be a 20-character project ref')
  if (!REF_PATTERN.test(prodRef)) throw new Error('Refusing to run: PERF_PRODUCTION_DB_REF must be a 20-character project ref')
  if (loadRef === prodRef) throw new Error('Refusing to run: PERF_LOAD_DB_REF must differ from PERF_PRODUCTION_DB_REF')
  const nonprod = (env.NUXT_NONPROD_DB_REF ?? '').trim().toLowerCase()
  if (nonprod !== loadRef) throw new Error('Refusing to run: NUXT_NONPROD_DB_REF must equal PERF_LOAD_DB_REF')
  // Extra tripwire: a Supabase URL in the runner env must name the load project. This still only sees the runner's
  // env, not the DB the target app actually uses.
  for (const key of SUPABASE_URL_KEYS) {
    const raw = (env[key] ?? '').trim()
    if (!raw) continue
    let ref = ''
    try {
      const h = normalizeHost(new URL(raw).hostname)
      if (h.endsWith('.supabase.co') && h.split('.').length === 3) ref = h.split('.')[0]
    }
    catch { /* handled below */ }
    if (ref !== loadRef || ref === prodRef) throw new Error(`Refusing to run: ${key} must point at PERF_LOAD_DB_REF (a <ref>.supabase.co project URL)`)
  }
}
