---
type: Implementation Plan
title: "Tenant portal redesign V2 implementation plan"
status: draft
tags: [tenant, portal, ui, pwa, implementation]
---

# Tenant Portal Redesign V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This file is the single execution checklist for the change.

**Goal:** Redesign `/portal/**` into a mobile-first residence app: V2 tokens in light and dark, surface-based chrome, relabelled navigation, action-first Home, grouped Invoices and Support, and no QR in the portal.

**Architecture:** Evolve in place, token first. Slice 1 swaps token values and chrome; slice 2 adds two read-only API filters and rebuilds Home and Invoices; slices 3 to 5 reshape Residence, Support, and Account and Notifications on existing `Portal*` components and `usePortal*` composables. Every slice leaves tests, typecheck and lint green.

**Tech Stack:** Nuxt 4, Vue 3, TypeScript strict, Tailwind with `portal.*` channel tokens, Zod, Vitest (`@vue/test-utils`, `happy-dom`), Supabase (read-only API filters only).

**Spec:** [design.md](./design.md), [proposal.md](./proposal.md). Accepted behavior today: [tenant-portal-ui](../../capabilities/tenant-portal-ui.md), [tenant-portal-api](../../capabilities/tenant-portal-api.md), [tenant-support-requests](../../capabilities/tenant-support-requests.md), [pwa-installability](../../capabilities/pwa-installability.md).

## Global Constraints

- Scope is `/portal/**` and tenant APIs only. Admin dashboard, invoice print, invoice email and the building invoice profile (including QR upload) are unchanged.
- No new UI framework, web font, reusable primitive family, database schema change, billing or authorization change, or roommate access expansion.
- No payment gateway, VietQR generation, online-payment CTA, QR image or "Lưu mã QR" in the portal; no tenant action marks an invoice paid.
- Browser business data goes through `server/api/**`; flow is page -> composable -> API -> service -> repository; Zod validators in `app/utils/validators/**`; DB rows through `app/utils/mappers/**`.
- Tokens stay in `.portal-shell` with the `--portal-*` names and `-rgb` channels; Inter only; spacing 4, 8, 12, 16, 24, 32 px; card radius 14 to 16 px; control radius 10 to 12 px; touch targets at least 44 px; at most two elevation levels; no gradients.
- Contrast thresholds enforced by tests: text and ink at least 4.5:1, control borders and focus rings at least 3:1.
- Vietnamese copy always carries diacritics; if unsure, use English. No inline `<svg>` for app icons (`nuxt-svgo` components only).
- Signed URLs, private drafts and personal data never enter `localStorage`, route queries or service-worker caches.
- Vitest needs unsandboxed runs in this workspace (EPERM on `package.json`); use the run-in-terminal tool with unsandboxed execution for every `vitest` command.
- The manifest `theme_color`/`background_color` and Apple startup images are product-wide and are not changed.
- Do not apply any migration through `supabase db push` (it would also apply five unrelated pending migrations); see Task 14.

## Review Focus

- Roommate scope: the new invoice `scope` and request `status` filters must return the same tenant or contract scope as today for primary and roommate callers (a roommate must not see more invoices or requests). Pinned in Tasks 4 and 5.
- Outstanding group completeness: an unpaid invoice older than the first history page must still appear under "Cần thanh toán". Pinned in Tasks 4 and 6.
- No private data in caches: the service worker must stay `NetworkOnly` for navigations and `/api/**`. Pinned in Task 12.
- Missing or null data: `managementContact = null`, no contract, zero debt, zero open requests, zero unread, and an invoice without a payment snapshot must render intentional states, not blanks. Pinned in Tasks 6, 7 and 9.
- Theme parity: every hex token has an `-rgb` channel in both themes and every status-ink color keeps at least 4.5:1 on its surface in both themes. Pinned in Task 1.

---

## Task 0: Baseline

**Files:** none changed.

- [x] **Step 1: Confirm branch and clean tree**

Run: `git branch --show-current && git status --short`
Expected: `feat/tenant-portal-production-pwa`; only the `docs/changes/tenant-portal-redesign-v2/` files and `docs/changes/index.md` appear as new or modified.

- [x] **Step 2: Run the portal test baseline (unsandboxed)**

Run: `npx vitest run tests/components/portal tests/pages tests/composables tests/server/tenant-portal tests/pwa`
Expected: PASS. Record any pre-existing failure in [verification](./verification.md) before changing code so it is not blamed on V2.

---

## Task 1: V2 tokens in light and dark, with `border-control`

**Files:**
- Modify: `app/assets/scss/main.scss:188-296` (dark base block) and `:298-367` (light block)
- Modify: `tailwind.config.ts:73-99`
- Modify: `app/utils/theme/portal-theme-color.ts:1-5`
- Modify: `public/offline.html:7-8,22-28`
- Modify: `tests/components/portal/PortalDesignFoundation.spec.ts`
- Modify: `tests/composables/portal-theme-color.test.ts`
- Modify: `tests/pwa/pwa-config.test.ts:201-204`
- Modify: `docs/capabilities/pwa-installability.md` is updated in Task 13, not here.

**Interfaces:**
- Produces: Tailwind color `portal-border-control`; CSS tokens `--portal-border-control` and `--portal-border-control-rgb`; `PORTAL_THEME_COLORS = { light: '#ffffff', dark: '#16201d' }`. The `portal-chrome*` tokens remain, remapped to surface values, until Task 2 removes them.

- [x] **Step 1: Write the failing token test**

In `tests/components/portal/PortalDesignFoundation.spec.ts` replace the first three `it` blocks (dark-first tokens, light override, and the AA-safe accent block) with:

```ts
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
```

Replace the `it.each` contrast table (the one beginning `['light accent text on surface', ...`) with:

```ts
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
```

Add `'border-control'` to the key list in the test named `maps Tailwind portal colours to the theme channels instead of static hex (D2)`:

```ts
    for (const key of ['canvas', 'surface', 'surface-muted', 'title', 'body', 'muted', 'accent', 'accent-soft', 'border', 'border-control', 'positive-ink', 'warning-ink', 'danger-ink']) {
```

In `tests/composables/portal-theme-color.test.ts` change lines 10 and 11 so the theme-color matches the header surface token instead of the chrome token:

