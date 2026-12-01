// Runs before first paint on portal routes so a light-mode tenant never sees the
// dark SSR shell flash. The tenant layout applies its own data-theme after mount.
export const PORTAL_THEME_BOOTSTRAP_SCRIPT = `;(() => {
  if (!/^\\/portal(?:\\/|$)/.test(window.location.pathname)) return

  let preference = 'system'
  try {
    const stored = window.localStorage.getItem('portal-theme-preference')
    if (stored === 'light' || stored === 'dark' || stored === 'system') preference = stored
  } catch {}

  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
  const resolved = preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference
  document.documentElement.setAttribute('data-portal-theme', resolved)
})()`
