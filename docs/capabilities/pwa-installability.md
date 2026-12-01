---
type: Capability Specification
title: "pwa-installability"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/pwa-installability/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

# pwa-installability Specification

## Purpose
Define one installable application with private-data-safe offline behavior and explicit updates that preserve the active user's work. Source and local verification are recorded in the [active portal change](../changes/tenant-portal-production/index.md); installed-device and deployed-worker checks remain separate release gates.
## Requirements
### Requirement: Single-app installable PWA
The app SHALL be installable as a single Progressive Web App for the whole product on one domain, using `@vite-pwa/nuxt` with a valid manifest (name, short_name, lang, `display: standalone`, theme/background colors, and 192/512 icons including a maskable icon) and `registerType: prompt`. One app-owned registration SHALL control updates; the module's automatic registration plugin SHALL be disabled. Installing once SHALL be followed by role-based redirect via `getRedirectByRole`.

#### Scenario: App is installable
- **WHEN** a supported browser loads the app
- **THEN** a valid manifest and service worker enable installation

#### Scenario: Update becomes available
- **WHEN** a new deployment is available
- **THEN** the app offers `Cập nhật` and `Để sau` without forcing an immediate reload

#### Scenario: Install once, redirect by role
- **WHEN** an installed user opens the app and authenticates
- **THEN** `getRedirectByRole` routes them to `/portal` or `/dashboard`

### Requirement: Safe explicit worker activation
Worker activation SHALL require an explicit update request. The active tab SHALL reload only after it requested that update and remains safe to reload; another tab's activation SHALL NOT reload it. Offline state, independently registered dirty/busy editors, and tracked mutations or document-open operations SHALL block application of the update. Operation tokens SHALL remain active until settlement/abort even if their initiating editor is disposed. The registry SHALL store only flags/counters, never form values, credentials or signed URLs. The app SHALL recheck those conditions before sending `SKIP_WAITING` and when activation completes, surface failure/timeout recovery, and allow deferral.

In-place updates SHALL be allowed only on explicitly audited routes. Other routes SHALL defer and offer a user-initiated return to the overview through normal guarded navigation. The prompt SHALL NOT automatically navigate, discard work or bypass route-leave checks.

#### Scenario: Unsaved input exists or arrives during activation
- **WHEN** a form is dirty before applying an update or becomes dirty while activation is pending
- **THEN** that tab does not reload until the user saves/discards the changes and explicitly updates again

#### Scenario: Another tab updates the worker
- **WHEN** another open tab activates a new worker
- **THEN** the current tab keeps its form and waits for its own update choice

#### Scenario: Multiple editors or a closed upload surface
- **WHEN** one editor saves/cancels while another remains dirty, or an initiating editor closes before its operation settles
- **THEN** update blocking remains active for the other editor or operation
- **AND** same-route save/cancel releases only the corresponding editor's dirty state

#### Scenario: An unaudited editor is open
- **WHEN** an update is available on a route outside the audited allowlist
- **THEN** in-place activation remains deferred even if no native form input appears dirty
- **AND** the user can save/close work and explicitly navigate to the overview

---

