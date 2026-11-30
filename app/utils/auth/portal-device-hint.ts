// A non-personal flag so the shared sign-in screen can tell it is serving a tenant's
// device (for example after signing out of the installed portal) and hide staff-only
// self-registration. It never stores identity or account data.
export const PORTAL_DEVICE_HINT_KEY = 'zeno-portal-device'

export function rememberPortalDevice(): void {
  try {
    window.localStorage.setItem(PORTAL_DEVICE_HINT_KEY, '1')
  } catch {
    // Storage can be unavailable; the sign-in screen then shows its default links.
  }
}

export function isPortalDevice(): boolean {
  try {
    return window.localStorage.getItem(PORTAL_DEVICE_HINT_KEY) === '1'
  } catch {
    return false
  }
}
