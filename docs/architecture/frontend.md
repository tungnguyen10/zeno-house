---
type: Architecture Reference
title: "frontend"
status: stable
tags: [engineering, reference]
---

# Frontend Architecture

Zeno House uses Nuxt file-based routing, auto-imported composables, auto-imported components, Pinia for auth state, and Tailwind for styling.

## Page Layer

Pages live in `app/pages/**`.

Primary route groups:

- `/`: role-based landing
- `/login`, `/register`, `/forgot-password`: guest auth screens
- `/auth/callback`, `/auth/reset-password`, `/auth/pending`: OAuth, recovery, and pending lifecycle
- `/dashboard/**`: internal admin/owner/manager operations
- `/portal/**`: tenant experience

Pages should orchestrate data loading and route-level workflow. They should not contain repository logic or direct Supabase business queries.

## Composable Layer

Composables live in `app/composables/**` and mirror product workflows.

| Area | Composables |
| --- | --- |
| Auth | `auth/useAuth`, `useAuthStore`, `useAccessRequests` |
| Dashboard | `useDashboardSummary` |
| Dashboard theme | `useDashboardTheme` |
| Buildings | `useBuildingList`, `useBuildingDetail`, `useBuildingForm`, `useBuildingServices`, `useBuildingMeterReadings`, `useBuildingContractServices` |
| Rooms | `useRoomList`, `useRoomDetail`, `useRoomForm` |
| Tenants | `useTenantList`, `useTenantDetail`, `useTenantForm` |
| Contracts | `useContractList`, `useContractDetail`, `useContractForm`, `useContractOccupants`, `useContractPayments`, `useContractRenewals`, `useContractServices`, `useContractHandoverReadings` |
| Billing | `useBillingPeriodList`, `useBillingPeriodWorkspace`, `useBillingInvoiceActions`, `invoices/useInvoiceList`, `invoices/useInvoiceDetail` |
| Shared period filters | `usePeriodOptions` |
| Feedback | `useToast` |

Server state belongs here, usually via `useFetch` or `$fetch`. Form state can live in a form composable when it is reused by create/edit screens.

Dashboard navigation acknowledges the activated link or control immediately and uses the Nuxt route loading indicator while the destination renders. Detail drawers with asynchronous data open before fetching and display their own skeleton and retry state. Pages with loading skeletons should avoid blocking client navigation on ancillary `useFetch` calls; render the page first and let those regions resolve. The dashboard shell restores its inner `#main-content` scroll position on browser back/forward.

Portal home, building settings, and billing workspace use keyed bootstrap composables for their initial SSR data. Components sharing the same workspace consume that payload instead of starting parallel endpoint waterfalls; mutations continue through their domain APIs and refresh the bootstrap payload when necessary.

## Component Layer

Component groups:

- `app/components/ui/**`: primitives such as buttons, tables, modals, drawer, tabs, form controls, metrics, alerts.
- `app/components/app/**`: shell components such as sidebar, header, dashboard stat card.
- `app/components/<domain>/**`: domain-specific forms and workflow blocks.

Rules:

- Keep primitives reusable and domain-agnostic.
- Keep domain components mostly presentational.
- Emit named intents such as `refresh`, `submit`, `intent:adjustment`; avoid generic `click` for business events.
- Handle loading, empty, and error states for user-facing data regions.

## Routing Helpers

Operational URL helpers live in `app/utils/routes/operational.ts`.

Use these helpers instead of manually concatenating links for:

- building routes
- building settings routes
- building-scoped room routes
- billing workspace routes
- billing workspace invoice deep-links
- contract routes
- invoice routes
- tenant routes

Current route identifiers prefer readable values where available:

- building `slug`
- room `slug` or slugified `roomNumber`
- contract `slug`, `contractCode`, or `code`
- invoice `invoiceCode` or `code`

### Route context

