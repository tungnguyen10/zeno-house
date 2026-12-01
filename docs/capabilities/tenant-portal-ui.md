---
type: Capability Specification
title: "tenant-portal-ui"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/tenant-portal-ui/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

# tenant-portal-ui Specification

## Purpose
Define the mobile-first, self-scoped tenant experience for housing, invoices, support, profile and private documents. Production-completion behavior is reconciled with locally tested source; deployed journeys and physical-device verification remain tracked in the [active portal change](../changes/tenant-portal-production/index.md). The V2 redesign (tokens, navigation labels, action-first home, grouped invoices and support, text-only transfer instructions) is reconciled with merged source from the [tenant portal redesign V2](../changes/tenant-portal-redesign-v2/index.md) change; its browser, device and production-migration gates remain open there.
## Requirements
### Requirement: Isolated tenant mobile shell
The system SHALL provide a tenant-only mobile layout under `/portal` that does not render any internal shell component (no `AppSidebar`, no internal AI dev chat). Portal pages SHALL be mobile-first with explicit loading, empty, and error states and touch-appropriate controls.

#### Scenario: Portal uses tenant layout
- **WHEN** a `tenant` user opens any `/portal` route
- **THEN** the tenant mobile layout renders without internal shell components

#### Scenario: Data regions handle all states
- **WHEN** a portal data region loads, is empty, or errors
- **THEN** the page shows the corresponding loading/empty/error state

---

### Requirement: Native-like app shell
The tenant portal SHALL present a native-like app shell rather than a scrolling web page. It SHALL set `viewport-fit=cover` and apply `env(safe-area-inset-*)` padding so a fixed mobile bottom tab bar and a sticky header respect the device notch and home indicator. Mobile primary navigation SHALL have touch targets of at least 44px and an active indicator; desktop MAY use the portal's own navigation rail. The header, tab bar and rail SHALL use the portal surface with a divider, and the active destination SHALL use the primary-soft background with a primary icon and label. The five destinations SHALL be labelled Trang chủ, Hóa đơn, Nơi ở, Hỗ trợ and Tài khoản, in that order, from one shared source for the tab bar and the rail. The notification bell SHALL stay in the header at every breakpoint with an unread badge, and `/portal/notifications` SHALL NOT be a tab. The mobile tab bar SHALL show on primary-navigation roots and SHALL be hidden on pushed screens that show a header back control (detail, edit, password and request compose) and, on touch devices, while a text field has focus; the bottom safe-area inset SHALL be kept when it is hidden. Content SHALL be the only scrolling region. Switching between tab roots SHALL be instant; pushed screens SHALL use a short enter transition, and all route motion SHALL respect `prefers-reduced-motion`.

#### Scenario: Safe areas respected
- **WHEN** the portal renders on a device with a notch or home indicator
- **THEN** the header and bottom tab bar are padded by the safe-area insets and no control is obscured

#### Scenario: Bottom tab navigation
- **WHEN** a tenant navigates the portal on a mobile viewport
- **THEN** a fixed bottom tab bar provides primary navigation with ≥44px targets and an active indicator, and no desktop sidebar is shown

#### Scenario: Navigation labels and routes
- **WHEN** the tab bar or the desktop rail renders
- **THEN** its destinations are Trang chủ (`/portal`), Hóa đơn (`/portal/invoices`), Nơi ở (`/portal/room`), Hỗ trợ (`/portal/requests`) and Tài khoản (`/portal/profile`)
- **AND** no label reads `Phòng` or `Yêu cầu` and the routes are unchanged from before the redesign

#### Scenario: Pushed screen or typing hides the tab bar
- **WHEN** a tenant opens a screen with a header back control, or focuses a text field on a touch device
- **THEN** the tab bar is hidden, the home-indicator inset is preserved, and the tab bar returns on a tab root once typing ends

#### Scenario: Tab switches are instant
- **WHEN** a tenant switches between tab roots
- **THEN** the new root appears without a route animation, while pushed screens keep a short enter transition

#### Scenario: Reduced motion respected
- **WHEN** the user prefers reduced motion
- **THEN** route transitions are minimized or disabled

#### Scenario: Appearance follows the tenant's choice
- **WHEN** a tenant opens Tài khoản
- **THEN** a "Giao diện" setting offers "Theo hệ thống", "Sáng" and "Tối", applies the choice immediately and persists it on the device
- **AND** a tenant who never chose follows the operating-system scheme, an earlier explicit light or dark choice is kept, and the header carries no appearance toggle

