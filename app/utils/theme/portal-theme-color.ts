/** Installed-app status bar / task switcher colour: the portal chrome of each theme. */
export const PORTAL_THEME_COLORS = {
  light: '#1e3a5f',
  dark: '#102a46',
} as const

// A type alias (not an interface) so unhead's meta input accepts it structurally.
export type PortalThemeColorMeta = {
  key: string
  name: 'theme-color'
  content: string
  media?: string
}

/** `null` = theme not resolved yet (SSR / before mount): follow the OS scheme. */
export function portalThemeColorMeta(theme: keyof typeof PORTAL_THEME_COLORS | null): PortalThemeColorMeta[] {
  if (theme) return [{ key: 'theme-color', name: 'theme-color', content: PORTAL_THEME_COLORS[theme] }]
  return [
    { key: 'theme-color', name: 'theme-color', media: '(prefers-color-scheme: light)', content: PORTAL_THEME_COLORS.light },
    { key: 'theme-color-dark', name: 'theme-color', media: '(prefers-color-scheme: dark)', content: PORTAL_THEME_COLORS.dark },
  ]
}