`app/utils/routes/context.ts` owns every dashboard query string that carries a building, period or data scope. It defines the canonical keys (`building_id`, `period_year`, `period_month`, `data_scope`), reads them with the legacy aliases `building` and `year` as read-only fallbacks, merges a context into an existing query (dropping the aliases) and builds the query-bearing dashboard paths. `useRouteContextSync` mirrors page state into the URL with `router.replace`. A guard test fails when a raw `'/dashboard/...?'` literal appears outside `app/utils/routes/**`. The header search (`useGlobalSearch`, `AppGlobalSearch`) calls `GET /api/search` and navigates through the same helpers.

## DTOs, Mappers, Validators

- DTO types live in `app/types/**`.
- DB-to-DTO mappers live in `app/utils/mappers/**`.
- Zod validators live in `app/utils/validators/**`.

Do not return raw DB row shapes to the UI. If a new server field is needed by the UI, add it to the relevant type and mapper.

## Auth Composition

All auth pages use `layouts/auth.vue`. Desktop renders a brand/operational-illustration panel beside
the form; mobile reduces the illustration to a compact top band. The layout and forms reuse the
existing dark/cyan/Inter tokens and `UiInput`, `UiButton`, `UiAlert`, and related primitives.
`AuthPasswordField` composes `UiInput` with an accessible suffix toggle; it does not introduce a
new input primitive. Login puts the email/password form first and Google second; copy is
role-neutral with a tenant hint, and the "Đăng ký" link is hidden when the redirect targets
`/portal` or the device has opened the portal (`utils/auth/portal-device-hint.ts`, a
non-personal localStorage flag set by the tenant layout, never cleared; `/register` stays reachable
directly). The register line is always laid out so revealing the link after mount causes no shift. Auth business calls remain in `auth/useAuth`, while the pending queue uses
the authenticated self-status API rather than browser-side table access.

## PWA Launch Splash

The product installs as one PWA with `/` as its start URL, then redirects by role. Android uses
the platform-generated manifest splash. iOS/iPadOS startup images are generated from
`pwa-assets.config.ts` with `npm run generate:pwa-splashes` and committed under `public/images/`.
The generated matrix covers supported iPhone/iPad sizes, both orientations, and light/dark system
appearance; `pwa/apple-startup.ts` is the shared source for generator names and Nuxt head links.

Native launch imagery uses the portal light (`#f8fafc`) and dark (`#0b1624`) canvases and the same
centered Zeno wordmark footprint as `PortalSplash`. The tenant layout alone continues the brand
moment, and only on a cold launch of the installed app (`isStandaloneDisplay()` and the layout
hydrating the first document) while shared bootstrap is still pending; it has no minimum interval
and fades out in 150 ms. Browser tabs, reloads with resolved data and in-app navigation (including
sign-in) never show it. `usePortalThemeColor` replaces the app-wide keyed `theme-color` meta with
the portal header surface colour of the active theme (`#ffffff` light, `#16201d` dark; media-qualified until mount); the manifest
`theme_color` stays `#1e3a5f`: it is a product-wide colour, not a portal chrome colour, so installed dashboard users also
see it in the Android launch splash/task switcher and the pre-load bar before the dashboard's own
`theme-color` meta applies (accepted under D8). Because portal SSR resolves the bootstrap before render, the
D5 splash rarely appears in practice; a cold launch normally goes from the native startup image straight to
content. The `/offline` shell is role-neutral and uses
the portal canvas palette for the system scheme. The splash and startup images contain no accent
colour, so the D1 accent change needed no asset regeneration.
Do not mount the portal splash in dashboard or auth layouts. If the wordmark or Apple device matrix
changes, regenerate assets and run `tests/pwa/pwa-config.test.ts` before committing the PNG output.

## PWA Install Guidance

`PortalInstallPrompt` is the single presentation host for the product-wide PWA and is mounted in
`app/app.vue`, not in a role-specific layout. Supporting Chromium browsers feed it through the
captured `beforeinstallprompt` event. iPhone and iPad use the manual install sheet; detection also
covers iPadOS desktop-class user agents that identify as Mac. Browser-specific copy stays neutral,
with a Safari fallback when the current iOS browser does not expose Add to Home Screen.