---

### Requirement: Touch-first interactions
The portal SHALL use touch-first interaction patterns: modals SHALL be bottom sheets rather than centered desktop dialogs; lists SHALL use skeleton loaders instead of spinners and SHALL support pull-to-refresh on the invoices and requests lists; lightweight mutations SHALL use optimistic UI with rollback on error; and no action SHALL depend on hover. Portal feedback SHALL use a portal-scoped toast surface distinct from the internal toast host, and every failed mutation SHALL surface an actionable error.

#### Scenario: Bottom-sheet modal
- **WHEN** a modal is opened in the portal
- **THEN** it presents as a bottom sheet, not a centered desktop dialog

#### Scenario: Pull-to-refresh
- **WHEN** a tenant pulls down on the invoices or requests list
- **THEN** the list refreshes from its first page

#### Scenario: Profile mutation fails
- **WHEN** saving the tenant profile fails
- **THEN** the form remains open and displays the server error through the portal feedback surface

#### Scenario: Optimistic update rolls back on error
- **WHEN** a lightweight mutation fails
- **THEN** the optimistic UI change is rolled back and an error is surfaced

---

### Requirement: Distinct customer-facing identity
The tenant portal SHALL use a customer-facing visual identity distinct from the internal dark operational theme, and SHALL NOT introduce a new component library (it reuses Tailwind, shared `Ui*`/`Portal*` primitives, and `nuxt-svgo`). The identity SHALL be expressed as a named token system scoped to `.portal-shell` with light and dark values (color roles for canvas, surface, surface-muted, title, body, muted, primary/primary-soft with its on-primary label, border for dividers and card edges, `border-control` for inputs, checkboxes and outlined buttons, and positive/warning/danger ink), so portal styling never leaks into the internal dark theme. Every colour token SHALL keep an `-rgb` channel in both themes so `portal.*` Tailwind utilities follow the active theme. The portal SHALL NOT define navy `portal-chrome-*` tokens; header, tab bar, rail and splash SHALL use the surface tokens. The portal SHALL use a single confident primary accent and body-text color meeting WCAG AA contrast on portal surfaces, and `border-control` SHALL keep at least 3:1 against the surfaces it sits on (WCAG 1.4.11; the decorative `border` token is exempt). The portal SHALL NOT introduce a new web font (Inter only), gradients or decorative imagery.

#### Scenario: Portal identity differs from internal theme
- **WHEN** a tenant views the portal
- **THEN** its palette, type, and spacing follow the portal identity rather than the internal dark operational theme

#### Scenario: Tokens are portal-scoped
- **WHEN** portal color and surface styling is applied
- **THEN** it resolves from tokens scoped to `.portal-shell` and does not alter the internal admin theme

#### Scenario: Body text meets contrast
- **WHEN** portal body text renders on a portal surface
- **THEN** its color meets WCAG AA contrast against that surface

#### Scenario: Control borders are identifiable
- **WHEN** a portal input, checkbox or outlined button renders in the light or dark theme
- **THEN** its `border-control` colour keeps at least 3:1 contrast against the surface and canvas it sits on
- **AND** divider and card-edge borders keep using the lighter decorative `border` token

#### Scenario: No navy chrome tokens remain
- **WHEN** portal styles and templates are inspected
- **THEN** no `--portal-chrome-*` token, `portal-chrome` Tailwind colour or navy chrome class is defined or used

---

### Requirement: Consistent portal type scale and spacing rhythm
The portal SHALL apply an explicit, reused type scale (display, title, heading, label, body, caption) and a consistent spacing rhythm, card padding, radius, and elevation across all portal pages and shared components, rather than per-page ad-hoc sizes. Cards SHALL use one standard padding and radius, controls one radius, and no more than two elevation levels.

#### Scenario: Headings follow the type scale
- **WHEN** a portal page renders titles, section headings, and captions
- **THEN** they use the shared type-scale roles rather than arbitrary per-page font sizes

#### Scenario: Consistent card and spacing treatment
- **WHEN** any two portal pages render content cards and sections
- **THEN** they share the same page rhythm, card padding, radius, and elevation

---

