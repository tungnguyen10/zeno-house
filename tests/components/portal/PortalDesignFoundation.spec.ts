import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import tailwindConfig from '../../../tailwind.config'

const scss = readFileSync(resolve('app/assets/scss/main.scss'), 'utf8')

function contrastRatio(foreground: string, background: string): number {
  function luminance(hex: string): number {
    const channels = hex
      .replace('#', '')
      .match(/.{2}/g)!
      .map(channel => Number.parseInt(channel, 16) / 255)
      .map(channel => channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  }

  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

function tintOnSurface(hex: string, surface: string, opacity = 0.1): string {
  const base = surface.replace('#', '').match(/.{2}/g)!.map(channel => Number.parseInt(channel, 16))
  const channels = hex.replace('#', '').match(/.{2}/g)!
    .map(channel => Number.parseInt(channel, 16))
    .map((channel, index) => Math.round(channel * opacity + base[index]! * (1 - opacity)))
  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`
}

function block(opening: RegExp): string {
  const start = scss.search(opening)
  expect(start).toBeGreaterThanOrEqual(0)
  const open = scss.indexOf('{', start)
  return scss.slice(open + 1, scss.indexOf('}', open))
}

const darkBlock = () => block(/^\.portal-shell \{/m)
const lightBlock = () => block(/^\.portal-shell\[data-theme='light'\],/m)

function hexTokens(css: string): Array<[string, string]> {
  return [...css.matchAll(/(--portal-[\w-]+):\s*(#[0-9a-f]{6});/g)].map(match => [match[1]!, match[2]!])
}

function channelsOf(hex: string): string {
  return hex.replace('#', '').match(/.{2}/g)!.map(channel => Number.parseInt(channel, 16)).join(' ')
}

function portalTemplates(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => (
    entry.isDirectory() ? portalTemplates(join(dir, entry.name)) : /\.(vue|ts)$/.test(entry.name) ? [join(dir, entry.name)] : []
  ))
}

describe('tenant portal design foundation', () => {
  it.each([
    ['--portal-bg', '#0e1513'],
    ['--portal-surface', '#16201d'],
    ['--portal-surface-muted', '#1c2925'],
    ['--portal-accent', '#2dd4bf'],
    ['--portal-accent-soft', '#14332e'],
    ['--portal-title', '#e8f0ec'],
    ['--portal-muted', '#9db0a8'],
    ['--portal-border', '#2a3834'],
    ['--portal-border-control', '#63786f'],
    ['--portal-warning-ink', '#fcd34d'],
  ])('defines the V2 dark %s token as %s', (token, value) => {
    expect(darkBlock()).toContain(`${token}: ${value};`)
  })

  it.each([
    ['--portal-bg', '#f6f8f7'],
    ['--portal-surface', '#ffffff'],
    ['--portal-surface-muted', '#f6f8f7'],
    ['--portal-accent', '#0f766e'],
    ['--portal-accent-soft', '#e8f3ef'],
    ['--portal-title', '#172523'],
    ['--portal-muted', '#64746e'],
    ['--portal-border', '#e0e7e3'],
    ['--portal-border-control', '#7b8c85'],
    ['--portal-warning-ink', '#b45309'],
  ])('defines the V2 light %s token as %s', (token, value) => {
    expect(lightBlock()).toContain(`${token}: ${value};`)
  })

  it('keeps the light override scoped to the portal shell', () => {
    expect(scss).toMatch(/\.portal-shell\[data-theme='light'\],\s*html\[data-portal-theme='light'\] \.portal-shell:not\(\[data-theme\]\)\s*\{/)
  })

  it.each([
    ['light text on canvas', '#172523', '#f6f8f7', 4.5],
    ['light text on surface', '#172523', '#ffffff', 4.5],
    ['light muted on canvas', '#64746e', '#f6f8f7', 4.5],
    ['light muted on surface', '#64746e', '#ffffff', 4.5],
    ['light accent on surface', '#0f766e', '#ffffff', 4.5],
    ['light accent on accent-soft', '#0f766e', '#e8f3ef', 4.5],
    ['light on-accent label', '#ffffff', '#0f766e', 4.5],
    ['light positive ink on surface', '#047857', '#ffffff', 4.5],
    ['light warning ink on surface', '#b45309', '#ffffff', 4.5],
    ['light danger ink on surface', '#b91c1c', '#ffffff', 4.5],
    ['light control border on surface', '#7b8c85', '#ffffff', 3],
    ['light control border on canvas', '#7b8c85', '#f6f8f7', 3],
    ['dark text on canvas', '#e8f0ec', '#0e1513', 4.5],
    ['dark text on surface', '#e8f0ec', '#16201d', 4.5],
    ['dark muted on surface', '#9db0a8', '#16201d', 4.5],
    ['dark muted on muted surface', '#9db0a8', '#1c2925', 4.5],
    ['dark accent on surface', '#2dd4bf', '#16201d', 4.5],
    ['dark accent on accent-soft', '#5eead4', '#14332e', 4.5],
    ['dark on-accent label', '#062b28', '#2dd4bf', 4.5],
    ['dark positive ink on surface', '#6ee7b7', '#16201d', 4.5],
    ['dark warning ink on surface', '#fcd34d', '#16201d', 4.5],
    ['dark danger ink on surface', '#fca5a5', '#16201d', 4.5],
    ['dark control border on surface', '#63786f', '#16201d', 3],
    ['dark control border on muted surface', '#63786f', '#1c2925', 3],
  ])('keeps %s at its WCAG threshold', (_name, foreground, background, minimum) => {
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(minimum)
  })

  it('exposes every portal colour token as an RGB channel with the same value in both themes (D2)', () => {
    for (const css of [darkBlock(), lightBlock()]) {
      const tokens = hexTokens(css)
      expect(tokens.length).toBeGreaterThan(15)
      for (const [name, hex] of tokens) {
        expect(css, name).toContain(`${name}-rgb: ${channelsOf(hex)};`)
      }
    }
  })

  it('maps Tailwind portal colours to the theme channels instead of static hex (D2)', () => {
    const portal = tailwindConfig.theme.extend.colors.portal as Record<string, string>
    for (const key of ['canvas', 'surface', 'surface-muted', 'title', 'body', 'muted', 'accent', 'accent-soft', 'border', 'border-control', 'positive-ink', 'warning-ink', 'danger-ink']) {
      expect(portal[key], key).toMatch(/^rgb\(var\(--portal-[\w-]+-rgb\) \/ <alpha-value>\)$/)
    }
    expect(portal.canvas).toBe('rgb(var(--portal-bg-rgb) / <alpha-value>)')
  })

  it('retires the light-alias bridge and keeps portal templates on portal colour names (D2)', () => {
    expect(scss).not.toMatch(/\.portal-shell \.(bg-white|bg-smoke|bg-theme|text-title|text-body|text-theme|border-border-light|divide-border-light|border-l-portal)/)
    const alias = /(^|[\s"'`:!])(bg-white|bg-smoke(-card|-blue)?|bg-border|bg-theme|text-title|text-body|text-theme|border-border-light|divide-border-light|border-theme|ring-theme|border-l-portal-\w+)(?=[\s"'`/]|$)/m
    const files = [
      ...portalTemplates(resolve('app/components/portal')),
      ...portalTemplates(resolve('app/pages/portal')),
      resolve('app/layouts/tenant.vue'),
      resolve('app/utils/constants/portal-status.ts'),
    ]
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(alias)
    }
  })

  it('retires the navy chrome tokens from scss, tailwind and portal templates', () => {
    expect(scss).not.toMatch(/--portal-chrome/)
    expect(scss).not.toContain('portal-swatch--chrome')
    const portal = tailwindConfig.theme.extend.colors.portal as Record<string, string>
    expect(Object.keys(portal).filter(key => key.startsWith('chrome'))).toEqual([])
    const files = [
      ...portalTemplates(resolve('app/components/portal')),
      ...portalTemplates(resolve('app/pages/portal')),
      resolve('app/layouts/tenant.vue'),
    ]
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/portal-chrome/)
    }
  })

  it('defines two named portal elevation roles for both appearances', () => {
    expect([...new Set(scss.match(/--portal-elevation-[\w-]+(?=:\s)/g))]).toEqual([
      '--portal-elevation-resting',
      '--portal-elevation-raised',
    ])
  })

  it('defines the title role between display and heading (D11)', () => {
    expect(scss).toMatch(/\.portal-shell \.portal-type-title\s*\{\s*font-size:\s*1\.25rem;\s*font-weight:\s*600;\s*line-height:\s*1\.75rem;/)
  })

  it.each(['display', 'title', 'heading', 'label', 'body', 'caption'])(
    'defines the %s type role',
    role => expect(scss).toContain(`.portal-type-${role}`),
  )

  it('defines tabular money and distinct currency-unit treatments', () => {
    expect(scss).toMatch(/\.portal-money\s*\{[^}]*font-variant-numeric:\s*tabular-nums/s)
    expect(scss).toMatch(/\.portal-money-unit\s*\{[^}]*color:\s*var\(--portal-body\)/s)
  })

  it('keeps dashboard Tailwind status aliases unchanged', () => {
    const colors = tailwindConfig.theme.extend.colors
    expect(colors.warning).toBe('#FFB539')
    expect(colors.cyan).toBe('#00E5FF')
  })

  it('keeps portal body text at WCAG AA contrast in both modes', () => {
    expect(contrastRatio('#CBD5E1', '#14283D')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#475569', '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['dark positive ink', '#6EE7B7', '#14283D'],
    ['dark warning ink', '#FDBA74', '#14283D'],
    ['dark danger ink', '#FCA5A5', '#14283D'],
  ])('keeps %s at WCAG AA contrast on its tinted badge surface', (_name, ink, surface) => {
    expect(contrastRatio(ink, tintOnSurface(ink, surface))).toBeGreaterThanOrEqual(4.5)
  })
})