### Requirement: Install prompt and iOS support
The app SHALL present one app-scoped, custom, dismissible install prompt driven by `beforeinstallprompt` on supporting platforms, and SHALL NOT show it before authentication, on first paint, or when already running in `display-mode: standalone`. The app-scoped host MAY capture install availability before authentication so the prompt remains usable after sign-in, but its UI SHALL only become visible to an authenticated user on the portal or dashboard. For iOS and iPadOS, where `beforeinstallprompt` is not fired, the app SHALL recognize both mobile and desktop-class iPad user agents and provide a browser-neutral "Add to Home Screen" instruction sheet. The sheet SHALL cover the current Share → Add to Home Screen → Open as Web App → Add flow and direct users to Safari when their current browser does not expose the action. The app SHALL set `apple-touch-icon`, `apple-mobile-web-app-capable`, a status-bar style, and media-qualified light and dark startup images for supported iPhone and iPad sizes in portrait and landscape. Startup imagery SHALL use the Zeno mark on the product-wide light (`#f8fafc`) and dark (`#0b1624`) backgrounds, which the tenant portal redesign V2 leaves unchanged on purpose (they no longer equal the V2 portal canvas) so an installed tenant transitions into the portal bootstrap splash, while dashboard and auth layouts SHALL NOT gain an application-managed splash. The portal splash SHALL appear only when the installed app cold-starts into the portal (standalone display, first document) while shared bootstrap is still pending, with no minimum interval and a 150 ms fade-out (portal SSR normally resolves bootstrap before render, so the splash rarely appears in practice); browser tabs, reloads whose data is already loaded and in-app navigation (including right after sign-in) SHALL go straight to content. While the portal is mounted, `theme-color` SHALL match the portal header surface of the active theme (`#ffffff` light, `#16201d` dark, following the system scheme until the tenant's theme is known). The product-wide manifest `theme_color` (`#1e3a5f`) and `background_color` (`#f8fafc`) are unchanged by the V2 redesign on purpose: installed dashboard users also see them in the Android launch splash, task switcher and pre-load bar, so the admin experience must not change; this is a recorded exception to the per-theme portal values.

#### Scenario: Custom install prompt on supported platforms
- **WHEN** `beforeinstallprompt` fires and the app is not already installed
- **THEN** a custom, dismissible install prompt is offered at an appropriate moment, not on first paint

#### Scenario: iOS add-to-home guidance
- **WHEN** the app runs on iOS Safari
- **THEN** an "Add to Home Screen" instruction sheet is available and iOS icon/splash/status-bar metadata is set

#### Scenario: Desktop-class iPad guidance
- **WHEN** Safari on iPadOS presents a Mac desktop user agent
- **THEN** the app still recognizes the device as Apple mobile and offers the manual install guide

#### Scenario: Install prompt appears only after sign-in
- **WHEN** an install-eligible browser visits an authentication route and then the user signs in
- **THEN** the app may retain install availability but does not render the prompt until the user is authenticated on the dashboard or portal

#### Scenario: Apple launch image matches device and appearance
- **WHEN** an installed PWA launches on a supported iPhone or iPad in portrait or landscape with a light or dark system appearance
- **THEN** iOS selects a startup image with matching dimensions, orientation, pixel density, and color scheme

#### Scenario: Tenant launch continues into bootstrap splash
- **WHEN** the native startup image of the installed app yields to a tenant portal whose bootstrap is still pending
- **THEN** the startup image continues into the portal splash, with the centered Zeno mark, until bootstrap is ready, then fades out in 150 ms

#### Scenario: No splash in a browser tab or after in-app navigation
- **WHEN** the portal opens in a browser tab, reloads with its data already loaded, or is reached by in-app navigation such as sign-in
- **THEN** no application-managed splash covers the content

#### Scenario: Status bar follows the portal theme
- **WHEN** a tenant uses the portal with a light or dark theme
- **THEN** the document `theme-color` matches that theme's portal header surface (`#ffffff` light, `#16201d` dark), and the portal shell declares the matching `color-scheme`

#### Scenario: Manifest colours stay product-wide
- **WHEN** the web manifest and Apple startup images are inspected after the portal redesign V2
- **THEN** `theme_color` is still `#1e3a5f`, `background_color` still `#f8fafc` and the startup images are unchanged, so the installed dashboard is unaffected

#### Scenario: No managed splash outside tenant portal
- **WHEN** an authenticated admin, owner, or manager is routed to the dashboard, or a guest opens an auth page
- **THEN** no application-managed portal splash is mounted

#### Scenario: No prompt in standalone
- **WHEN** the app already runs in `display-mode: standalone`
- **THEN** the install prompt is not shown

---

### Requirement: Cache excludes authenticated personal data
The PWA SHALL precache only declared non-sensitive static assets and the offline shell. It SHALL NOT cache authenticated HTML or personal-data API responses. There SHALL be no blanket runtime caching of `*.supabase.co` or `/api/tenant/**`; invoice, profile, contract, request, and document payloads, including signed URLs, SHALL never be written to the cache. Portal HTTP responses SHALL also use private/no-store headers independently of service-worker behavior.

#### Scenario: Static assets precached
- **WHEN** the service worker installs
- **THEN** its configured entries contain the non-sensitive offline shell, icons and favicon, with no authenticated page or API glob

#### Scenario: Personal data not cached
- **WHEN** a tenant fetches invoices, profile, contract, identity images, or documents
- **THEN** the response, including any signed URL, is not written to any service-worker cache

#### Scenario: No-private-cache policy is regression-tested
- **WHEN** the service worker and its tenant push modules change
- **THEN** a test fails if they introduce a caching strategy (`CacheFirst`, `CacheOnly`, `StaleWhileRevalidate`, `NetworkFirst`), a Cache API write, a runtime route other than the navigation route, or a runtime cache for `/api/`

---

### Requirement: Offline shell fallback
The custom `injectManifest` worker SHALL use `NetworkOnly` for navigations and fall back to the precached `/offline` shell when the network fails. API and auth navigations SHALL be excluded from that navigation fallback. The shell SHALL contain only branding and retry, never authenticated personal data, and SHALL be role-neutral, using the portal canvas palette for the system light/dark scheme rather than operations-console chrome. The portal SHALL explain offline/stale-information state and attempt a current-session server refresh after reconnecting, with normal error/retry handling if the read fails; it SHALL NOT queue financial or support mutations for background replay.

#### Scenario: Offline fallback is non-sensitive
- **WHEN** an offline navigation fallback is served
- **THEN** it shows a minimal branded retry screen and does not serve authenticated personal data

#### Scenario: Connection returns
- **WHEN** the mounted portal observes a transition back online
- **THEN** it attempts a refresh for the current authenticated identity/generation, without claiming that an earlier payment or request was completed offline

#### Scenario: Identity changes without layout remount
- **WHEN** the account changes A→B or A→B→A while earlier return/reconnect work is pending
- **THEN** throttling and in-flight state reset for the new generation
- **AND** obsolete completion cannot suppress recovery or mutate the current account's state