### Requirement: Money statement treatment as signature element
The portal SHALL present monetary amounts (invoice balances and totals) with a consistent statement treatment using tabular numerals and a currency unit rendered distinctly from the figure, and the amount SHALL be colored by payment status through one accent mapping (`paid`, `due`, `overdue`). The invoice statement surfaces (home debt card, invoices list, invoice detail) SHALL indicate paid, due, or overdue through the status-colored amount (plus the shared status badge on the list and detail, and the toned due countdown on the home card); cards SHALL NOT carry a decorative status side-stripe.

#### Scenario: Amounts use tabular numerals and unit styling
- **WHEN** a monetary amount is displayed in the portal
- **THEN** it uses tabular numerals with the currency unit styled distinctly from the figure

#### Scenario: Status reflects payment state
- **WHEN** an invoice statement surface renders
- **THEN** the amount color and status badge indicate whether the invoice is paid, due, or overdue
- **AND** the card has no status-colored side-stripe

---

### Requirement: Unified form control and status semantics
Portal text and multiline inputs SHALL use the shared `PortalInput` primitive rather than page-local raw inputs, and invoice and request status badges SHALL derive their color and label from a single status-to-style mapping so equivalent states read consistently (positive for paid/resolved, warning for partial and newly submitted requests, accent-soft for issued and in-progress, danger for overdue, neutral for void).

#### Scenario: Forms use the shared field primitive
- **WHEN** a tenant edits their profile or creates a support request
- **THEN** the form fields render through the shared `PortalInput` primitive with consistent focus and error styling

#### Scenario: Status badges are consistent
- **WHEN** invoice and request statuses are displayed
- **THEN** equivalent states use the same status-to-style mapping for color and semantics

#### Scenario: Unpaid invoice inside its due or grace window is not alarming
- **WHEN** an issued invoice with a balance is not past its `overdueDate`, including inside the grace interval
- **THEN** its badge uses the accent-soft treatment and its amount uses the neutral title colour, never red or amber
- **AND** the due-date label carries the urgency

#### Scenario: Partial, overdue, paid and void keep distinct treatment
- **WHEN** an invoice is partially paid, past `overdueDate` with a balance, paid, or void
- **THEN** the badge is warning, danger, positive or neutral respectively
- **AND** the amount accent is danger for overdue, positive for paid and the neutral title colour otherwise

---

### Requirement: Portal pages consume tenant APIs
The portal SHALL provide overview, paginated invoice list, invoice detail, room/contract, requests, and profile pages, each consuming only the archived `/api/tenant/**` endpoints and never internal endpoints. The invoice list SHALL allow loading all available pages without silently truncating history.

#### Scenario: Invoice pages use tenant API
- **WHEN** the invoices list or detail page loads
- **THEN** it fetches from `/api/tenant/invoices**` and shows only the caller's data

#### Scenario: More invoice history exists
- **WHEN** invoice metadata reports another page
- **THEN** the page shows an accessible load-more action and appends the next page

#### Scenario: Profile edit uses whitelist
- **WHEN** a tenant edits their profile
- **THEN** only whitelisted non-identity fields are submitted and legal identity controls are read-only

#### Scenario: Roommate role is explicit
- **WHEN** the active housing context has `assignmentRole = roommate`
- **THEN** the overview and Nơi ở pages label the caller as “Người ở cùng” and show the primary tenant name without implying ownership of the contract

#### Scenario: Nơi ở section order
- **WHEN** a tenant with an active contract opens Nơi ở
- **THEN** the sections appear in this order: `Thông tin phòng`, `Vai trò`, `Hợp đồng đang hiệu lực`, `Hợp đồng và phụ lục` (primary tenant only), `Liên hệ ban quản lý` (only when published)

---

### Requirement: Complete tenant profile dossier and guarded editing
The portal SHALL present `/portal/profile` as the complete personal dossier for the authenticated tenant with a compact current room/building label. Detailed contract terms and occupancy information SHALL remain on the room page. Self-service editing SHALL use `/portal/profile/edit`, expose only whitelisted fields, submit only normalized changed values, and protect dirty values from accidental navigation.

#### Scenario: Complete personal dossier
- **WHEN** a tenant opens `/portal/profile`
- **THEN** the portal shows the safe own-profile DTO, read-only identity images, and tenant documents, with no internal-notes section
- **AND** missing optional values are identified as not yet updated
- **AND** the compact housing label does not duplicate contract terms or occupancy details

