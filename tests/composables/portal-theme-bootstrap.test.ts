import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PORTAL_THEME_BOOTSTRAP_SCRIPT } from '~/utils/theme/portal-theme-bootstrap'

function mockSystemDark(matches: boolean) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches })))
  window.matchMedia = globalThis.matchMedia
}

describe('portal theme pre-paint bootstrap', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-portal-theme')
    window.history.replaceState({}, '', '/')
  })

  it('applies a stored light preference before hydration on portal routes', () => {
    window.history.replaceState({}, '', '/portal/invoices')
    window.localStorage.setItem('portal-theme-preference', 'light')
    mockSystemDark(true)

    Function(PORTAL_THEME_BOOTSTRAP_SCRIPT)()

    expect(document.documentElement.dataset.portalTheme).toBe('light')
  })

  it('follows the operating system when no preference is stored', () => {
    window.history.replaceState({}, '', '/portal')
    mockSystemDark(false)

    Function(PORTAL_THEME_BOOTSTRAP_SCRIPT)()

    expect(document.documentElement.dataset.portalTheme).toBe('light')
  })

  it('leaves non-portal routes untouched', () => {
    window.history.replaceState({}, '', '/dashboard')
    Function(PORTAL_THEME_BOOTSTRAP_SCRIPT)()
    expect(document.documentElement.hasAttribute('data-portal-theme')).toBe(false)
  })

  it('lets the pre-paint choice style the shell until the app applies its own theme', () => {
    const styles = readFileSync(resolve('app/assets/scss/main.scss'), 'utf8')
    expect(styles).toContain("html[data-portal-theme='light'] .portal-shell:not([data-theme])")
    const config = readFileSync(resolve('nuxt.config.ts'), 'utf8')
    expect(config).toContain('PORTAL_THEME_BOOTSTRAP_SCRIPT')
  })
})
