export type PortalThemePreference = 'system' | 'light' | 'dark'
export type PortalResolvedTheme = Exclude<PortalThemePreference, 'system'>

const STORAGE_KEY = 'portal-theme-preference'
const preference = ref<PortalThemePreference>('system')
const systemPrefersDark = ref(true)
let initialized = false
let mediaQuery: MediaQueryList | null = null

function isPreference(value: string | null): value is PortalThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
}

// Explicit choices made before the account setting existed are kept; anything else
// (missing or unreadable) means "Theo hệ thống", and unreadable values are removed.
function readStoredPreference(): PortalThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (isPreference(stored)) return stored
    if (stored !== null) window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode); fall back to the system default.
  }
  return 'system'
}

export function usePortalTheme() {
  const resolvedTheme = computed<PortalResolvedTheme>(() => (
    preference.value === 'system'
      ? (systemPrefersDark.value ? 'dark' : 'light')
      : preference.value
  ))

  function initialize() {
    if (initialized || typeof window === 'undefined') return

    initialized = true
    preference.value = readStoredPreference()

    mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null
    systemPrefersDark.value = mediaQuery?.matches ?? true
    // Always track the OS so returning to "Theo hệ thống" uses its current scheme.
    mediaQuery?.addEventListener('change', (event) => { systemPrefersDark.value = event.matches })
  }

  function setPreference(next: PortalThemePreference) {
    preference.value = next
    if (typeof window === 'undefined') return

    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Theme choice remains active for the current session when storage is unavailable.
    }
  }

  return { preference, resolvedTheme, initialize, setPreference }
}
