const SUPABASE_URL_PATTERN = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/i

interface RuntimeIdentityConfig {
  deploymentEnv?: unknown
  nonprodDbRef?: unknown
  public?: { supabase?: { url?: unknown } }
}

let warnedProductionOutsideVercel = false

/** Returns the lowercase project ref of a hosted Supabase URL, or null for any other value. */
export function supabaseProjectRef(url: unknown): string | null {
  if (typeof url !== 'string') return null
  const match = SUPABASE_URL_PATTERN.exec(url.trim())
  return match ? match[1]!.toLowerCase() : null
}

/** True when the configured Supabase project is the one the operator named in NUXT_NONPROD_DB_REF. */
export function isNonprodDbAcknowledged(config: RuntimeIdentityConfig): boolean {
  const ref = supabaseProjectRef(config?.public?.supabase?.url)
  return ref !== null && ref === String(config?.nonprodDbRef ?? '').trim().toLowerCase()
}

/** Warns once per process when the production flag is set on a host that is not Vercel. */
export function warnIfProductionOutsideVercel(
  config: RuntimeIdentityConfig,
  env: Record<string, string | undefined> = process.env,
): void {
  if (config?.deploymentEnv !== 'production' || env.VERCEL === '1' || warnedProductionOutsideVercel) return
  warnedProductionOutsideVercel = true
  console.warn('[runtime-identity] production outside Vercel')
}

/** Test seam: lets a test observe the once-per-process warning again. */
export function resetRuntimeIdentityWarningsForTest(): void {
  warnedProductionOutsideVercel = false
}