#### Scenario: Account sections follow one order
- **WHEN** a tenant opens Tài khoản
- **THEN** the sections appear in this order: `Thông tin cá nhân`, `Giấy tờ tùy thân`, `Giấy tờ đã tải lên`, `Bảo mật`, `Thông báo`, `Giao diện`, then `Đăng xuất`

#### Scenario: Dedicated self-service edit screen
- **WHEN** a tenant chooses `Chỉnh sửa`
- **THEN** the portal opens `/portal/profile/edit`
- **AND** only contact phone, occupation, emergency contact name and emergency contact phone are editable
- **AND** the update payload contains only normalized changed fields

#### Scenario: Tenant needs an identity correction
- **WHEN** a tenant needs to correct personal/legal data or an identity image
- **THEN** the dossier provides “Yêu cầu chỉnh sửa” through `/portal/requests?intent=profile-correction`
- **AND** identity values are never placed in route queries or localStorage
- **AND** canonical identity has no tenant upload/replace/delete controls

#### Scenario: Tenant opens password security
- **WHEN** a tenant chooses `Đổi mật khẩu` from `/portal/profile`
- **THEN** the portal opens `/portal/profile/password`
- **AND** requires current password, new password, and confirmation

#### Scenario: Unsaved profile changes
- **WHEN** a tenant attempts in-app navigation with unsaved profile changes
- **THEN** a portal bottom sheet offers to continue editing or discard the changes
- **AND** closing the sheet preserves the form

---

### Requirement: Read-only identity and personal documents bound to agreed storage
The portal document UI SHALL consume the archived storage convention and SHALL NOT invent paths or buckets. Canonical identity previews SHALL use `GET /api/tenant/id-images` against the shared private bucket; tenant POST/DELETE are forbidden. Proposed evidence uses a private support request attachment and never writes canonical slots. Free-form documents SHALL use `GET/POST /api/tenant/documents` and `DELETE /api/tenant/documents/[id]` against the `tenant-documents` bucket. Opening a personal document SHALL request a fresh authorized URL from `GET /api/tenant/documents/[id]/download`, with per-file loading/error/retry states. The UI SHALL render only server-returned short-lived signed URLs and SHALL rely on the server for path/bucket selection and mime/size validation.

#### Scenario: Evidence pending manual handling
- **WHEN** a tenant supplies evidence for an identity correction
- **THEN** the request keeps one private image/PDF up to 5 MB and explains that the profile has not changed
- **AND** absence of active housing context has actionable contact-management guidance, not a falsely routed request

#### Scenario: Free-form document upload
- **WHEN** a tenant uploads a document
- **THEN** the UI calls `POST /api/tenant/documents` and lists the saved metadata
- **AND** optional signing failure explains that the file was saved and offers access retry without repeating the upload

#### Scenario: Upload UX on flaky network
- **WHEN** a tenant uploads on a flaky mobile network
- **THEN** the UI shows progress, surfaces mime/size errors before upload, and offers an explicit retry after failure without silently repeating a non-idempotent POST

#### Scenario: Identity image retrieval fails
- **WHEN** the image endpoint fails or an ephemeral preview expires
- **THEN** the UI shows a retrieval/retry state instead of claiming that the tenant has no identity image

#### Scenario: Signed URLs are not persisted client-side
- **WHEN** the portal renders a signed URL for an identity image or document
- **THEN** the URL is treated as ephemeral and is not written to the service-worker cache

---

### Requirement: Tenant financial overview
The Hóa đơn page SHALL summarize recent invoice activity from the invoices already loaded and explicitly label that scope with the caption `Theo N hóa đơn đã tải, tối đa 6 tháng` (N is the number of loaded invoices). The home SHALL show only a compact glance of the same overview (see the home requirement), never the average or paid ratio. It SHALL exclude drafts and void invoices, group all loaded valid invoices in the same billing month into one bar, and show at most the six newest distinct months in chronological order. Average monthly value SHALL divide by displayed month count, not invoice count; paid ratio SHALL use those same displayed invoices and remain bounded from 0 to 100 percent. This chart SHALL NOT supply the complete outstanding-debt figure.

#### Scenario: Tenant has enough invoice history
- **WHEN** the loaded valid invoices cover at least two distinct months
- **THEN** the Hóa đơn page displays up to the six newest loaded billing months in chronological order beneath the invoice groups
- **AND** the chart displays each period’s total invoice value as one vertical bar
- **AND** the page displays average monthly invoice value and the paid ratio
- **AND** the caption states how many loaded invoices the chart covers
- **AND** chart colors resolve from the active portal theme
- **AND** chart animation is disabled when the tenant prefers reduced motion