The host remains mounted before authentication so it can capture early browser install events, but
the banner is gated by `useAuthStore().isAuthenticated`. Login, registration, recovery, onboarding,
and pending-account screens never show installation UI; authenticated dashboard and portal routes do.

The Apple flow mirrors current platform UI: Share, Add to Home Screen, enable Open as Web App, then
Add. The prompt stays hidden on first paint, after dismissal for the current app session, and while
running in standalone mode. `PortalBottomSheet` owns dialog naming, focus containment, Escape close,
scroll locking, and focus restoration for the manual guide.

## Portal Session And PWA Updates

Portal `useFetch` keys use `portal-<auth-identity>-<resource>`. The session plugin clears all portal
async data synchronously on account changes, and successful logout clears it as well. Imperative
profile/document/request mutations and paginated reads guard account identity and invalidated
operation generations so an old response, error, rollback or progress callback cannot update the
next tenant's state. Private drafts remain in memory and reset on identity changes. HTTP no-store
headers complement these client safeguards; neither memory-only keys nor service-worker policy
alone protects shared HTTP caches.

`pwa-update.client.ts` owns registration with `registerType: prompt` and the module registration
plugin disabled. `usePwaWorkGuard` registers independent reactive dirty/busy refs and supplies
operation tokens that remain active to settlement even when an editor unmounts. Shared client
`apiFetch` mutations and upload transports also register tokens. The registry contains only
flags/counters; never register draft values, credentials or URLs. Save/cancel releases the owning
editor's state without clearing another editor's state.

`PortalUpdatePrompt` offers update/defer; activation and reload both recheck online, registered
work and the explicit route policy in `app/utils/pwa/route-policy.ts`. Audited portal routes,
dashboard overview/settings/profile/security/managers/support are eligible; all other routes
defer in-place updates. The explicit overview action uses normal guarded navigation, never automatic
navigation or draft discard. Worker activation in another tab does not reload this tab. The plugin
sends `SKIP_WAITING` only to the current waiting worker after its safety recheck; failure and timeout
leave a retryable prompt.

The custom worker precaches only the configured offline shell/icons/favicon and serves navigations
through `NetworkOnly`, falling back to `/offline` without caching authenticated HTML. API/auth
navigations are excluded. The portal labels offline data as potentially stale and uses
`usePortalRefreshOnReturn` to attempt current-generation reads after reconnect, visibility return or a
persisted page return. Identity changes reset throttle/in-flight bookkeeping, including A→B→A.
Password, payment-check and personal/official document-open handlers invalidate local side effects
on identity change or disposal; aborting local handling does not reverse an accepted server mutation.
The portal does not infer that a bank transfer succeeded or replay mutations offline.
Source/unit checks do not replace installed iOS/Android update, keyboard, safe-area and offline
testing; those gates remain in the [active portal change](../changes/tenant-portal-production/index.md).

## Styling

The app is a dense operational tool, not a marketing site.

