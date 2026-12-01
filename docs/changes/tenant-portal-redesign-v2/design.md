---
type: Design
title: "Tenant portal redesign V2 design"
status: draft
tags: [tenant, portal, ui, pwa, design]
---

# Design

Accepted behavior today: [tenant-portal-ui](../../capabilities/tenant-portal-ui.md), [tenant-portal-api](../../capabilities/tenant-portal-api.md), [tenant-support-requests](../../capabilities/tenant-support-requests.md), [pwa-installability](../../capabilities/pwa-installability.md). This design changes them only where listed under "Capability deltas".

## Approach

Evolve in place, token first. Replace the `.portal-shell` token values, change the chrome, then reorganize each screen on top of the existing `Portal*` components. Rejected: a parallel `/portal-v2` tree (breaks "keep URLs", duplicates code and tests) and a single big-bang rewrite (not verifiable on devices).

Delivery slices, each shippable on its own:

1. Shell, tokens, navigation.
2. Home and Invoices (including invoice detail and the two list filters).
3. Residence.
4. Support.
5. Account and Notifications.

## Design tokens

Tokens stay scoped to `.portal-shell` and keep the `--portal-*` names and `-rgb` channels, so `portal.*` Tailwind utilities and the `--ui-*` bridge keep working and the admin theme is untouched. All `portal-chrome-*` tokens are removed.

| Role | Light | Dark | Contrast (checked) |
| --- | --- | --- | --- |
| canvas | `#F6F8F7` | `#0E1513` | |
| surface | `#FFFFFF` | `#16201D` | |
| surface-muted | `#F6F8F7` (same as canvas, so muted text keeps 4.62:1) | `#1C2925` | muted text 6.2+ in dark |
| text | `#172523` | `#E8F0EC` | 14.86 on canvas; 14.39 on dark surface |
| muted | `#64746E` | `#9DB0A8` | 4.62 on canvas; 7.32 on dark surface |
| primary | `#0F766E` | `#2DD4BF` | 5.47 on surface; 8.96 on dark surface |
| primary-soft | `#E8F3EF` | `#14332E` | 4.82 primary on soft; 9.20 in dark |
| on-primary | `#FFFFFF` | `#062B28` | 5.47; 8.15 |
| border (dividers, card edges) | `#E0E7E3` | `#2A3834` | decorative only |
| border-control (inputs, checkboxes, outlined buttons) | `#7B8C85` | `#63786F` | 3.32 to 3.54 light; 3.53 dark surface |
| positive-ink | `#047857` | `#6EE7B7` | 5.48; 10.95 |
| warning-ink | `#B45309` | `#FCD34D` | 5.02; 11.57 |
| danger-ink | `#B91C1C` | `#FCA5A5` | 6.47; 8.79 |

`border-control` is new: the V2 border reaches only 1.18:1 on the canvas, which is enough to divide cards but not to identify a control (WCAG 1.4.11 needs 3:1). Final hex values are fixed by a contrast test that fails below AA text (4.5:1) or 3:1 for controls.

Conventions recorded with the tokens: Inter only; spacing steps 4, 8, 12, 16, 24, 32 px; card radius 14 to 16 px; control radius 10 to 12 px; touch targets of at least 44 px; two elevation levels at most; no gradients, decorative imagery or unnecessary nested cards. The existing type roles (display, title, heading, label, body, caption) and `portal-money` tabular numerals remain.

### Invoice status semantics

| State | Treatment |
| --- | --- |
| Issued with balance, including inside the grace window | primary-soft background, primary text (never red or amber); the due date label carries urgency |
| Partially paid | warning |
| Past `overdueDate` with balance | danger (derived, as today; stored status is not written) |
| Paid | positive |
| Void | muted |

One status-to-style mapping feeds the badge, the amount color and the row accent, as the accepted capability already requires.

## Shell and navigation

- Header, tab bar and sidebar use the surface with a divider. The active item gets primary-soft background with primary icon and label. `PortalHeader`, `PortalTabBar`, `PortalSidebar` and `PortalSplash` stop using chrome tokens.
- Labels in `PORTAL_NAV_ITEMS`: Trang chủ, Hóa đơn, Nơi ở, Hỗ trợ, Tài khoản. Keys, routes and `isPortalNavActive` do not change.
- The notification bell stays in the header at every breakpoint with an unread badge. `/portal/notifications` is not a tab.
- Kept: safe-area handling, tab bar hidden on pushed and compose screens and while typing, instant tab-root switches, short enter transition for pushed screens, reduced-motion handling, offline and reconnect banner, install and update prompts, installed-launch-only splash.
- Responsive: phone uses bottom navigation and a sticky header; tablet widens the content; desktop (lg and up) uses the sidebar and at most two columns where it helps (invoice detail: amount and transfer on one side, charges and meters on the other).
- The per-theme `theme-color` meta (`PORTAL_THEME_COLORS`) and `public/offline.html` follow the new header surface (`#FFFFFF` light, `#16201D` dark) ([pwa-installability](../../capabilities/pwa-installability.md) delta). The web manifest `theme_color`/`background_color` and the Apple startup images are product-wide (installed dashboard users see them) and stay unchanged so the admin experience is not affected; this is recorded as a deliberate exception.
- The service worker already uses `NetworkOnly` for navigations and tenant API calls. A regression test asserts that no personal data, signed URL or private document enters a cache.

