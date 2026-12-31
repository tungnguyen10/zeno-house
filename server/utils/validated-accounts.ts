// Accounts the namespace middleware has checked against Supabase Auth. Bounds Auth admin API traffic
// for reads; a revoked account stays readable for at most this long on another warm instance.
// Only accounts that passed every check are stored.
const ACCOUNT_CHECK_TTL_MS = 15_000
const ACCOUNT_CHECK_MAX_ENTRIES = 500
const validatedAccounts = new Map<string, { role: string | null, expiresAt: number }>()

export function isRecentlyValidated(userId: string | undefined, role: string | null): boolean {
  if (!userId) return false
  const entry = validatedAccounts.get(userId)
  if (!entry || entry.role !== role) return false
  if (entry.expiresAt > Date.now()) return true
  validatedAccounts.delete(userId)
  return false
}

export function rememberValidatedAccount(userId: string | undefined, role: string | null): void {
  if (!userId) return
  if (validatedAccounts.size >= ACCOUNT_CHECK_MAX_ENTRIES) {
    const now = Date.now()
    for (const [key, entry] of validatedAccounts) if (entry.expiresAt <= now) validatedAccounts.delete(key)
    if (validatedAccounts.size >= ACCOUNT_CHECK_MAX_ENTRIES) validatedAccounts.clear()
  }
  validatedAccounts.set(userId, { role, expiresAt: Date.now() + ACCOUNT_CHECK_TTL_MS })
}

/** Call when an account is removed or found invalid, so its open sessions lose access on this instance at once. */
export function forgetValidatedAccount(userId: string | undefined): void {
  if (userId) validatedAccounts.delete(userId)
}
