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
    ['--portal-bg', '#0b1624'],
    ['--portal-surface', '#14283d'],
    ['--portal-chrome', '#102a46'],
    ['--portal-accent', '#2dd4bf'],
    ['--portal-warning', '#fb923c'],
  ])('defines the dark-first MapTrack %s token as %s', (token, value) => {
    expect(scss).toContain(`${token}: ${value}`)
  })

  it('defines a light MapTrack override without changing the portal scope', () => {
    expect(scss).toMatch(/\.portal-shell\[data-theme='light'\],\s*html\[data-portal-theme='light'\] \.portal-shell:not\(\[data-theme\]\)\s*\{/)
    expect(scss).toContain('--portal-bg: #f8fafc')
    expect(scss).toContain('--portal-surface: #ffffff')
    expect(scss).toContain('--portal-chrome: #1e3a5f')
    expect(scss).toContain('--portal-warning: #f97316')
  })

  it('uses the AA-safe light accent and leaves the dark accent unchanged (D1)', () => {
    expect(lightBlock()).toContain('--portal-accent: #0f766e;')
    expect(lightBlock()).toContain('--portal-accent-hover: #115e59;')
    expect(lightBlock()).toContain('--ui-accent: 15 118 110;')
    expect(darkBlock()).toContain('--portal-accent: #2dd4bf;')
    expect(scss).not.toContain('#0d9488')
  })

  it.each([
    ['light accent text on surface', '#0f766e', '#ffffff', 4.5],
    ['light accent text on canvas', '#0f766e', '#f8fafc', 4.5],
    ['light accent text on accent-soft', '#0f766e', '#e6fffa', 4.5],
    ['light primary label on accent', '#f8fafc', '#0f766e', 4.5],
    ['light muted text on canvas', '#64748b', '#f8fafc', 4.5],
    ['light chrome ink focus ring on chrome', '#ffffff', '#1e3a5f', 3],
    ['dark accent text on surface', '#2dd4bf', '#14283d', 4.5],
    ['dark primary label on accent', '#0b1624', '#2dd4bf', 4.5],
    ['dark muted text on muted surface', '#94a3b8', '#1d354c', 4.5],
    ['dark chrome ink focus ring on chrome', '#f8fafc', '#102a46', 3],
  ])('keeps %s at the WCAG AA threshold', (_name, foreground, background, minimum) => {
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
    for (const key of ['canvas', 'surface', 'surface-muted', 'title', 'body', 'muted', 'accent', 'accent-soft', 'border', 'positive-ink', 'warning-ink', 'danger-ink']) {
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