- Use Tailwind utilities.
- Use design-system tokens from `tailwind.config.ts`.
- Dashboard UI uses semantic `ui.*` and `status.*` tokens backed by CSS variables. Do not add appearance-specific dark/light utilities to dashboard-bound code.
- Dashboard theme defaults to the operating system, persists explicit light/dark choices, and is owned by `useDashboardTheme`. Auth keeps its dark treatment and tenant portal keeps its independent `--portal-*` theme contract.
- Portal colours: templates use the `portal.*` Tailwind colours (`bg-portal-surface`, `text-portal-title`, `ring-portal-accent`, …), which resolve through `--portal-*-rgb` channels on `.portal-shell` so every utility and opacity variant follows the active theme. Do not use the admin/light aliases (`bg-white`, `text-title`, `bg-theme`, …) in portal code; the old alias bridge is retired. Status is carried by the coloured amount and badge, not a card side-stripe. The header, tab bar and sidebar use the plain surface with a divider (`border-portal-border`); there are no chrome tokens. Focus rings everywhere use `ring-portal-accent`. Controls identified only by their boundary (inputs, secondary buttons, the push switch off-track, the file picker) use `border-portal-border-control` (>= 3:1 against the surface) instead of the divider colour.
- Portal theme: `usePortalTheme` owns the preference (`system` by default; stored `light`/`dark` choices are kept, unreadable values are removed). Tenants change it in Tài khoản via `PortalThemeSetting`; the header has no theme toggle. Pre-paint: `PORTAL_THEME_BOOTSTRAP_SCRIPT` sets `html[data-portal-theme]` before first paint on `/portal/**`, and the tenant layout renders `data-theme` on `.portal-shell` only after mount so SSR and hydration never disagree.
- Portal tab bar: `usePortalTabBarVisibility` hides it on routes where `portalRouteHasBack` (`app/utils/tenant-portal/chrome.ts`, route-derived so SSR agrees) is true and, on coarse pointers, while a text field has focus; the layout then renders a safe-area spacer.
- Portal management contact: the housing DTO's `managementContact` (published building phone/Zalo only) feeds `PortalManagementContact` on Phòng, the invoice missing-snapshot state (current contract only) and the unavailable-invoice notification. Staff edit it in building settings › Nâng cao › Liên hệ cho người thuê (`ManagementContactSection`, `PUT /api/buildings/:id/management-contact`). The columns come from `20261206090000_building_management_contact.sql` and are typed locally until `database.types.ts` is regenerated. `TenantContractService.get` adds them through `TenantHousingRepository.loadManagementContact` (a separate query for the contract's building that treats an unknown-column error, 42703/PGRST204, as no contact), so the portal works before and after that migration; housing/invoice-scope resolution never queries them.
- Portal route motion: tab roots use `pageTransition: false`; pushed screens use the `portal-push` enter-only slide (220 ms, reduced motion = fade). Request compose is URL state (`?compose=1` or a supported `intent`).
- Use `docs/ui-patterns/design-system.md` for component and layout rules.
- Avoid inline styles unless there is no practical Tailwind or component alternative.

### UI Polish Workflow

Every user-visible UI change follows `.agents/skills/zeno-house/references/ui-polish-workflow.md` and ships polished in its first implementation pass.

- Use `frontend-design` for hierarchy, composition, density, interaction emphasis, and copy judgment.
- Use Hallmark for anti-slop critique, affected states, responsiveness, restraint, and final polish.
- Keep existing Zeno House tokens, Inter typography, operational density, primitives, status mappings, and icon conventions authoritative over generic skill defaults.
- Match exploration depth to the change: focused affected-state polish for narrow edits; full direction and visual verification for new surfaces or redesigns.
- Surface material optimizations for a user decision with the problem, recommendation, affected surfaces, benefit, cost, and fallback.

## UI Primitive Contracts

- Use `UiInput`, `UiTextarea`, `UiSelect`, `UiCombobox`, and `UiCheckbox` for form controls instead of hand-written control classes.
- Every `UiInput type="number"` in domain/page code must declare `numberMode` so keyboard, step, and constraints match the value intent.
- Use `UiDatePicker` for domain/page date fields; keep values as ISO `YYYY-MM-DD` strings and declare `dateMode` for payment, reading, period, past, future, or operational dates.
- Keep formatted numeric display fields as `type="text"` with explicit `inputmode` when the component formats while typing.
- Use `error`/`hint` props for field helper text so primitives can wire `data-invalid`, `aria-invalid`, and `aria-describedby` consistently.

### Contract handover editing

`useContractHandoverInventory` owns imperative API loading, room inventory preview and Zod-validated writes. `ContractHandoverSection` keeps a detached draft with explicit cancel/save actions. Contract detail receives document metadata from `ContractDocumentsSection` and supplies the issued/signed lock to the editor; successful saves increment the checkout inventory revision so its read-only instance reloads. Existing server scope checks and the atomic database lock enforce write authorization.
