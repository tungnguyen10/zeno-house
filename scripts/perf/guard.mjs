// Shared guard for perf tooling. Plain Node, no dependencies.
// Error messages name variables only; they never print ref values, cookies or full URLs.
export const CONFIRM_FLAG = '--i-confirm-isolated-environment'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])
const BUILTIN_DENY_SUFFIXES = ['supabase.co', 'vercel.app']
const REF_PATTERN = /^[a-z0-9]{20}$/

export function denyList(env) {
  const extra = (env.MEASURE_DENY_HOSTS ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
  try {
    if (env.NUXT_PUBLIC_SITE_URL) extra.push(new URL(env.NUXT_PUBLIC_SITE_URL).hostname.toLowerCase())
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
  const host = url.hostname.toLowerCase()
  if (denyList(env).some(d => host === d || host.endsWith(`.${d}`))) {
    throw new Error(`Refusing to run: ${host} is on the production deny list (supabase.co, vercel.app, NUXT_PUBLIC_SITE_URL, MEASURE_DENY_HOSTS)`)
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    if (!allowHost || allowHost !== url.hostname) {
      throw new Error(`Refusing to run: host ${url.hostname} is not local; pass --allow-host ${url.hostname} to confirm`)
    }
  }
  return url
}

export function assertIsolatedDb({ baseUrl, env = process.env }) {
  let host = ''
  try {
    host = new URL(baseUrl).hostname.toLowerCase()
  }
  catch { /* handled below */ }
  const allow = (env.PERF_LOAD_ALLOW ?? '').trim().toLowerCase()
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
}