```ts
    expect(scss).toMatch(new RegExp(`\\.portal-shell \\{[^}]*--portal-surface: ${PORTAL_THEME_COLORS.dark};`))
    expect(scss).toMatch(new RegExp(`\\.portal-shell\\[data-theme='light'\\][^{]*\\{[^}]*--portal-surface: ${PORTAL_THEME_COLORS.light};`))
```

In `tests/pwa/pwa-config.test.ts` replace lines 201 to 204 so they expect the neutral V2 offline shell:

```ts
    expect(offline).toContain('#0e1513')
    expect(offline).toMatch(/<meta name="theme-color" media="\(prefers-color-scheme: light\)" content="#ffffff"/)
    expect(offline).toMatch(/<meta name="theme-color" media="\(prefers-color-scheme: dark\)" content="#16201d"/)
```

(Leave lines 75 and 77, which assert the manifest `background_color` and `theme_color`, unchanged.)

- [x] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/components/portal/PortalDesignFoundation.spec.ts tests/composables/portal-theme-color.test.ts tests/pwa/pwa-config.test.ts`
Expected: FAIL (old hex values, missing `--portal-border-control`).

- [x] **Step 3: Replace the dark token values**

In `app/assets/scss/main.scss`, inside the first `.portal-shell {` block replace lines from `--portal-bg:` through `--portal-danger-ink-rgb:` with exactly:

```scss
  --portal-bg: #0e1513;
  --portal-bg-rgb: 14 21 19;
  --portal-backdrop: #0a100e;
  --portal-backdrop-rgb: 10 16 14;
  --portal-surface: #16201d;
  --portal-surface-rgb: 22 32 29;
  --portal-surface-muted: #1c2925;
  --portal-surface-muted-rgb: 28 41 37;
  --portal-surface-deep: #0a100e;
  --portal-surface-deep-rgb: 10 16 14;
  /* Chrome aliases keep Task 1 green; Task 2 removes them with their last consumers. */
  --portal-chrome: #16201d;
  --portal-chrome-rgb: 22 32 29;
  --portal-chrome-active: #14332e;
  --portal-chrome-active-rgb: 20 51 46;
  --portal-chrome-ink: #e8f0ec;
  --portal-chrome-ink-rgb: 232 240 236;
  --portal-chrome-muted: #9db0a8;
  --portal-chrome-muted-rgb: 157 176 168;
  --portal-accent: #2dd4bf;
  --portal-accent-rgb: 45 212 191;
  --portal-accent-hover: #5eead4;
  --portal-accent-hover-rgb: 94 234 212;
  --portal-accent-soft: #14332e;
  --portal-accent-soft-rgb: 20 51 46;
  --portal-title: #e8f0ec;
  --portal-title-rgb: 232 240 236;
  --portal-body: #cbd9d2;
  --portal-body-rgb: 203 217 210;
  --portal-muted: #9db0a8;
  --portal-muted-rgb: 157 176 168;
  --portal-border: #2a3834;
  --portal-border-rgb: 42 56 52;
  --portal-border-strong: #3a4b46;
  --portal-border-strong-rgb: 58 75 70;
  --portal-border-control: #63786f;
  --portal-border-control-rgb: 99 120 111;
  --portal-positive: #34d399;
  --portal-positive-rgb: 52 211 153;
  --portal-positive-ink: #6ee7b7;
  --portal-positive-ink-rgb: 110 231 183;
  --portal-warning: #fb923c;
  --portal-warning-rgb: 251 146 60;
  --portal-warning-ink: #fcd34d;
  --portal-warning-ink-rgb: 252 211 77;
  --portal-danger: #f87171;
  --portal-danger-rgb: 248 113 113;
  --portal-danger-ink: #fca5a5;
  --portal-danger-ink-rgb: 252 165 165;

  --ui-canvas: 14 21 19;
  --ui-chrome: 22 32 29;
  --ui-surface: 22 32 29;
  --ui-hover: 28 41 37;
  --ui-deep: 10 16 14;
  --ui-border: 42 56 52;
  --ui-border-strong: 58 75 70;
  --ui-primary: 232 240 236;
  --ui-muted: 157 176 168;
  --ui-accent: 45 212 191;
  --ui-accent-hover: 94 234 212;
  --ui-on-accent: 6 43 40;
  --ui-overlay: 0 0 0;
  --ui-shadow: 0 0 0;
  --ui-skeleton: 232 240 236;
  --ui-knob: 255 255 255;
  --status-neutral: 157 176 168;
  --status-success: 110 231 183;
  --status-warning: 252 211 77;
  --status-danger: 252 165 165;
  --status-on-danger: 255 255 255;
  --status-danger-surface: 58 28 28;
```

(The existing comment block above `--portal-bg` and the `--portal-elevation-*`, motion, `color-scheme`, safe-area lines that follow stay as they are. Delete the old `--ui-*` and `--status-*` lines that the replacement now covers so nothing is declared twice.)

- [x] **Step 4: Replace the light token values**

In the `.portal-shell[data-theme='light'], html[data-portal-theme='light'] .portal-shell:not([data-theme]) {` block replace everything from `--portal-bg:` through `--status-danger-surface:` with exactly:

```scss
  --portal-bg: #f6f8f7;
  --portal-bg-rgb: 246 248 247;
  --portal-backdrop: #e8edea;
  --portal-backdrop-rgb: 232 237 234;
  --portal-surface: #ffffff;
  --portal-surface-rgb: 255 255 255;
  --portal-surface-muted: #f6f8f7;
  --portal-surface-muted-rgb: 246 248 247;
  --portal-surface-deep: #e0e7e3;
  --portal-surface-deep-rgb: 224 231 227;
  --portal-chrome: #ffffff;
  --portal-chrome-rgb: 255 255 255;
  --portal-chrome-active: #e8f3ef;
  --portal-chrome-active-rgb: 232 243 239;
  --portal-chrome-ink: #172523;
  --portal-chrome-ink-rgb: 23 37 35;
  --portal-chrome-muted: #64746e;
  --portal-chrome-muted-rgb: 100 116 110;
  --portal-accent: #0f766e;
  --portal-accent-rgb: 15 118 110;
  --portal-accent-hover: #115e59;
  --portal-accent-hover-rgb: 17 94 89;
  --portal-accent-soft: #e8f3ef;
  --portal-accent-soft-rgb: 232 243 239;
  --portal-title: #172523;
  --portal-title-rgb: 23 37 35;
  --portal-body: #3d4f49;
  --portal-body-rgb: 61 79 73;
  --portal-muted: #64746e;
  --portal-muted-rgb: 100 116 110;
  --portal-border: #e0e7e3;
  --portal-border-rgb: 224 231 227;
  --portal-border-strong: #c9d5cf;
  --portal-border-strong-rgb: 201 213 207;
  --portal-border-control: #7b8c85;
  --portal-border-control-rgb: 123 140 133;
  --portal-positive: #10b981;
  --portal-positive-rgb: 16 185 129;
  --portal-positive-ink: #047857;
  --portal-positive-ink-rgb: 4 120 87;
  --portal-warning: #f97316;
  --portal-warning-rgb: 249 115 22;
  --portal-warning-ink: #b45309;
  --portal-warning-ink-rgb: 180 83 9;
  --portal-danger: #ef4444;
  --portal-danger-rgb: 239 68 68;
  --portal-danger-ink: #b91c1c;
  --portal-danger-ink-rgb: 185 28 28;
  --ui-canvas: 246 248 247;
  --ui-chrome: 255 255 255;
  --ui-surface: 255 255 255;
  --ui-hover: 232 243 239;
  --ui-deep: 224 231 227;
  --ui-border: 224 231 227;
  --ui-border-strong: 201 213 207;
  --ui-primary: 23 37 35;
  --ui-muted: 100 116 110;
  --ui-accent: 15 118 110;
  --ui-accent-hover: 17 94 89;
  --ui-on-accent: 255 255 255;
  --ui-overlay: 23 37 35;
  --ui-shadow: 23 37 35;
  --ui-skeleton: 23 37 35;
  --ui-knob: 255 255 255;
  --status-neutral: 100 116 110;
  --status-success: 4 120 87;
  --status-warning: 180 83 9;
  --status-danger: 185 28 28;
  --status-on-danger: 255 255 255;
  --status-danger-surface: 254 226 226;
```

Keep the two `--portal-elevation-*` lines that follow in that block.

- [x] **Step 5: Expose the new token to Tailwind**

In `tailwind.config.ts`, add `'border-control',` after `'border-strong',` in the `portal` token list.

- [x] **Step 6: Update theme-color and the offline shell**

In `app/utils/theme/portal-theme-color.ts`:

```ts
/** Installed-app status bar / task switcher colour: the portal header surface of each theme. */
export const PORTAL_THEME_COLORS = {
  light: '#ffffff',
  dark: '#16201d',
} as const
```

In `public/offline.html` set the two `theme-color` metas to `#ffffff` (light) and `#16201d` (dark), and replace the dark `--canvas: #0b1624;` with `--canvas: #0e1513;` and `--on-accent: #0b1624;` with `--on-accent: #062b28;`. Then search the file for any other navy hex and remap it to the matching V2 value from the dark table; keep its light values neutral (`#f6f8f7` canvas, `#0f766e` accent).

- [x] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run tests/components/portal/PortalDesignFoundation.spec.ts tests/composables/portal-theme-color.test.ts tests/pwa/pwa-config.test.ts`
Expected: PASS. If a `tintOnSurface` assertion later in `PortalDesignFoundation.spec.ts` fails on a status tint, darken the failing ink token by one step in the matching block and keep the hex and `-rgb` channel in sync; do not weaken the threshold.

- [x] **Step 8: Commit**

```bash
git add app/assets/scss/main.scss tailwind.config.ts app/utils/theme/portal-theme-color.ts public/offline.html tests/components/portal/PortalDesignFoundation.spec.ts tests/composables/portal-theme-color.test.ts tests/pwa/pwa-config.test.ts
git commit -m "feat(portal): V2 light and dark tokens with control border"
```

---

## Task 2: Surface chrome and relabelled navigation

**Files:**
- Modify: `app/utils/constants/portal-nav.ts:16-20`
- Modify: `app/components/portal/PortalHeader.vue`, `PortalTabBar.vue`, `PortalSidebar.vue`, `PortalNotificationBell.vue`
- Modify: `app/pages/portal/ui-showcase.vue:27` (remove the navy swatch)
- Modify: `app/assets/scss/main.scss` (remove chrome tokens and `.portal-swatch--chrome`)
- Modify: `tailwind.config.ts` (remove the four `chrome*` keys)
- Modify: `tests/components/portal/PortalTabBar.spec.ts`, `PortalHeader.spec.ts`, `PortalFocusRing.spec.ts`, `PortalDesignFoundation.spec.ts`, `tests/composables/portal-theme-color.test.ts`, `tests/pages/portal-requests-ui.spec.ts:229`, `tests/pages/portal-room-ui.spec.ts`

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces: nav labels `Trang chủ`, `Hóa đơn`, `Nơi ở`, `Hỗ trợ`, `Tài khoản` in `PORTAL_NAV_ITEMS`; chrome uses `bg-portal-surface`, active state `bg-portal-accent-soft text-portal-accent`, inactive `text-portal-muted`, focus ring `ring-portal-accent`.

- [x] **Step 1: Write the failing tests**

In `tests/components/portal/PortalTabBar.spec.ts` change the label assertions and the class assertions:

```ts
    expect(wrapper.text()).toContain('Nơi ở')
    expect(wrapper.text()).toContain('Hỗ trợ')
    expect(wrapper.text()).not.toContain('Phòng')
    expect(wrapper.text()).not.toContain('Yêu cầu')
```

Replace the active and inactive class expectations (the ones using `text-portal-chrome-ink`, `bg-portal-chrome-active`, `text-portal-chrome-muted`) with:

```ts
    expect(active.classes()).toContain('text-portal-accent')
    expect(active.classes()).toContain('bg-portal-accent-soft')
    expect(wrapper.get('icon-portal-tab-invoices-dark-stub').classes()).toContain('text-portal-accent')
    expect(home.classes()).toContain('text-portal-muted')
    expect(home.classes()).toContain('[@media(hover:hover)]:hover:bg-portal-accent-soft')
    expect(home.classes()).toContain('active:bg-portal-accent-soft')
    expect(wrapper.get('icon-portal-tab-home-dark-stub').classes()).toContain('text-portal-muted')
```

and the container expectation `bg-portal-chrome` becomes `bg-portal-surface`. In `PortalHeader.spec.ts` and `PortalFocusRing.spec.ts` replace every `focus-visible:ring-portal-chrome-ink` expectation with `focus-visible:ring-portal-accent`. In `tests/pages/portal-requests-ui.spec.ts:229` change the expected chrome title to `'Hỗ trợ'`. In `PortalDesignFoundation.spec.ts` add:

```ts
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
```

In `tests/composables/portal-theme-color.test.ts` nothing more changes (Task 1 already points at `--portal-surface`).

- [x] **Step 2: Run to verify failure**

Run: `npx vitest run tests/components/portal tests/pages/portal-requests-ui.spec.ts tests/pages/portal-room-ui.spec.ts`
Expected: FAIL on labels, chrome classes and the retirement test.

- [x] **Step 3: Relabel and restyle**

`app/utils/constants/portal-nav.ts` lines 18 and 19 become:

```ts
  { key: 'room', label: 'Nơi ở', to: '/portal/room', icon: 'IconDoor' },
  { key: 'requests', label: 'Hỗ trợ', to: '/portal/requests', icon: 'IconMessageCircle' },
```

In the four chrome components and `app/layouts/tenant.vue` apply this exact class mapping everywhere a `portal-chrome*` class appears:

| Old | New |
| --- | --- |
| `bg-portal-chrome` | `bg-portal-surface` |
| `bg-portal-chrome-active`, `hover:bg-portal-chrome-active`, `active:bg-portal-chrome-active` | `bg-portal-accent-soft` (same variant prefixes) |
| `text-portal-chrome-ink` (active label, icon, title) | `text-portal-accent` for the active nav item and icon; `text-portal-title` for the header title, logo and identity name |
| `text-portal-chrome-muted` | `text-portal-muted` |
| `focus-visible:ring-portal-chrome-ink` | `focus-visible:ring-portal-accent` |
| `ring-portal-chrome` (bell badge ring) | `ring-portal-surface` |

Header gets a bottom divider (it already has `border-b border-portal-border`); the tab bar keeps `border border-portal-border` but drops the heavy rounded top only if it clashes with the surface (keep `rounded-t-[20px]` unless the visual QA in Task 15 rejects it). Bell badge text `text-portal-canvas` becomes `text-portal-bg`-equivalent: use `text-white` in light via the existing `on-accent` token by writing `text-portal-surface` (surface is white in light and dark surface on the accent badge stays at 4.5:1; confirm in the Task 15 contrast pass).

- [x] **Step 4: Remove the chrome tokens**

Delete every `--portal-chrome*` line from both blocks in `main.scss`, the `.portal-swatch--chrome` rule, and the four `chrome*` keys from `tailwind.config.ts` (`'chrome'`, `'chrome-active'`, `'chrome-ink'`, `'chrome-muted'`). In `app/pages/portal/ui-showcase.vue` remove the `Navy chrome` swatch entry and add `{ name: 'Control border', token: '--portal-border-control', className: 'portal-swatch--control' }` with `.portal-shell .portal-swatch--control { background: var(--portal-border-control); }` beside the other swatches. Update `tests/pages/portal-ui-showcase.spec.ts` if it asserts the removed swatch.

- [x] **Step 5: Verify**

Run: `npx vitest run tests/components/portal tests/pages tests/composables tests/pwa`
Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add -A app tests tailwind.config.ts
git commit -m "feat(portal): surface chrome and Nơi ở / Hỗ trợ navigation"
```

---

## Task 3: Invoice status semantics

**Files:**
- Modify: `app/utils/constants/portal-status.ts` (`issued` and `partial` entries; `portalInvoiceStatementAccent`)
- Test: `tests/components/portal/PortalStatusBadge.spec.ts`, `tests/utils/portal-status.test.ts` (create if absent: check with the file search first)

- [x] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { PORTAL_STATUS_STYLES } from '~/utils/constants/portal-status'

describe('portal invoice status semantics', () => {
  it('never colors an unpaid, not-overdue invoice red or amber', () => {
    expect(PORTAL_STATUS_STYLES.issued.tone).toBe('accent')
    expect(PORTAL_STATUS_STYLES.issued.className).toContain('bg-portal-accent-soft')
    expect(PORTAL_STATUS_STYLES.issued.className).not.toMatch(/danger|warning/)
  })

  it('maps partial to warning, overdue to danger, paid to positive and void to neutral', () => {
    expect(PORTAL_STATUS_STYLES.partial.tone).toBe('warning')
    expect(PORTAL_STATUS_STYLES.overdue.tone).toBe('danger')
    expect(PORTAL_STATUS_STYLES.paid.tone).toBe('positive')
    expect(PORTAL_STATUS_STYLES.void.tone).toBe('neutral')
  })
})
```

- [x] **Step 2: Run to verify failure**

Run: `npx vitest run tests/utils/portal-status.test.ts tests/components/portal/PortalStatusBadge.spec.ts`
Expected: FAIL (`issued` is `warning` today, `partial` is `accent`).

- [x] **Step 3: Implement**

In `PORTAL_STATUS_STYLES`:

```ts
  issued: {
    label: 'Chưa thanh toán',
    tone: 'accent',
    className: 'bg-portal-accent-soft text-portal-accent',
  },
  partial: {
    label: 'Thanh toán một phần',
    tone: 'warning',
    className: 'bg-portal-warning/10 text-portal-warning-ink',
  },
```

Open `portalInvoiceStatementAccent` in the same file and make sure an unpaid, not-overdue invoice maps to the `due` accent (it must not return `overdue`); if `PortalStatusBadge.spec.ts` asserted the old `issued` warning class, update that assertion. Keep request statuses (`new`, `in_progress`, `resolved`) as they are, except `resolved` label stays `Đã xử lý`.

- [x] **Step 4: Verify and commit**

Run: `npx vitest run tests/utils tests/components/portal tests/pages/portal-invoice-state-behavior.spec.ts`
Expected: PASS.

```bash
git add app/utils/constants/portal-status.ts tests
git commit -m "feat(portal): invoice status semantics without red for not-yet-due"
```

---

## Task 4: `scope` filter on the tenant invoice list

**Files:**
- Modify: `app/utils/validators/tenant-portal.ts:73-76`
- Modify: `server/repositories/tenant-portal/invoices.ts:56-68`
- Modify: `server/services/tenant-portal/invoices.ts` (pass-through only; no change needed if the repository reads `query.scope`)
- Test: `tests/server/tenant-portal/core.test.ts`, `tests/server/tenant-portal/repositories.test.ts`, `tests/server/tenant-portal/finance-pipeline.test.ts`

**Interfaces:**
- Produces: `TenantInvoiceListQuery = { page: number; page_size: number; scope?: 'outstanding' | 'history' }`. `outstanding` filters statuses `issued`, `partial`, `overdue`; `history` filters `paid`, `void`; absent means unchanged behavior (`status: []`).

- [x] **Step 1: Write the failing tests**

In `core.test.ts` inside `describe('tenant portal validators')`:

```ts
  it('accepts an optional invoice scope and rejects unknown ones', () => {
    expect(tenantInvoiceListQuerySchema.parse({ scope: 'outstanding' })).toEqual({ page: 1, page_size: 20, scope: 'outstanding' })
    expect(tenantInvoiceListQuerySchema.parse({ scope: 'history', page: '2' })).toMatchObject({ page: 2, scope: 'history' })
    expect(tenantInvoiceListQuerySchema.safeParse({ scope: 'draft' }).success).toBe(false)
  })
```

In `repositories.test.ts` after the existing scope test:

```ts
  it('maps the invoice scope to explicit status filters and keeps the unscoped call unchanged', async () => {
    listCrossPeriod.mockResolvedValue({ items: [], total: 0 })
    const { TenantInvoiceRepository } = await import('../../../server/repositories/tenant-portal/invoices')
    const scope = { contractId: 'contract-1' }

    await TenantInvoiceRepository.list({} as never, scope, { page: 1, page_size: 20, scope: 'outstanding' }, '2026-07-16')
    await TenantInvoiceRepository.list({} as never, scope, { page: 1, page_size: 20, scope: 'history' }, '2026-07-16')
    await TenantInvoiceRepository.list({} as never, scope, { page: 1, page_size: 20 }, '2026-07-16')

    const statuses = listCrossPeriod.mock.calls.map(call => call[1].status)
    expect(statuses).toEqual([['issued', 'partial', 'overdue'], ['paid', 'void'], []])
    for (const call of listCrossPeriod.mock.calls) expect(call[2]).toEqual(scope)
    expect(listCrossPeriod.mock.calls.every(call => !('scope' in call[1]))).toBe(true)
  })
```

- [x] **Step 2: Run to verify failure**

Run: `npx vitest run tests/server/tenant-portal/core.test.ts tests/server/tenant-portal/repositories.test.ts`
Expected: FAIL (`scope` rejected or ignored).

- [x] **Step 3: Implement**

`app/utils/validators/tenant-portal.ts`:

```ts
export const tenantInvoiceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  scope: z.enum(['outstanding', 'history']).optional(),
})
```

`server/repositories/tenant-portal/invoices.ts` `list`:

```ts
const SCOPE_STATUSES = {
  outstanding: ['issued', 'partial', 'overdue'],
  history: ['paid', 'void'],
} as const

  async list(
    event: H3Event,
    scope: TenantInvoiceScope,
    query: TenantInvoiceListQuery,
    today: string,
  ): Promise<{ items: InvoiceListItem[]; total: number }> {
    const { scope: listScope, ...page } = query
    return CrossPeriodInvoiceRepository.listCrossPeriod(event, {
      ...page,
      status: listScope ? [...SCOPE_STATUSES[listScope]] : [],
      today,
    }, scope, { exactCount: true })
  },
```

(Declare `SCOPE_STATUSES` once at module level above `TenantInvoiceRepository`. `listOutstanding` keeps its own explicit status array.) Confirm `InvoiceStatus` accepts `'paid'` and `'void'` in `listCrossPeriod`'s `InvoiceListRepositoryFilter` (`app/utils/constants/billing.ts`); the `status.in.(...)` filter in `invoiceStatusFilter` already handles stored statuses.

- [x] **Step 4: Add the pipeline guard for older debt**

In `tests/server/tenant-portal/finance-pipeline.test.ts`, following the existing helpers in that file, add a case that feeds `TenantInvoiceService.list` an `outstanding` query and asserts the returned `meta.total` equals the number of unpaid invoices even when more than `page_size` paid invoices exist. Model it on the test named `orders outstanding deadlines and keeps missing legacy dates null` (same fixtures and mocked `listCrossPeriod`); the new assertion is `expect(listCrossPeriod).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: ['issued', 'partial', 'overdue'] }), expect.anything(), expect.anything())`.

- [x] **Step 5: Verify and commit**

Run: `npx vitest run tests/server/tenant-portal`
Expected: PASS. Roommate versus primary scope tests in that folder must remain unmodified and green.

```bash
git add app/utils/validators/tenant-portal.ts server/repositories/tenant-portal/invoices.ts tests/server/tenant-portal
git commit -m "feat(tenant-api): outstanding and history scope for the invoice list"
```

---

## Task 5: `status` filter on the tenant request list

**Files:**
- Modify: `app/utils/validators/tenant-support-requests.ts:7-10`
- Modify: `server/repositories/tenant-portal/requests.ts:77-92`
- Test: `tests/server/tenant-portal/requests-repository.test.ts`, `tests/server/tenant-portal/requests-service.test.ts`

**Interfaces:**
- Produces: `TenantSupportRequestListQuery = { page; limit; status?: 'open' | 'resolved' }`. `open` maps to `new` and `in_progress`; `resolved` maps to `resolved`. The query is always constrained by `.eq('tenant_id', tenantId)`.

- [x] **Step 1: Write the failing tests**

In `requests-service.test.ts` (next to the existing `listByTenantId` expectation at line 171):

```ts
  it('passes the open filter to the repository and keeps the tenant scope', async () => {
    mocks.listByTenantId.mockResolvedValue({ rows: [], total: 0 })
    const result = await TenantSupportRequestService.list({} as never, tenantUser, { status: 'open', limit: '1' })
    expect(mocks.listByTenantId).toHaveBeenCalledWith(expect.anything(), 'tenant-1', { page: 1, limit: 1, status: 'open' })
    expect(result.meta).toEqual({ total: 0, page: 1, limit: 1, totalPages: 0 })
  })

  it('rejects an unknown request status filter', async () => {
    await expect(TenantSupportRequestService.list({} as never, tenantUser, { status: 'new' })).rejects.toBeDefined()
  })