#### Scenario: Tenant has insufficient invoice history
- **WHEN** the loaded valid invoices cover fewer than two distinct months
- **THEN** the financial overview is not displayed

#### Scenario: Multiple invoices share a month
- **WHEN** two valid loaded invoices belong to the same billing month
- **THEN** their amounts are added into one monthly bar and that month counts once in the average

#### Scenario: Home carries only a spending glance
- **WHEN** a tenant opens the portal home and the loaded valid invoices cover at least two distinct months
- **THEN** the home shows `Chi phí gần đây` with the newest month's total, compared with the average of the earlier displayed months when there are at least two of them (otherwise with the previous month's total, never a percentage over a single month), an axis-free bar sparkline with the newest month accented, the loaded-invoice scope caption and a link to Hóa đơn
- **AND** no average, paid ratio, tooltip or axis is rendered there, and with fewer than two months the glance is omitted

---

### Requirement: Action-first portal home
The portal home SHALL open with a greeting (today's weekday and date by the Vietnam clock, then the time-of-day greeting with the tenant's given name, the last word of the full name, and one residence line `Phòng <room> · <building>` linking to Nơi ở (a roommate's link also names the contract holder; without active housing a plain non-interactive line; a contract ending within 60 days adds a `Hợp đồng còn N ngày` tag)), then show the server-owned complete-scope `financialSummary` as the first content region: a tinted invoice card with the month (one payable invoice) or the outstanding count, the outstanding amount, the next due date with a whole-day countdown toned by urgency (`còn N ngày`, `đến hạn hôm nay`, `đã qua hạn N ngày` in grace, `quá hạn N ngày` after it), the overdue amount/count when several invoices are payable, a meter of the issue → due window toned like the countdown, and one primary `Thanh toán ngay` action. Overdue obligations SHALL precede other debt, with earlier known due dates first. The home SHALL then show, in order, `Hỗ trợ nhanh` shortcuts, `Hoạt động gần đây`, the spending glance, and device-notification opt-in: actions first, then what changed, then reference information, so opt-in follows the money regions rather than interrupting them. Residence details beyond the greeting line (role, term, status) live on Nơi ở, not in a separate home card. On the first visit of a session the home regions enter with one short staggered rise and the meters fill once; returning to the tab or reduced motion shows the settled page. A bootstrap failure SHALL replace content with an explicit retry state instead of being rendered as empty business data. The home SHALL NOT show room photos, request categories or other data the platform does not store.

#### Scenario: An older obligation remains unpaid
- **WHEN** an older authorized invoice has payable debt, even beyond the loaded page or while the latest invoice is paid
- **THEN** the complete debt region still shows its amount and exposes the server-selected invoice action
- **AND** dates and any grace/overdue explanation use the stored schedule

#### Scenario: No payable obligation remains
- **WHEN** the server reports no outstanding invoices
- **THEN** the debt region shows that state without a payment action

#### Scenario: Recent activity
- **WHEN** the home renders `Hoạt động gần đây`
- **THEN** it lists open support requests first (when any) and the three newest notifications with a Vietnam-clock time (`Hôm nay`, `Hôm qua` or the date) and an unread marker, each linking to its destination, plus `Xem tất cả` to the inbox
- **AND** it refreshes when the shell's notification revision changes or the home is pulled to refresh
- **AND** an empty history shows an explanation and a failed first load shows `Thử lại`, without hiding the rest of the home

#### Scenario: Bootstrap fails
- **WHEN** the portal bootstrap request fails
- **THEN** the home shows a failure explanation and `Thử lại`
- **AND** it does not claim that the tenant has no contract or invoices

#### Scenario: One payable invoice opens directly
- **WHEN** the complete-scope summary has exactly one payable invoice
- **THEN** `Thanh toán ngay` opens that invoice's detail, where the transfer instructions are

#### Scenario: Several payable invoices open the list
- **WHEN** the complete-scope summary has more than one payable invoice
- **THEN** `Thanh toán ngay` opens `/portal/invoices?view=outstanding`, which scrolls to the `Cần thanh toán` group

#### Scenario: Open requests stay visible
- **WHEN** the tenant has open support requests (`new` or `in_progress`, counted from the request list `status=open` total)
- **THEN** the `Yêu cầu của tôi` tile shows the count as a badge and `Hoạt động gần đây` leads with an `N yêu cầu đang được xử lý` row linking to Hỗ trợ
- **AND** with no open request neither the badge nor the row is rendered; unread notifications stay on the header bell

#### Scenario: Report an issue shortcut
- **WHEN** a tenant opens the home
- **THEN** a `Báo sự cố` tile in `Hỗ trợ nhanh` opens `/portal/requests?compose=1`

#### Scenario: Contact management shortcut only when published
- **WHEN** the housing contract carries a published `managementContact`
- **THEN** the home offers a `tel:` shortcut and a Zalo shortcut only for the numbers that exist
- **AND** when no number is published no contact shortcut, placeholder or disabled control is shown

#### Scenario: No duplicate navigation cards
- **WHEN** the home renders `Hỗ trợ nhanh`
- **THEN** it adds no tiles for destinations already in the primary navigation (invoices, residence, profile); the greeting's residence line is the only home link to Nơi ở and the spending glance the only one to Hóa đơn besides the debt action
- **AND** the shortcuts share one row equally (a row of buttons for two shortcuts, stacked tiles when call or Zalo is published), so fewer published contact channels never leave empty grid cells

---

### Requirement: Building management contact in the portal
The housing contract DTO SHALL carry `managementContact: { phone, zalo } | null`, populated only from the building's published `management_contact_phone`/`management_contact_zalo` and null when neither is set; no other building data is added. The portal SHALL show tap-to-call (`tel:`) and Zalo (`https://zalo.me/<number>`, new tab) actions only for the numbers that exist: on the home shortcuts, on Nơi ở under "Liên hệ ban quản lý", when an invoice of the current contract lacks a payment snapshot, and when an invoice notification can no longer be opened. Owners and assigned managers edit the numbers in the building settings ("Liên hệ cho người thuê").

#### Scenario: Management published a contact
- **WHEN** the tenant's building has a phone and/or Zalo number
- **THEN** Nơi ở shows a "Gọi ban quản lý" and/or "Nhắn Zalo" action with the grouped number, each at least 44 px tall

#### Scenario: No contact is published
- **WHEN** neither number is set
- **THEN** no contact block, empty heading or placeholder is shown and dead-end copy keeps pointing to a request where possible

#### Scenario: Invoice from another contract
- **WHEN** an invoice without a payment snapshot belongs to an earlier contract
- **THEN** the current building's contact is not offered for it

---

### Requirement: Tenant invoice transfer instructions
The portal invoice detail SHALL present transfer instructions as text only, from the immutable invoice payment-profile snapshot. The portal SHALL NOT render a payment QR image, offer a QR save, share or download action, or show a QR-unavailable notice, and SHALL NOT introduce VietQR text, a payment gateway or an online-payment call to action; the QR remains on the admin invoice, print and email surfaces. Outstanding invoices SHALL make payment instructions prominent and copyable; paid invoices SHALL retain the snapshot as secondary read-only history; void invoices SHALL hide payment instructions. The UI SHALL never replace a missing historical snapshot with the current building profile.

#### Scenario: Outstanding invoice has a payment snapshot
- **WHEN** an issued, partial, or overdue invoice has a positive balance and a valid payment-profile snapshot
- **THEN** transfer instructions appear directly after the invoice summary (the remaining amount is the largest element) and before charge details
- **AND** they show the amount to transfer, bank name, account holder, account number and transfer content as text, with copy actions for the amount (digits only), account number and transfer content
- **AND** no QR image or QR save, share or download control is rendered, even when the snapshot carries a QR asset

#### Scenario: Transfer text is copied
- **WHEN** the tenant copies the amount, account number or transfer content
- **THEN** the copy control shows an inline confirmation and a polite screen-reader status names the copied value
- **AND** clipboard failure produces an actionable error message through the portal feedback surface

#### Scenario: Paid invoice has a payment snapshot
- **WHEN** a paid invoice has a valid payment-profile snapshot
- **THEN** the snapshot appears after charge details and payment history as secondary historical information
- **AND** copy controls are omitted to avoid prompting a duplicate transfer

#### Scenario: Voided invoice
- **WHEN** an invoice is void
- **THEN** transfer instructions are absent
- **AND** the stored void reason is shown when available

#### Scenario: Payment snapshot is unavailable
- **WHEN** an active invoice has no valid payment-profile snapshot
- **THEN** the portal directs the tenant to contact management, using the published `managementContact` only when the invoice belongs to the current contract
- **AND** current building payment data is not displayed as a replacement

#### Scenario: Tenant checks whether a payment was recorded
- **WHEN** a tenant chooses `Kiểm tra thanh toán` on an outstanding invoice
- **THEN** the portal refreshes that invoice and reports the time of the check, and confirms when management has recorded full payment
- **AND** the action changes no invoice, payment or balance state

#### Scenario: Tenant wants a transfer checked
- **WHEN** a tenant follows the invoice's `Yêu cầu đối chiếu` action
- **THEN** the portal opens `/portal/requests?intent=payment-report&invoiceId=<invoiceId>` and loads an authorized invoice reference with neutral reconciliation copy
- **AND** the draft/detail identifies the referenced invoice and original building without trusting route text for authorization
- **AND** it explains that sending evidence does not itself confirm payment or update the balance

---

### Requirement: Grouped invoices
The Hóa đơn page SHALL split invoices into two groups loaded through separate scoped lists: `Cần thanh toán` (every issued, partial or overdue invoice, read through its own list of up to 100 per page so it never depends on history pagination) and `Lịch sử` (paid and void invoices, 20 per page with an accessible load-more action). Each group SHALL show its own loading, empty and load-more states so one pending list never shows the other's empty copy. Each row SHALL show the billing period, invoice code, due date, total and paid context, the primary amount and a status badge, and the whole row SHALL be one navigation target. The spending chart (see the financial overview requirement) SHALL sit beneath the groups.

#### Scenario: An old unpaid invoice is outside the first history page
- **WHEN** an unpaid invoice is older than the newest loaded history rows
- **THEN** it still appears in `Cần thanh toán` without loading further pages

#### Scenario: Outstanding view requested from home
- **WHEN** a tenant opens `/portal/invoices?view=outstanding`
- **THEN** the page scrolls to the `Cần thanh toán` group once rows are loaded

#### Scenario: A group is empty
- **WHEN** a settled group has no invoices
- **THEN** the group shows its own empty copy (`Không có hóa đơn cần thanh toán.` or `Chưa có hóa đơn đã thanh toán hoặc đã hủy.`)

#### Scenario: More history exists
- **WHEN** the history list reports another page
- **THEN** `Tải thêm hóa đơn` appends the next page without replacing loaded rows

---

### Requirement: Tenant invoice statement ledger
The portal invoice history SHALL present invoices as a year-grouped statement ledger sorted by billing period from newest to oldest regardless of tenant API return order. Invoice detail SHALL use a document-like hierarchy with one primary amount and a bounded, accessible payment-progress indicator, and on large viewports (lg and up) SHALL lay out the amount and transfer instructions in one column and charges, payment history and notes in a second. These presentation changes SHALL preserve the existing outstanding-payment, paid-history, and void-state ordering.

#### Scenario: Invoice history has multiple years
- **WHEN** the tenant invoice API returns invoices spanning multiple years
- **THEN** the portal sorts rows by `periodYear` descending and then `periodMonth` descending before grouping by year
- **AND** invoices in the same billing period retain their original relative order
- **AND** each row shows the billing month, invoice code, locally formatted due date when available, total and paid context, primary amount, and status
- **AND** the entire row exposes one navigation target to its invoice detail

#### Scenario: Invoice detail shows payment progress
- **WHEN** a tenant opens an invoice detail
- **THEN** the summary shows one primary amount
- **AND** payment progress is computed from paid amount divided by total amount and bounded from 0 to 100 percent
- **AND** the progress indicator exposes its current value to assistive technology

#### Scenario: Statement detail preserves payment-state ordering
- **WHEN** an outstanding, paid, or void invoice detail renders
- **THEN** outstanding transfer instructions remain before charge details
- **AND** paid payment history remains after charge details
- **AND** void invoices do not render transfer instructions

#### Scenario: Recorded payment history is available
- **WHEN** invoice detail includes recorded payments
- **THEN** the portal shows date, amount and a user-facing method/source label, distinguishing deposit or credit allocations from cash payments
- **AND** no tenant control records, changes or deletes a payment

#### Scenario: Utility charge includes issued meter evidence
- **WHEN** an electricity or water charge contains a usable reading snapshot
- **THEN** the portal shows available opening/closing readings and billable usage with units, identifies adjusted usage, and leaves missing values unavailable
- **AND** current meter readings are not presented as historical evidence

### Requirement: Grouped support requests
The Hỗ trợ page SHALL offer one primary `Tạo yêu cầu` action (no separate header button) and SHALL list requests in two server-filtered, independently paginated groups: `Đang xử lý` (`new`, `in_progress`) and `Đã giải quyết` (`resolved`). The open group SHALL always render with its own empty copy; the resolved group SHALL render only when it has requests or failed to load. Each group SHALL have its own loading, error and load-more states.

#### Scenario: Tenant has open and resolved requests
- **WHEN** a tenant opens Hỗ trợ
- **THEN** open requests appear under `Đang xử lý` and resolved ones under `Đã giải quyết`, each loaded through its own filtered list

#### Scenario: No open request
- **WHEN** the tenant has no open request
- **THEN** `Đang xử lý` shows `Không có yêu cầu đang xử lý.` and the resolved group is hidden unless it has requests

#### Scenario: Create from the single action
- **WHEN** a tenant chooses `Tạo yêu cầu`
- **THEN** the compose screen opens at `/portal/requests?compose=1` with a header back control

---

### Requirement: Primary contract files and complete support detail
The room page SHALL expose issued/signed official documents only for the current primary tenant. Roommates SHALL retain the shared terms summary without full legal-document controls. The request timeline SHALL support pagination and full detail with description, current public staff reply and response time, attachment availability and a detail refresh action. Request drafts SHALL stay in component memory only (never `localStorage`, route queries or any cache), survive a failed submit and warn before unsaved in-app navigation; a full page reload discards them.

#### Scenario: Primary tenant opens an official document
- **WHEN** a current primary tenant chooses an available official document
- **THEN** the portal requests a newly authorized short-lived download URL and reports failure without substituting another contract's file

#### Scenario: Full request has an expired attachment link
- **WHEN** the tenant opens or refreshes a request
- **THEN** detail is fetched through the self-scoped endpoint and can renew attachment access while preserving the text if signing is unavailable

### Requirement: Session-isolated private state
Portal async-data keys SHALL include the authenticated account identity. Account changes and logout SHALL clear portal private data; pagination, mutation generations, pending upload progress and local drafts SHALL not cross accounts. Responses from invalidated work SHALL not mutate the next account's state or trigger a stale success. Explicit refresh SHALL reset paginated history and invalidate older operations where applicable. Signed URLs and private drafts SHALL not be persisted in browser storage or service-worker caches.

#### Scenario: Account switches while a response is pending
- **WHEN** tenant A starts a profile save, upload, delete or list read and the active account changes to B
- **THEN** late A data/errors/progress do not overwrite B's state and cannot produce A's successful result in B's flow

#### Scenario: Same account returns after another session
- **WHEN** the actor changes A→B→A while A's original work is still pending
- **THEN** the original operation remains invalidated rather than becoming current solely because the account ID matches again

### Requirement: Tenant invoice grace explanation
Tenant invoice detail and latest-outstanding surfaces SHALL display the invoice due date as the payment obligation date and SHALL explain an active grace interval without introducing a new invoice status.

#### Scenario: Invoice is within grace
- **WHEN** today is after `dueDate`, on or before `overdueDate`, and the invoice has a positive balance
- **THEN** the portal displays “Đang trong thời gian gia hạn đến …” using the Vietnamese-formatted overdue date

#### Scenario: Grace has ended
- **WHEN** today is after `overdueDate`
- **THEN** the portal uses the existing overdue status treatment and does not describe the invoice as still in grace

#### Scenario: Part-paid debt passes grace
- **WHEN** a partial invoice retains a positive balance after its overdue date
- **THEN** the home debt card, invoice list and detail use the derived overdue accent (and the badge where one is shown)
- **AND** paid, remaining and total amounts remain unchanged, with no write to its stored financial status

#### Scenario: Legacy due date is missing
- **WHEN** an invoice has no due date
- **THEN** detail surfaces display “Chưa có hạn thanh toán” instead of a synthetic four-day fallback

Restricted edit and staff-intake implementation: [change record](../history/2026-11-10-restrict-tenant-portal-profile-edits/index.md). No historical identity image is retroactively labelled verified.
