import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PORTAL_THEME_COLORS, portalThemeColorMeta } from '~/utils/theme/portal-theme-color'

const scss = readFileSync(resolve('app/assets/scss/main.scss'), 'utf8')

describe('portal theme-color (D8)', () => {
  it('matches the portal surface token of each theme', () => {
    expect(scss).toMatch(new RegExp(`\\.portal-shell \\{[^}]*--portal-surface: ${PORTAL_THEME_COLORS.dark};`))
    expect(scss).toMatch(new RegExp(`\\.portal-shell\\[data-theme='light'\\][^{]*\\{[^}]*--portal-surface: ${PORTAL_THEME_COLORS.light};`))
  })

  it('follows the operating-system scheme until the tenant theme is known', () => {
    expect(portalThemeColorMeta(null)).toEqual([
      { key: 'theme-color', name: 'theme-color', media: '(prefers-color-scheme: light)', content: PORTAL_THEME_COLORS.light },
      { key: 'theme-color-dark', name: 'theme-color', media: '(prefers-color-scheme: dark)', content: PORTAL_THEME_COLORS.dark },
    ])
  })

  it('uses one colour for an explicit or resolved theme', () => {
    expect(portalThemeColorMeta('light')).toEqual([{ key: 'theme-color', name: 'theme-color', content: PORTAL_THEME_COLORS.light }])
    expect(portalThemeColorMeta('dark')).toEqual([{ key: 'theme-color', name: 'theme-color', content: PORTAL_THEME_COLORS.dark }])
  })

  it('lets the portal replace the app-wide theme-color and sets the native colour scheme', () => {
    const config = readFileSync(resolve('nuxt.config.ts'), 'utf8')
    expect(config).toMatch(/\{ key: "theme-color", name: "theme-color", content: "#ffffff" \}/)
    expect(scss).toMatch(/\.portal-shell \{[^}]*color-scheme: dark;/)
    expect(scss).toMatch(/\.portal-shell\[data-theme='light'\][^{]*\{[^}]*color-scheme: light;/)
  })
})