```

(Use the same `tenantUser` fixture and import names the neighboring tests already use in that file.) In `requests-repository.test.ts`, following its existing `chain()` helper pattern, add:

```ts
  it('filters open requests to new and in_progress and resolved to resolved', async () => {
    const open = chain({ data: [], error: null, count: 0 })
    dbMock.mockReturnValue(open.client)
    await TenantSupportRequestRepository.listByTenantId({} as never, 'tenant-1', { page: 1, limit: 20, status: 'open' })
    expect(open.calls).toContainEqual({ method: 'in', args: ['status', ['new', 'in_progress']] })
    expect(open.calls).toContainEqual({ method: 'eq', args: ['tenant_id', 'tenant-1'] })

    const resolved = chain({ data: [], error: null, count: 0 })
    dbMock.mockReturnValue(resolved.client)
    await TenantSupportRequestRepository.listByTenantId({} as never, 'tenant-1', { page: 1, limit: 20, status: 'resolved' })
    expect(resolved.calls).toContainEqual({ method: 'in', args: ['status', ['resolved']] })

    const all = chain({ data: [], error: null, count: 0 })
    dbMock.mockReturnValue(all.client)
    await TenantSupportRequestRepository.listByTenantId({} as never, 'tenant-1', { page: 1, limit: 20 })
    expect(all.calls.some(call => call.method === 'in')).toBe(false)
  })