## Screens

### Home

Order: greeting plus room and building line (links to Nơi ở) → debt block → attention → shortcuts → device-notification opt-in.

- Debt block reads `financialSummary` (complete scope). One payable invoice: CTA "Xem hóa đơn" opens it. Several: CTA opens `/portal/invoices?view=outstanding`. No debt: "Đã hoàn tất" with the latest history item.
- Attention lists only non-zero items: open requests (count from the request list filter, `status=open&limit=1`, using `meta.total`) and unread notifications (existing notification summary). If nothing needs attention the block is not rendered.
- Shortcuts: "Báo sự cố" opens `/portal/requests?compose=1`; "Liên hệ quản lý" offers `tel:` and Zalo only for numbers present in `managementContact`; with none, the shortcut is absent, not disabled.
- The spending chart is removed from Home.
- Loading skeleton, bootstrap error with "Thử lại", and no-active-contract states are kept.

### Invoices

- Two groups: "Cần thanh toán" (every unpaid invoice, independent of pagination) and "Lịch sử" (paid and void, paginated with a load-more action).
- Each row: billing period, amount, due date, status. Partial, overdue, paid and void are all represented; the whole row is one target.
- The spending chart sits under the history group, labelled "Theo N hóa đơn đã tải, tối đa 6 tháng". Its math is unchanged (void excluded, grouped by month, average over displayed months, bounded paid ratio).
- Pull-to-refresh and skeleton states are kept.

### Invoice detail

Order: remaining amount (largest element) → transfer instructions → charges and meter readings → payment history → report action.

- Transfer instructions come only from the immutable invoice snapshot: bank name, account holder, account number, transfer content and amount to transfer, each with a copy action (the amount copies digits only). Copy feedback is inline plus a polite live-region message; clipboard failure goes to the portal toast.
- Paid invoices show the snapshot as secondary history without copy prompts; void invoices show no instructions and the stored reason.
- Missing snapshot on an active invoice: guidance to contact management using `managementContact` when the invoice belongs to the current contract; never fall back to the current building profile.
- "Kiểm tra thanh toán" refreshes the invoice and shows whether a recorded payment exists. "Gửi yêu cầu đối chiếu" opens the existing `/portal/requests?intent=payment-report&invoiceId=` flow. Neither changes any financial state.
- Removed from the portal: QR image, "Lưu mã QR", QR-unavailable notice and related share and download code. No VietQR text, gateway or online-payment CTA is introduced.

### Residence (Nơi ở)

