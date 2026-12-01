/** Installed-app status bar / task switcher colour: the portal header surface of each theme. */
export const PORTAL_THEME_COLORS = {
  light: '#ffffff',
  dark: '#16201d',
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