```

(Match the chain/`dbMock` helper names to those already declared in that test file.)

- [x] **Step 2: Run to verify failure**

Run: `npx vitest run tests/server/tenant-portal/requests-service.test.ts tests/server/tenant-portal/requests-repository.test.ts`
Expected: FAIL.

- [x] **Step 3: Implement**

Validator:

```ts
export const tenantSupportRequestListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['open', 'resolved']).optional(),
}).strict()
```

Repository `listByTenantId`:

```ts
const LIST_STATUS_GROUPS = {
  open: ['new', 'in_progress'],
  resolved: ['resolved'],
} as const

    const from = (query.page - 1) * query.limit
    let request = db(event)
      .from('support_requests')
      .select(COLUMNS, { count: 'exact' })
      .eq('tenant_id', tenantId)
    if (query.status) request = request.in('status', [...LIST_STATUS_GROUPS[query.status]])
    const { data, error, count } = await request
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + query.limit - 1)
```

(Declare `LIST_STATUS_GROUPS` at module level.)

- [x] **Step 4: Verify and commit**

Run: `npx vitest run tests/server/tenant-portal`
Expected: PASS.

```bash
git add app/utils/validators/tenant-support-requests.ts server/repositories/tenant-portal/requests.ts tests/server/tenant-portal
git commit -m "feat(tenant-api): open and resolved filter for the support request list"
```

---

## Task 6: Home, grouped Invoices, and QR-free invoice detail

**Files:**
- Create: `app/composables/tenant-portal/usePortalPagedList.ts`
- Create: `app/composables/tenant-portal/usePortalInvoiceGroups.ts`
- Create: `app/composables/tenant-portal/usePortalOpenRequestCount.ts`
- Create: `app/components/portal/PortalHomeShortcuts.vue`, `PortalHomeAttention.vue`
- Modify: `app/pages/portal/index.vue`, `app/pages/portal/invoices/index.vue`, `app/pages/portal/invoices/[id].vue`
- Modify: `app/components/portal/PortalDebtSummary.vue`, `PortalInvoicePaymentInstructions.vue`
- Test: `tests/composables/portal-paged-list.test.ts`, `tests/pages/portal-home-ui.spec.ts`, `tests/pages/portal-invoices.spec.ts`, `tests/pages/portal-invoice-detail-ui.spec.ts`, `tests/components/portal/PortalInvoicePaymentInstructions.spec.ts`, `tests/components/portal/PortalDebtSummary.spec.ts` (create if absent)

**Interfaces:**
- Produces:
  - `usePortalPagedList<T>(options: { key: MaybeRefOrGetter<string>; url: string; query?: Record<string, string | number>; pageSize: number; errorMessage: string })` returning `{ items: ComputedRef<T[]>; total: ComputedRef<number>; status; error; hasMore: ComputedRef<boolean>; loadMore(): Promise<void>; loadingMore: Ref<boolean>; loadMoreError: Ref<string | null>; refresh(): Promise<void> }`. Page one uses `useFetch`; later pages use `apiFetch`. Late responses after `refresh` or an account switch (the `key` changes) are discarded, as in `usePortalInvoices`.
  - `usePortalInvoiceGroups()` returns `{ outstanding, history }`, both `usePortalPagedList<TenantInvoiceListItem>` over `/api/tenant/invoices` with `scope` `outstanding` (page size 100) and `history` (page size 20), plus `loaded: ComputedRef<TenantInvoiceListItem[]>` (outstanding then history, de-duplicated by id) used by the chart.
  - `usePortalOpenRequestCount()` returns `{ count: ComputedRef<number>; status }` from `GET /api/tenant/requests?status=open&limit=1`, reading `meta.total`.

- [x] **Step 1: Test the paged-list composable**

Create `tests/composables/portal-paged-list.test.ts` that stubs `useFetch` and `apiFetch` the way `tests/composables/` neighbors do (see an existing `usePortalInvoices` test for the stubs) and asserts: page one populates `items` and `total`; `loadMore` appends page two and de-duplicates by `id`; `hasMore` is false at the last page; `refresh` resets appended pages; a response that resolves after `refresh` is discarded; a failing `loadMore` sets `loadMoreError` to the supplied message. Run it, see it fail, then write `usePortalPagedList.ts` by extracting the pagination, versioning and de-duplication logic already proven in `usePortalInvoices.ts` (`listVersion`, `sessionKey` guard, `known` set) around a `useFetch(url, { key, query: { ...query, page: 1, page_size: pageSize } })` first page. Re-run until PASS.

- [x] **Step 2: Test the Home page**

In `tests/pages/portal-home-ui.spec.ts` add assertions (using the file's existing mount helpers):

```ts
  it('shows the debt block, attention items and shortcuts in that order', () => { /* mount with debt, 2 open requests, 3 unread */
    const text = wrapper.text()
    expect(text.indexOf('Xem hóa đơn')).toBeLessThan(text.indexOf('Cần chú ý'))
    expect(text.indexOf('Cần chú ý')).toBeLessThan(text.indexOf('Báo sự cố'))
  })
  it('hides the attention block when nothing needs attention', () => { /* 0 open, 0 unread */
    expect(wrapper.text()).not.toContain('Cần chú ý')
  })
  it('offers the contact shortcut only when management published a number', () => {
    expect(withContact.find('a[href^="tel:"]').exists()).toBe(true)
    expect(withContact.find('a[href^="https://zalo.me/"]').exists()).toBe(true)
    expect(noContact.text()).not.toContain('Liên hệ quản lý')
  })
  it('links the report shortcut to the compose route', () => {
    expect(wrapper.get('a[href="/portal/requests?compose=1"]').text()).toContain('Báo sự cố')
  })
  it('sends several outstanding invoices to the outstanding list', () => {
    expect(wrapper.get('[data-debt-cta]').attributes('href') ?? '').toBe('/portal/invoices?view=outstanding')
  })
  it('no longer renders the spending chart on Home', () => {
    expect(wrapper.findComponent({ name: 'PortalSpendingChart' }).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Chi phí gần đây')
  })
```

Fill the elided mount arrangements by copying the fixture and stubbing pattern already used in that spec file; the assertions above are the contract. The `data-debt-cta` hook is added to `PortalDebtSummary` in Step 4 (it currently emits `open-invoice` and `open-history`; Home keeps `navigateTo`, so assert on emitted events instead if the spec does not render links: `expect(summary.emitted('open-history'))`, and route target `'/portal/invoices?view=outstanding'`).

- [x] **Step 3: Test grouped Invoices and QR-free detail**

`tests/pages/portal-invoices.spec.ts`:

```ts
  it('renders Cần thanh toán above Lịch sử and keeps an old unpaid invoice in the first group', () => {
    const text = wrapper.text()
    expect(text.indexOf('Cần thanh toán')).toBeLessThan(text.indexOf('Lịch sử'))
    expect(wrapper.get('[data-invoice-group="outstanding"]').text()).toContain('INV-OLD-UNPAID')
    expect(wrapper.get('[data-invoice-group="history"]').text()).not.toContain('INV-OLD-UNPAID')
  })
  it('labels the chart scope and sits it after the history group', () => {
    expect(wrapper.text()).toMatch(/Theo \d+ hóa đơn đã tải, tối đa 6 tháng/)
  })
```

`tests/components/portal/PortalInvoicePaymentInstructions.spec.ts`: delete the QR tests (the ones asserting the `img[alt="Mã QR chuyển khoản"]`, `[data-save-qr]` and `Lưu mã QR`) and add:

```ts
  it('never renders a QR image, QR save action or QR notice', () => {
    const wrapper = mountInstructions({ profile: { ...profile, qrImageUrl: 'https://signed.example/qr.png' }, mode: 'outstanding' })
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('[data-save-qr]').exists()).toBe(false)
    expect(wrapper.find('[data-qr-unavailable]').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/QR|VietQR/i)
  })
  it('keeps copy actions for amount, account and transfer content', () => {
    const wrapper = mountInstructions({ profile, mode: 'outstanding' })
    for (const label of ['Sao chép số tiền', 'Sao chép số tài khoản', 'Sao chép nội dung chuyển khoản']) {
      expect(wrapper.find(`[aria-label="${label}"]`).exists()).toBe(true)
    }
  })