Room and building → role (primary tenant, or "Người ở cùng" with the primary tenant's name) → active contract (rent, deposit, term, payment day) → issued contracts and amendments → management contact.

- Official document controls stay primary-tenant only; roommates keep the shared terms summary.
- Amendments are shown only once issued. Issuing amendments from admin is a separate, still-open capability.

### Support (Hỗ trợ)

- One primary action, "Tạo yêu cầu". Groups: "Đang xử lý" (`new`, `in_progress`) and "Đã giải quyết", each paginated through the server filter.
- Detail: description, status, current public staff reply and response time, attachment with renewal and refresh.
- Create form: title, description, one private image or PDF up to 5 MB. Payment-report and profile-correction intents keep their current behavior.
- Drafts live in component memory only. They survive a failed submit and trigger the existing unsaved-changes sheet on in-app navigation. They are not written to `localStorage`, route queries or any cache, matching the accepted private-draft rule; a full page reload discards them.

### Account (Tài khoản)

Personal information, private identity images and documents, editable whitelisted fields, identity-correction request, change password, notifications (inbox preferences and device push), appearance (system, light, dark), sign out. Existing sub-routes (`/portal/profile/edit`, `/portal/profile/password`) are kept. Identity values never enter route queries or storage.

### Notifications

Unified inbox, unread badge, mark as read, deep link to the related invoice or request, with the existing access checks on every target. Who receives which notification (including roommates within their authorized scope) is defined by the tenant-notifications change and is not changed here.

## API additions (additive, read-only, same scope and permission checks)

| Endpoint | Addition | Reason |
| --- | --- | --- |
| `GET /api/tenant/invoices` | optional `scope=outstanding\|history` in `tenantInvoiceListQuerySchema`. `outstanding` maps to statuses `issued`, `partial`, `overdue`; `history` maps to `paid`, `void` | Outstanding group must be complete regardless of page; history paginates on its own |
| `GET /api/tenant/requests` | optional `status=open\|resolved` in `tenantSupportRequestListQuerySchema`. `open` maps to `new`, `in_progress`; `resolved` to `resolved` | Grouped, paginated support list; Home open-request count via `meta.total` |

`TenantInvoiceRepository.list` and the request repository already filter by status; the work is schema, service pass-through and tests. Without the parameter, behavior and response shape are unchanged. The invoice scope never returns drafts, and the existing primary or roommate scope resolution applies to both. The implementation plan must re-verify that `listCrossPeriod` accepts `paid` and `void` in its status filter before relying on this.

No new endpoint, no change to `bootstrap`, no database change.

## Capability deltas to apply on acceptance

- `tenant-portal-ui`: replace the QR-first transfer scenarios with text-only instructions; move the financial overview from Home to Invoices; replace "no duplicate quick-action cards" with the shortcuts above; rename navigation labels; replace the portal identity tokens and the "chrome" language with the V2 token set including `border-control`; add the grouped Invoices and Support requirements.
- `tenant-portal-api`: document `scope` on the invoice list.
- `tenant-support-requests`: document `status` on the request list.
- `pwa-installability`: update theme-color values.
- [portal-ux-refresh](../portal-ux-refresh/index.md): mark audit F31 and plan items 1.1 and 2.4 (QR) as superseded by V2, and merge its open device-QA and migration release-gate items into the V2 verification matrix. The pending `20261206090000_building_management_contact.sql` cloud apply, SQL verification and type regeneration stay a release gate.

## Verification

- Unit and component: nav labels, status-to-style mapping, token parity for light and dark with contrast thresholds, no QR or "VietQR" anywhere under the portal, tab bar visibility per route, Home states, Invoices grouping and pagination, Support grouping, copy actions, service-worker no-private-cache, API filters (valid, invalid, scope isolation, roommate versus primary).
- Browser matrix: 320, 390, 768, 1024, 1440 px × light and dark × primary tenant and roommate, covering loading, empty, error and offline for every screen.
- Devices (manual gate, recorded separately): iOS Safari, iOS standalone PWA, Android Chrome.
- Finish with `npm test`, `npm run typecheck`, `npm run lint`, `npm run knowledge:check`; confirm the admin dashboard is unchanged by the token diff and one dashboard screenshot comparison.

## Release prerequisite: management-contact migration on production

V2 Home and Residence show the building management contact, so migration [`20261206090000_building_management_contact.sql`](../../../supabase/migrations/20261206090000_building_management_contact.sql) (from portal-ux-refresh D7) must be applied to the production Supabase project before V2 is released. The database is production-only (local development shares it), the migration is additive (two nullable columns plus two format checks, no backfill, no grants), and the application already tolerates its absence, so applying it first is safe and order-independent.

Gate, executed by a person with Supabase Dashboard access (the migration header forbids applying it from local tooling, and this project applies DB changes through the SQL Editor):

1. Confirm the Dashboard project is the production project used by Vercel Production.
2. Run the migration file in the SQL Editor as one transaction; it sets `lock_timeout` and `statement_timeout` itself and commits or rolls back as a whole.
3. Run [`supabase/verification/building_management_contact.sql`](../../../supabase/verification/building_management_contact.sql); it must finish without raising and ends in rollback.
4. Regenerate `app/types/database.types.ts` with the Supabase CLI against production, then remove the local column type and the `as never` casts that bridge the missing columns. Never edit the generated file by hand.
5. Record project reference, time, result and the type-regeneration commit in the V2 verification record. A static check is not evidence of cloud rollout.

Rollback: stop reading and writing the two columns in the app; drop them only after a release without them.

## Risks

- Token swap touches shared `Ui*` primitives inside `.portal-shell` (bottom sheet, toast, install and update prompts). The token-parity and component tests plus the browser matrix cover this.
- Until the migration is verified on production, Home and Residence must keep working when the contact is null (already implemented behavior), and only saving a contact in building settings fails.
- Roommate flows are the most likely place for scope regressions; each slice includes roommate tests before its UI work.
