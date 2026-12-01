export function getRedirectByRole(role: string | null | undefined): string {
  if (role === 'tenant') return '/portal'
  if (role === 'admin' || role === 'owner' || role === 'manager') return '/dashboard'
  if (role === null || role === undefined || role === '') return '/auth/pending'
  return '/login'
}

/** sessionStorage key carrying a sanitized portal target across the Google OAuth round trip. */
export const POST_LOGIN_REDIRECT_STORAGE_KEY = 'zeno:post-login-redirect'

const SAFE_REDIRECT_ORIGIN = 'https://zeno.invalid'

/**
 * Strict internal-path check for a post-login target: only `/portal/...` paths on
 * this origin. Rejects schemes, protocol-relative and backslash forms, encoded
 * slashes/backslashes and traversal out of `/portal/`. Returns the normalized path
 * (with query) or null.
 */
export function safePortalRedirect(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 512) return null
  if (!value.startsWith('/portal/') || value.includes('//') || value.includes('\\')) return null
  if (Array.from(value).some(char => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  }
  catch {
    return null
  }
  if (decoded.includes('//') || decoded.includes('\\')) return null
  let url: URL
  try {
    url = new URL(value, SAFE_REDIRECT_ORIGIN)
  }
  catch {
    return null
  }
  if (url.origin !== SAFE_REDIRECT_ORIGIN || !url.pathname.startsWith('/portal/')) return null
  return `${url.pathname}${url.search}`
}

/** A kept target applies only to tenants; every other role uses its namespace default. */
export function resolvePostLoginRedirect(role: string | null | undefined, redirect?: unknown): string {
  const target = role === 'tenant' ? safePortalRedirect(redirect) : null
  return target ?? getRedirectByRole(role)
}