```

Use the spec file's own mount helper and `profile` fixture names. Add a repository-wide guard in `tests/pages/portal-orthography.spec.ts` style (new file `tests/pages/portal-no-qr.spec.ts`) that reads every `.vue`, `.ts` under `app/components/portal`, `app/pages/portal` and `app/composables/tenant-portal` and asserts none matches `/qrImageUrl|Lưu mã QR|VietQR|data-save-qr/`.

- [x] **Step 4: Run to verify failure, then implement**

Run: `npx vitest run tests/pages/portal-home-ui.spec.ts tests/pages/portal-invoices.spec.ts tests/pages/portal-invoice-detail-ui.spec.ts tests/components/portal tests/pages/portal-no-qr.spec.ts`
Expected: FAIL.

Implement:

1. `PortalInvoicePaymentInstructions.vue`: remove `qrFailed`, `savingQr`, `qrAvailable`, `canShareQrFile`, `qrFileName`, `saveQr`, the `<figure>`, the QR-unavailable `<p>`, and the QR watcher; drop the `sm:grid-cols-[13rem_minmax(0,1fr)]` conditional so the layout is the single text column; reword the heading help text to `Dùng đúng số tiền và nội dung bên dưới để quản lý đối soát nhanh hơn.` (unchanged) and keep copy actions, the missing-snapshot card, and `PortalManagementContact`.
2. `PortalHomeShortcuts.vue` (props: `contact: TenantManagementContact | null`): a two-column grid of 44 px-minimum links; "Báo sự cố" is `<NuxtLink to="/portal/requests?compose=1">`; "Gọi ban quản lý" is `<a :href="`tel:${contact.phone}`">` only if `contact?.phone`; "Nhắn Zalo" is `<a :href="`https://zalo.me/${contact.zalo}`" target="_blank" rel="noopener">` only if `contact?.zalo`. No placeholder when absent.
3. `PortalHomeAttention.vue` (props: `openRequests: number`, `unread: number`): renders a "Cần chú ý" section only when either value is greater than zero, with a link to `/portal/requests` (open count) and `/portal/notifications` (unread).
4. `index.vue`: remove the chart section and the `PortalSpendingChart` and `buildPortalFinancialOverview` imports; render in order identity line, `PortalDebtSummary`, `PortalHomeAttention`, latest history section (unchanged), `PortalHomeShortcuts` (using `contract?.managementContact ?? null`), `PortalPushOptIn`. Wire `usePortalOpenRequestCount()` and `usePortalNotifications().summary` for the counts. In `PortalDebtSummary.vue` make the primary CTA label `Xem hóa đơn`; when `summary.outstandingCount > 1` emit `open-history` (Home maps it to `navigateTo('/portal/invoices?view=outstanding')`), otherwise emit `open-invoice` with `summary.nextInvoice.id`.
5. `invoices/index.vue`: replace `usePortalInvoices` with `usePortalInvoiceGroups`. Render `<section data-invoice-group="outstanding">` titled `Cần thanh toán` (one `PortalCard` of rows, no year grouping, empty state `Không có hóa đơn cần thanh toán.`) then `<section data-invoice-group="history">` titled `Lịch sử` (existing year-grouped rows, `loadMore` button, error and end-of-list copy), then the chart section with caption ``{{ `Theo ${loaded.length} hóa đơn đã tải, tối đa 6 tháng` }}`` using `PortalSpendingChart :invoices="loaded"` and the average and paid-ratio metrics moved from Home (keep `buildPortalFinancialOverview(loaded, 6)` and the `>= 2 months` guard). If `route.query.view === 'outstanding'`, scroll the outstanding section into view on mount. Keep pull-to-refresh calling both lists' `refresh`, skeleton and error states.
6. `invoices/[id].vue`: remove any QR-related props passed to the instructions component and keep the order amount, instructions, charges and meters, payments, report action.

- [x] **Step 5: Verify and commit**

Run: `npx vitest run tests/composables tests/pages tests/components/portal`
Expected: PASS.

```bash
git add app tests
git commit -m "feat(portal): action-first home, grouped invoices and QR-free transfer instructions"
```

---

## Task 7: Nơi ở (Residence)

**Files:**
- Modify: `app/pages/portal/room.vue`, `app/components/portal/PortalContractAmendments.vue` (only if reordering requires it)
- Test: `tests/pages/portal-room-ui.spec.ts`, `tests/pages/portal-management-contact.spec.ts`

- [x] **Step 1: Write the failing tests**

```ts
  it('titles the screen Nơi ở and orders the sections room, role, contract, documents, contact', () => {
    expect(setChrome).toHaveBeenLastCalledWith({ title: 'Nơi ở', back: null })
    const text = wrapper.text()
    const order = ['Thông tin phòng', 'Vai trò', 'Hợp đồng đang hiệu lực', 'Hợp đồng và phụ lục', 'Liên hệ ban quản lý']
    const positions = order.map(label => text.indexOf(label))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })
  it('labels a roommate and hides legal document controls for them', () => {
    expect(roommateWrapper.text()).toContain('Người ở cùng')
    expect(roommateWrapper.text()).toContain(primaryTenantName)
    expect(roommateWrapper.find('[data-contract-documents]').exists()).toBe(false)
  })
  it('omits the contact block when the building published no numbers', () => {
    expect(noContactWrapper.text()).not.toContain('Liên hệ ban quản lý')
  })
```

Use the current spec's mount helper, fixtures (roommate and null-contact contracts) and the real `data-` hook names already in `room.vue` (read the file first and adopt the existing hook for the documents block instead of `data-contract-documents` if it differs).

- [x] **Step 2: Run to verify failure, implement, verify**

Run: `npx vitest run tests/pages/portal-room-ui.spec.ts tests/pages/portal-management-contact.spec.ts` (expect FAIL on title and order).
Implement in `room.vue`: `setChrome({ title: 'Nơi ở', back: null })`; reorder into the five `PortalCard` sections with the headings above; rent, deposit, term and payment day render as one `<dl>` with tabular money; the contact block renders only when `contract.managementContact` has a number (existing `PortalManagementContact`). Re-run: PASS.

- [x] **Step 3: Commit**

```bash
git add app/pages/portal/room.vue tests/pages
git commit -m "feat(portal): Nơi ở screen structure"
```

---

## Task 8: Hỗ trợ (Support) groups

**Files:**
- Modify: `app/composables/tenant-portal/usePortalRequests.ts`
- Modify: `app/pages/portal/requests.vue`
- Create: `app/composables/tenant-portal/usePortalOpenRequestCount.ts` (if not created in Task 6 Step 4)
- Test: `tests/pages/portal-requests-ui.spec.ts`, `tests/composables/portal-requests.test.ts` (extend the existing requests composable test if present; search `tests/composables` first)

**Interfaces:**
- Consumes: `usePortalPagedList` from Task 6 and the `status` filter from Task 5.
- Produces: `usePortalRequests()` additionally returns `open` and `resolved` (each a `usePortalPagedList<TenantSupportRequest>` with `status: 'open'` / `'resolved'`, page size 20). `submit` refreshes both. The previous `requests`, `hasMore`, `loadMore`, `loadingMore`, `loadMoreError` and `status` remain as aliases over the combined view so existing consumers keep working until the page is migrated in Step 3; remove them once nothing reads them.

- [x] **Step 1: Write the failing tests**

```ts
  it('titles the screen Hỗ trợ and shows one primary create action', () => {
    expect(setChrome).toHaveBeenLastCalledWith({ title: 'Hỗ trợ', back: null })
    expect(wrapper.findAll('[data-create-request]')).toHaveLength(1)
    expect(wrapper.get('[data-create-request]').text()).toContain('Tạo yêu cầu')
  })
  it('groups requests into Đang xử lý and Đã giải quyết from separate filtered lists', () => {
    expect(wrapper.get('[data-request-group="open"]').text()).toContain(openRequest.title)
    expect(wrapper.get('[data-request-group="resolved"]').text()).toContain(resolvedRequest.title)
    expect(wrapper.get('[data-request-group="open"]').text()).not.toContain(resolvedRequest.title)
  })
  it('keeps the unsaved draft in memory only', () => {
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
  it('keeps the typed draft after a failed submit', async () => { /* submit rejects; fields still hold the text */ })
```

Adapt mounting and fixtures to the spec file's existing helpers; the existing draft, guard and payment-report intent tests must stay unchanged and passing.

- [x] **Step 2: Run to verify failure, implement the composable**

Run: `npx vitest run tests/pages/portal-requests-ui.spec.ts tests/composables`
Expected: FAIL.
In `usePortalRequests.ts` replace the single `useFetch` list and its `appended`/`loadedPage` bookkeeping with two `usePortalPagedList` instances keyed `${sessionKey.value}:open` and `${sessionKey.value}:resolved`; `refresh()` refreshes both; keep `loadDetail`, `loadInvoiceContext`, `submit`, the abort and session-switch handling exactly as they are (they do not touch the list internals other than calling `refresh()`).

- [x] **Step 3: Implement the page**

In `requests.vue` (list mode only; do not touch the create form, intents, drafts or guards): chrome title `Hỗ trợ`; one primary `PortalButton` with `data-create-request` and label `Tạo yêu cầu`; two sections `data-request-group="open"` titled `Đang xử lý` and `data-request-group="resolved"` titled `Đã giải quyết`, each with its own load-more and empty copy (`Không có yêu cầu đang xử lý.`; resolved shows nothing when empty). Row, detail sheet, attachment renewal and pull-to-refresh logic stay. Rename the status label `resolved` usage to read `Đã giải quyết` in the group heading only (the badge label stays `Đã xử lý`).

- [x] **Step 4: Verify and commit**

Run: `npx vitest run tests/pages tests/composables tests/server/tenant-portal`
Expected: PASS.

```bash
git add app tests
git commit -m "feat(portal): Hỗ trợ screen with open and resolved groups"
```

---

## Task 9: Account and Notifications

**Files:**
- Modify: `app/pages/portal/profile/index.vue` (section order and headings only), `app/pages/portal/notifications/index.vue`
- Test: `tests/pages/portal-profile-ui.spec.ts`, `tests/pages/portal-notifications.spec.ts`

- [x] **Step 1: Write the failing tests**

```ts
  it('lists the account groups in order with sign out last', () => {
    const text = wrapper.text()
    const order = ['Thông tin cá nhân', 'Giấy tờ', 'Đổi mật khẩu', 'Thông báo', 'Giao diện', 'Đăng xuất']
    const positions = order.map(label => text.indexOf(label))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })
  it('keeps identity values out of route queries and storage', () => {
    expect(localStorage.length).toBe(0)
    expect(String(router.currentRoute.value.fullPath)).not.toMatch(/cccd|\d{9,}/i)
  })
```

and in `portal-notifications.spec.ts`:

```ts
  it('shows an unread badge in the header bell and an empty state without unread items', () => { /* summary unread 0 */
    expect(bell.find('[data-unread-badge]').exists()).toBe(false)
  })
  it('opens the related invoice or request through the existing access check', () => { /* deep link targets /portal/invoices/:id and /portal/requests */ })
```

Use the real hooks and fixtures in those files (read them first; the current ones already cover the behavior in most cases, so add only what is missing and keep existing assertions).

- [x] **Step 2: Implement and verify**

Reorder and relabel the account sections in `profile/index.vue` to the order above without changing any data flow, sub-routes, edit form or password page; confirm the appearance block (`PortalThemeSetting`) and push settings sit under `Thông báo` and `Giao diện`. Notifications keep their data flow; only confirm headings and the badge hook. Run: `npx vitest run tests/pages tests/components/portal` and expect PASS.

- [x] **Step 3: Commit**

```bash
git add app tests
git commit -m "feat(portal): account and notification screen structure"
```

---

## Task 10: Roommate and null-data regression pack

**Files:**
- Test: `tests/pages/portal-roommate-regression.spec.ts` (create)

- [x] **Step 1: Write the tests**

Create a spec that mounts Home, Invoices, Residence and Support with a roommate contract (`assignmentRole: 'roommate'`, `primaryTenantName: 'Nguyễn Văn A'`) and asserts: Home identity line still links to `/portal/room`; Residence shows `Người ở cùng` and the primary tenant's name and has no legal-document controls; Invoices requests only `scope=outstanding` and `scope=history` through the shared `apiFetch`/`useFetch` stubs (no other query keys leak, for example no `building_id` or `tenant_id`); Home with `managementContact: null`, no contract (`contract: null`), zero debt, zero open requests and zero unread renders `Đã hoàn tất`, no `Cần chú ý` block, no contact shortcut and no blank headings (`wrapper.findAll('h2').every(h => h.text().trim().length > 0)`).

- [x] **Step 2: Run, fix only real gaps, commit**

Run: `npx vitest run tests/pages/portal-roommate-regression.spec.ts`
Expected: PASS once Tasks 6 to 9 are done; any failure is a real defect to fix in the owning task's file, not a test to weaken.

```bash
git add tests/pages/portal-roommate-regression.spec.ts
git commit -m "test(portal): roommate and empty-data regression pack"
```

---

## Task 11: Responsive layout and desktop two-column detail

**Files:**
- Modify: `app/pages/portal/invoices/[id].vue`, `app/layouts/tenant.vue` (only if the shell needs a width change)
- Test: `tests/pages/portal-invoice-detail-ui.spec.ts`

- [x] **Step 1: Write the failing test**

```ts
  it('lays the detail out in two columns from lg while keeping one source order', () => {
    const grid = wrapper.get('[data-invoice-detail-grid]')
    expect(grid.classes()).toContain('lg:grid-cols-2')
    const children = grid.findAll(':scope > *')
    expect(children[0]!.attributes('data-column')).toBe('payment')
    expect(children[1]!.attributes('data-column')).toBe('details')
  })
```

- [x] **Step 2: Implement, verify, commit**

Wrap the amount and transfer instructions in `<div data-column="payment">` and the charges, meters and payments in `<div data-column="details">` inside `<div data-invoice-detail-grid class="grid gap-4 lg:grid-cols-2 lg:items-start">`; mobile and tablet remain a single column in the same DOM order. Run: `npx vitest run tests/pages/portal-invoice-detail-ui.spec.ts` (PASS).

```bash
git add app/pages/portal/invoices tests/pages/portal-invoice-detail-ui.spec.ts
git commit -m "feat(portal): two-column invoice detail on desktop"
```

---

## Task 12: Service worker must not cache private data

**Files:**
- Test: `tests/pwa/sw-private-data.test.ts` (create)

- [x] **Step 1: Write the test**

Follow `tests/pwa/pwa-config.test.ts` (which already reads `app/service-worker/sw.ts` as text at line 144) and assert on the source:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const sw = readFileSync(resolve('app/service-worker/sw.ts'), 'utf8')
const config = readFileSync(resolve('nuxt.config.ts'), 'utf8')

describe('service worker private-data policy', () => {
  it('serves navigations through NetworkOnly', () => {
    expect(sw).toContain("import { NetworkOnly } from 'workbox-strategies'")
    expect(sw).toContain('new NetworkOnly()')
  })
  it('never uses a caching strategy for pages or API calls', () => {
    expect(sw).not.toMatch(/CacheFirst|StaleWhileRevalidate|NetworkFirst/)
    expect(sw).not.toMatch(/registerRoute\([^)]*\/api\//)
  })
  it('precaches only the offline page, icons and favicon', () => {
    expect(config).toMatch(/globPatterns:\s*\["offline\.html", "icons\/\*\.png", "favicon\.ico"\]/)
  })
})
```

- [x] **Step 2: Run and commit**

Run: `npx vitest run tests/pwa`
Expected: PASS. If the source differs from these assumptions, adjust the assertion to the real, already-safe implementation; if the real implementation is not safe, stop and report it instead of loosening the test.

```bash
git add tests/pwa/sw-private-data.test.ts
git commit -m "test(pwa): lock the no-private-cache service worker policy"
```

---

## Task 13: Capabilities and change records

**Files:**
- Modify: `docs/capabilities/tenant-portal-ui.md`, `tenant-portal-api.md`, `tenant-support-requests.md`, `pwa-installability.md`
- Modify: `docs/changes/portal-ux-refresh/audit.md` (F31), `docs/changes/portal-ux-refresh/implementation-plan.md` (items 1.1, 2.4, and the open 1.6 and 2.7 checklists)
- Modify: `docs/changes/index.md`, this change's `index.md`, and `docs/changes/tenant-portal-redesign-v2/verification.md`

- [x] **Step 1: Apply the capability deltas from the design** (only after the code in Tasks 1 to 12 is merged and its tests pass)

`tenant-portal-ui`: replace the QR-first scenarios in "Tenant invoice transfer instructions" with text-only instruction scenarios (copy actions, snapshot-only data, paid history, void, missing snapshot, payment check and reconciliation request); move "Tenant financial overview" to Invoices with the scope label; replace the "no duplicate quick-action cards" scenario with the Home shortcut scenarios (report an issue, contact management when published); update the nav labels; replace the identity token wording with the V2 token set and `border-control`; add "Grouped invoices" and "Grouped support requests" requirements. `tenant-portal-api`: add `scope=outstanding|history` to the invoice list requirement with a scenario for an old unpaid invoice beyond page one. `tenant-support-requests`: add `status=open|resolved` to the list requirement. `pwa-installability`: update the per-theme `theme-color` values and the offline shell, and state that the manifest values are unchanged.

- [x] **Step 2: Mark the superseded UX-refresh items and merge open gates**

In `portal-ux-refresh`, annotate F31, plan items 1.1 (QR part) and 2.4 as `superseded by tenant-portal-redesign-v2 (QR removed from the portal)`, and replace the open 1.6 and 2.7 manual checklists with a link to this change's verification matrix so only one checklist exists.

- [x] **Step 3: Update the existing `verification.md`**

`docs/changes/tenant-portal-redesign-v2/verification.md` already holds the matrix with `pending` rows. Fill in evidence as tasks complete; do not create a second verification file.

- [x] **Step 4: Refresh the change index and verify docs**

Update the V2 line in `docs/changes/index.md` to the current status. Run: `npm run knowledge:check` (PASS).

- [x] **Step 5: Commit**

```bash
git add docs
git commit -m "docs(portal): reconcile capabilities for redesign V2"
```

---

## Task 14: Management-contact migration on production (release gate)

**Files:** `supabase/migrations/20261206090000_building_management_contact.sql`, `supabase/verification/building_management_contact.sql`, then `app/types/database.types.ts` (generated only).

This gate is executed by a person with Supabase Dashboard access. Do not use `supabase db push` (five unrelated migrations, `20261201090000` to `20261205090000`, are also pending on production and would be applied with it).

- [ ] **Step 1: Confirm the project**

In the Dashboard confirm the project reference is `alndujothmxhilmvykqs` (zeno-house, production), the project `SUPABASE_URL` and Vercel Production use.

- [ ] **Step 2: Apply the migration**

Open SQL Editor, paste the migration file and run it as one script. It sets its own `lock_timeout` and `statement_timeout` and commits as a whole.

- [ ] **Step 3: Run the verification script**

Run `supabase/verification/building_management_contact.sql` in the SQL Editor. Expected: finishes without raising (it ends in rollback).

- [ ] **Step 4: Regenerate types**

Run the project's Supabase type generation against production (`supabase gen types typescript --project-id alndujothmxhilmvykqs --schema public > app/types/database.types.ts`, run unsandboxed), then remove the local column type and the `as never` bridge casts for `management_contact_phone` and `management_contact_zalo` (find them with `grep -rn "management_contact" app server`). Then run `npm run typecheck`.

- [ ] **Step 5: Record evidence**

Write project reference, time, SQL result and the regeneration commit hash into `verification.md`. Because the Dashboard does not write `supabase_migrations` history, record whether `supabase migration repair` is needed and decide it together with the other pending migrations; do not run it for this migration alone without that decision.

---

## Task 15: Final verification and visual QA

**Files:** `docs/changes/tenant-portal-redesign-v2/verification.md`

- [x] **Step 1: Automated suite (unsandboxed)**

Run: `npm test`, then `npm run typecheck`, then `npm run lint`, then `npm run knowledge:check`.
Expected: all PASS. Known sandbox workaround for ESLint: run it unsandboxed or with the repo's TypeScript-forced config noted in the portal-ux-refresh record.

- [x] **Step 2: Admin isolation**

Run: `git diff develop...HEAD --stat -- app/components app/pages app/layouts ':!app/components/portal' ':!app/pages/portal' ':!app/layouts/tenant.vue'`
Expected: no dashboard component, page or layout changed. `git diff develop...HEAD -- app/assets/scss/main.scss` must show changes only inside `.portal-shell` rules. Take one dashboard screenshot before and after and compare.

- [ ] **Step 3: Browser matrix** (record each cell in `verification.md`)

For primary tenant and roommate, at 320, 390, 768, 1024 and 1440 px, in light, dark and system themes, open Home, Hóa đơn, chi tiết hóa đơn, Nơi ở, Hỗ trợ (list, detail, compose), Tài khoản (edit, password), Thông báo; for each check loading, empty, error and offline states and that the bottom bar hides on detail, edit and compose screens and while typing. Also check: no QR anywhere in the invoice detail; tab switches are instant; focus rings visible; touch targets at least 44 px; no horizontal scroll at 320 px.

- [ ] **Step 6: Devices** (manual gate, recorded separately)

iOS Safari, iOS standalone PWA (safe areas, splash, theme-color), Android Chrome (install, update prompt, push opt-in). Evidence is a dated note per device; static checks are not evidence for this row.

- [ ] **Step 7: Close out**

When every row is verified, promote per [workflow](../../workflow.md): capabilities are already reconciled (Task 13), then move this change to `docs/history/<date>-tenant-portal-redesign-v2/` with provenance and update `docs/changes/index.md`.
