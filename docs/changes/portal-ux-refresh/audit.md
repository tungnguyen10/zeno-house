---
type: Verification Record
title: "Tenant portal UI/UX audit 2026-11-30"
status: draft
tags: [tenant, portal, ui, ux, audit]
---

# Tenant Portal UI/UX Audit (read-only)

Date: 2026-11-30 · Method: source-only review (no runtime/browser available). Contrast ratios computed from the declared hex tokens (WCAG 2.x formula). Line numbers refer to the current working tree.

Authority applied (per `.agents/skills/zeno-house/references/ui-polish-workflow.md`): accepted requirements (`docs/capabilities/tenant-portal-ui.md`, `pwa-installability.md`) → design system (`docs/ui-patterns/design-system.md`; portal keeps its independent `--portal-*` theme) → frontend architecture → frontend-design → Hallmark (audit verb; anti-patterns, states, motion) → Web Interface Guidelines (`command.md`) → Emil design-eng (motion/interaction). Items that would change tokens, typography, primitives, status semantics, IA, or accepted requirements are flagged **DS = yes** and collected in §4b.

---

## 1. Current-state summary — what is good (keep)

- **Honest money model.** Home debt comes from the server-owned complete-scope `financialSummary` (not the 20 loaded rows), prioritises overdue → earliest due, and gives one clear CTA "Xem và thanh toán" (`PortalDebtSummary.vue`). Grace copy ("Đang trong thời gian gia hạn đến …"), derived overdue for part-paid debt, and "Chưa có hạn thanh toán" for legacy rows are correct and renter-legible.
- **Payment honesty.** Instructions render only from the immutable invoice snapshot; paid → secondary history without QR/copy; void → hidden with reason; "Bạn đã chuyển khoản?" explains that balances change only after management records payment, with "Kiểm tra thanh toán" + "Yêu cầu đối chiếu". This is exactly right for Vietnamese bank-transfer reality — keep the copy and ordering.
- **Money as signature.** `.portal-money` (tabular-nums, small distinct ₫ unit, status-coloured figure) is a good, specific signature element; keep it as the one memorable device.
- **Scoped token system.** `.portal-shell` light/dark variables, five type roles, two elevation levels, named easing/duration tokens (`--portal-ease-out`, `--portal-motion-*`). The scoping keeps admin and portal apart.
- **Shell fundamentals.** `viewport-fit=cover` + safe-area helpers; tab bar 56 px targets with `aria-current`; header icon buttons 44 px with Vietnamese `aria-label`s; one scrolling region; skip link in `app.vue`; `NuxtRouteAnnouncer`.
- **Robust state coverage.** Almost every data region has skeleton / empty / error + "Thử lại"; load-more is an accessible button with inline error; offline + reconnect banner (`role="status"`), refresh-on-return, no offline mutation replay.
- **Overlay quality.** `PortalBottomSheet` has dialog naming, focus trap, Escape, `inert` background, focus restore, keyboard-aware `visualViewport` sizing, `overscroll-contain`.
- **Form safety.** Unsaved-change guards with bottom-sheet confirm, `beforeunload`, PWA work guard; update prompt explains *why* it can’t update yet.
- **Reduced motion** is handled nearly everywhere (`motion-reduce:` utilities, page transitions, splash, chart animation via theme).
- **Push opt-in** is user-initiated with honest lock-screen privacy copy; every push state keeps the in-app inbox reachable.

---

## 2. Findings

Severity: **High** = blocks/endangers the renter's core task or fails an accepted requirement (e.g., AA); **Med** = noticeable friction, inconsistency, or a11y gap; **Low** = polish.

| ID | Surface | File:line | Sev | Problem | Recommendation | DS? |
|---|---|---|---|---|---|---|
| F01 | Global colour (light) | `app/assets/scss/main.scss:280` | High | Light-theme accent `#0d9488` fails WCAG AA for text: primary button label `#f8fafc` on accent 3.58:1; links "Xem tất cả"/"Xem chi tiết"/"Yêu cầu chỉnh sửa" 3.74:1; `partial`/`in_progress` badges and roommate chip on accent-soft 3.57:1; unread badge 3.58:1. Spec requires AA on portal surfaces. | Darken light `--portal-accent` to ≈`#0f766e` (5.47:1 on white, 5.23:1 on accent-soft) and hover to ≈`#115e59`; keep dark values (all ≥6:1). | yes |
| F02 | Focus (all) | `main.scss:517`; `PortalInput.vue:67`; `invoices/index.vue:94` | High | Focus ring is accent at 40 % alpha → ≈1.6:1 on white, ≈2.5:1 on dark surface; inputs use 20 % alpha; invoice rows use admin `ring-cyan` (#00E5FF, 1.54:1 on white). Keyboard/switch users on desktop/tablet can't reliably see focus (Hallmark: ≥3:1). | Use a solid 2 px `var(--portal-accent)` ring + 2 px offset in both themes; replace `ring-cyan` with the portal ring. | no |
| F03 | Invoices list/detail typography | `invoices/index.vue:42,100`; `invoices/[id].vue:123` | High | Class `portal-type-title` is **not defined** anywhere. The ledger h1, the month numeral column ("05") and the detail title "Kỳ 05/2026" render as unstyled 16 px/400 body text — the statement hierarchy collapses. | Map to an existing role (`portal-type-heading` for titles; `portal-type-display`-sized numeral or `text-xl font-semibold` for the month column). Only add a new "title" role via DS decision (D11). | no |
| F04 | Contrast via opacity | `invoices/index.vue:99,111,161`; `invoices/[id].vue:247,258`; `notifications/index.vue:184` | High | `text-body` + `opacity-60/70` in light = ≈2.9:1 / ≈3.5:1. Affects meaningful data: "Tổng … · Đã trả …" per invoice and `quantity × unit price` on charge lines (how renters verify electricity/water). | Use `--portal-muted` (4.55:1+) without opacity; never dim data rows. | no |
| F05 | Token architecture | `tailwind.config.ts:73-81`; `main.scss:466-540` | Med | Portal status colours are hard-coded hex in Tailwind (#32D74B/#FFB539/#FF453A) and the "dark-theme bridge" only remaps exact class strings. Any non-bridged variant ignores the theme: card status stripes are amber `#FFB539` while due amounts are orange `#c2410c`; `bg-border-light/50` skeletons (`PortalSpendingChart.vue:108`, `PortalPaymentRing.vue:74`) are a pale grey block in dark; `bg-error text-white` danger button uses admin red. Every new utility risks silent theme drift. | Point `portal.*` Tailwind colours at CSS-variable channels (`rgb(var(--portal-x-rgb) / <alpha-value>)`) and retire light-alias bridge selectors incrementally. | yes |
| F06 | Theme bootstrap | `usePortalTheme.ts:6,36`; `layouts/tenant.vue:41` | Med | SSR always renders `data-theme="dark"` (`systemPrefersDark` defaults true); light-OS or explicit-light users get a dark first paint, then a full-shell repaint after mount. Dashboard has a pre-paint bootstrap script; portal does not. | Add a portal theme pre-paint script/cookie (same approach as `DASHBOARD_THEME_BOOTSTRAP_SCRIPT`). | no |
| F07 | Installed-app chrome | `nuxt.config.ts:130,201` | Med | `<meta theme-color>` is `#ffffff`, manifest `theme_color` is `#0b59db` (brand blue not used in the portal) while the portal header is `#1e3a5f`/`#102a46`. Status bar and Android task switcher mismatch the app. No `color-scheme` set. | Media-qualified `theme-color` per theme matching portal chrome; update on toggle; set `color-scheme` on `.portal-shell`. | yes |
| F08 | Header | `PortalHeader.vue:45-53` | Low | A rarely-used light/dark toggle occupies a 44 px slot on every page beside the bell and teleported page actions; at 320 px the title truncates hard (e.g., Requests: logo + title + bell + theme + "Mới"). The composable supports `system` but UI can't return to it. | Move to Tài khoản as a 3-way "Theo hệ thống / Sáng / Tối" setting. | yes (minor IA) |
| F09 | Heading structure | `PortalHeader.vue:41` + `invoices/index.vue:42`, `[id].vue:123`, `profile/password.vue:90`; `room.vue:67,97,142`; `requests.vue:349,376` | Med | Two `<h1>`s on several pages; room section titles are `<p>`; request form jumps to `<h3>` with no `<h2>`. Screen-reader heading navigation is unreliable. | Header title is the only h1; page sections h2, sub-sections h3; convert styled `<p>` titles to headings. | no |
| F10 | Route motion | `main.scss:558-582`; every portal page `pageTransition: { mode: 'out-in' }` | Med | Tab switches (the most frequent action) run leave 220 ms **then** enter 220 ms (+ data), sliding left regardless of direction. Emil/Hallmark: high-frequency navigation should not animate; out-in doubles perceived latency. | No transition (or ≤120 ms opacity cross-fade, not out-in) between tab roots; keep a short directional slide only for push/pop to detail pages. | no |
| F11 | Launch splash | `layouts/tenant.vue:19-24,63`; `PortalSplash.vue:23` | Med | Splash is rendered into SSR HTML and stays ≥300 ms after mount even when SSR data is ready, hiding already-painted content on every full load/refresh; the 480 ms mark animation is cut off; removal is a hard cut. | Show only on cold standalone launch while bootstrap is pending; 150 ms fade-out; never block SSR-ready content. | yes (spec: 300 ms minimum) |
| F12 | Touch hover | `PortalCard.vue:26`; `PortalButton.vue:47-51`; `invoices/index.vue:94`; `notifications/index.vue:145`; `profile/index.vue:185,292` | Low | `hover:bg-*` not gated by `(hover: hover)` → sticky tint after tap on iOS (TabBar already gates correctly). | Use `[@media(hover:hover)]:hover:` consistently. | no |
| F13 | Tap feel | `main.scss:188` (`.portal-shell`) | Low | No `touch-action: manipulation` or `-webkit-tap-highlight-color`; iOS grey tap flash stacks on custom `active:` states. | Set both on `.portal-shell` interactive elements. | no |
| F14 | Navigation semantics | `PortalCard.vue:35`; `portal/index.vue:79-83,169-173`; `invoices/index.vue:89-95`; `requests.vue:284` | Med | Navigation is `<button>` + `navigateTo`: no prefetch, no long-press/open-in-tab, block content (`<p>`, `<div>`, `<dl>`) inside a button so the whole card is read as one long button name. Request cards override with `aria-label` that hides status and "Ban quản lý đã phản hồi". | Give `PortalCard` a `to` prop rendering `NuxtLink`; rows that open a sheet stay buttons but drop the `aria-label` override (use `aria-describedby`). | no |
| F15 | Toasts | `PortalToastHost.vue:27,41`; `usePortalToast.ts:12` | Med | Errors auto-dismiss after 3.5 s like successes; nested live regions (container `aria-live` + item `role="status"`); errors not `role="alert"`; copy actions show inline ✓ **and** a toast (double feedback, Hallmark "celebratory toast"). | Errors persist until dismissed (or ≥8 s) with `role="alert"`; silent success for copy (inline ✓ + polite text). | no |
| F16 | Skeleton a11y | `PortalSkeleton.vue:21-22` | Low | Every skeleton is `role="status" aria-label="Đang tải"`; lists render 4–6 → repeated announcements. | `aria-hidden` skeletons; one `aria-busy`/status per region. | no |
| F17 | Empty state | `PortalEmptyState.vue:33-39` | Low | Default generic `IconLayers` tile; title uses raw `text-base` instead of a type role. | Context icon or none; `portal-type-heading`. | no |
| F18 | Hallmark "icon-tile" | `portal/index.vue:106`; `PortalInvoicePaymentInstructions.vue:57-62`; `profile/index.vue:140,177,187,208,223`; `PortalProfileDossier.vue:113,131,146,172,198,234`; `PortalPushOptIn.vue:45` | Med | ~20 decorative `size-10 rounded-xl bg-smoke-blue text-theme` tiles and heading icons make every surface look alike and spend the accent on decoration instead of action. | Keep icons only where they disambiguate (notification kind, document rows); remove decorative tiles/heading icons. | no |
| F19 | Tab bar density | `PortalTabBar.vue:26` | Low | `py-[15px]` + 56 px items + border ≈ 88 px before safe-area — tall for a 5-tab bar; arbitrary px values outside the spacing rhythm. | ≈8 px vertical padding (bar ≈72 px + inset). | no |
| F20 | Chrome on forms | `layouts/tenant.vue:55`; `profile/edit.vue:172` | Med | Tab bar stays on push/form routes (invoice detail, edit, password, compose). With the keyboard open the visible area holds header + tab bar + sticky save bar; `edit.vue` adds `portal-safe-bottom` inside `main`, doubling the inset above the tab bar. | Hide tab bar when `chrome.back` is set or a form is focused; drop the inner safe-area padding. | yes (chrome/IA) |
| F21 | Home hierarchy | `pages/portal/index.vue:76-147` vs `149-155` | High | The first screen is a ~200 px room "keycard" (building, "Nơi ở hiện tại", room, rent, contract end, greeting, name). After header (~64 px+inset) and tab bar (~88 px), "Tôi còn nợ bao nhiêu / hạn khi nào / trả thế nào" starts near or below the fold on 667 px phones. Accepted spec makes the room the primary identity surface. | Compress identity to one line ("Phòng A101 · Toà X · Chào buổi tối, An") and lead with the debt card; or keep order but halve the keycard (drop rent/contract-end, which live on Phòng). | yes (accepted requirement) |
| F22 | Home greeting | `pages/portal/index.vue:42-48` | Med | `new Date().getHours()` runs on the server (UTC) and client (VN) → wrong greeting in SSR and a hydration text flip (e.g., 20:00 VN SSR says "Chào buổi trưa"). | Compute hour in `Asia/Ho_Chi_Minh` and/or render client-only. | no |
| F23 | Debt figure | `PortalDebtSummary.vue:18` | Low | Hero outstanding amount is `text-title`; spec says amounts are coloured by status (overdue line is red, figure is not). | Apply `portal-money--due/overdue` to the figure. | no |
| F24 | Push opt-in placement | `pages/portal/index.vue:157-159` | Low | Opt-in card sits between debt and recent invoices, interrupting the money flow on every visit until snoozed. | Move below history/chart. | no |
| F25 | Chart accessibility | `PortalSpendingChart.vue:95,98-104` | Med | Canvas is `aria-hidden`; the sr-only summary only states the month range, not amounts; single-series legend is redundant. | sr-only `<table>` month → total; remove legend. | no |
| F26 | Chart fallback (dark) | `PortalSpendingChart.vue:108`; `PortalPaymentRing.vue:74` | Low | Raw `bg-border-light/50` → light block flashing on dark canvas. `PortalPaymentRing` is unused outside the dev showcase and builds Tailwind classes dynamically (`h-${n}`), which purge drops. | Use `bg-smoke-card`; delete or fix the ring. | no |
| F27 | Money formatting mix | `utils/format/currency.ts:1-34`; `portal/index.vue:182-183,203-204` | Low | Three money styles side by side: "1.200.000 ₫" (Intl), figure + small unit, and compact "1,2 tr ₫"/"5 N". | One rule: figure+unit for primary amounts, Intl full form in prose; avoid "tr ₫". | no |
| F28 | Ledger header | `invoices/index.vue:40-48` | Low | Eyebrow "Sao kê" + h1 duplicating the header + system copy "Đã tải 5 / 12 hoá đơn, mới nhất trước" + refresh button = four lines before the first invoice (Hallmark eyebrow tell). | Drop eyebrow/h1; one caption ("12 hoá đơn") with inline refresh. | no |
| F29 | Invoice detail amounts | `invoices/[id].vue:150-203`; `PortalInvoicePaymentInstructions.vue:65-73` | Med | Outstanding amount appears 3× (headline, "Còn lại", "Số tiền cần chuyển"); "Còn lại" is always danger-red even for not-yet-due invoices, contradicting the orange headline. | One primary amount in the summary; "Còn lại" follows status tone; payment card keeps the amount with a copy action (F30). | no |
| F30 | Payment — copy amount | `PortalInvoicePaymentInstructions.vue:69-72` | High | Account number and transfer content are copyable, but the amount — which renters must type into the bank app — is not. Typos here create reconciliation requests. | Add copy button for the amount (digits only, no separators), same pattern as the other two. | no |
| F31 | Payment — QR priority | `PortalInvoicePaymentInstructions.vue:132-151` | Med | QR is 144 px and renders *after* the bank text on mobile; Vietnamese renters mostly pay via VietQR scan-from-gallery, but saving relies on undiscoverable long-press (unreliable in iOS standalone). | On mobile: QR first at ~200 px with an explicit "Lưu mã QR" (download/share) action; text fields below as fallback. | yes (responsive content priority). **Superseded by tenant-portal-redesign-v2 (QR removed from the portal).** |
| F32 | Payment — transfer content legibility | `PortalInvoicePaymentInstructions.vue:112` | Med | The most error-prone value is 12 px mono in accent colour (3.57:1 in light). | 14–16 px, `text-title`, neutral surface, `break-all`. | no |
| F33 | Payment — copy feedback | `PortalInvoicePaymentInstructions.vue:101,122` | Low | `:loading` on a ms-long clipboard write flashes a spinner (Hallmark "spinners that flash"). | No loading state; swap icon to ✓ with polite live text. | no |
| F34 | Invoice detail error | `invoices/[id].vue:100-107` | Low | "Hoá đơn không tồn tại hoặc đã xảy ra lỗi" conflates 404 vs network; no route back to the list. | Distinguish causes; add "Về danh sách hoá đơn". | no |
| F35 | Status stripe | `PortalCard.vue:17-21` | Low | `border-l-[3px]` status stripe is Hallmark's "side-stripe card" tell (critical) — but it is spec-mandated; stripe colours also come from the off-theme hex (F05). | Keep (spec), fix colours via F05; or revisit via D10. | yes |
| F36 | Room headings/status map | `room.vue:17-29,67,97,142`; `PortalContractAmendments.vue:8-16` | Low | Contract and amendment status label/class maps are page-local, outside `PORTAL_STATUS_STYLES`; section titles are `<p>`. | Extend the portal status constant; use headings. | no |
| F37 | Contract end awareness | `room.vue:117-120`; `portal/index.vue:112` | Low | End date shown flat; no "còn N ngày" when renewal is near. | Relative countdown + warning tone when ≤60 days. | no |
| F38 | Document action label | `room.vue:178` | Low | "Mở hợp đồng" also on appendix rows. | "Mở tài liệu" or type-specific label. | no |
| F39 | Amendment diff a11y | `PortalContractAmendments.vue:47-50` | Low | Before/after conveyed only by strikethrough. | sr-only "Trước:"/"Sau:". | no |
| F40 | Request compose navigation | `requests.vue:34,115-118,248-253` | High | Compose is in-page state with `back: null`: no header back; OS/browser back leaves Yêu cầu entirely (via the discard guard) instead of returning to the list; arriving from invoice "Yêu cầu đối chiếu" or profile "Yêu cầu chỉnh sửa" shows no way back except "Hủy" at the bottom. | Represent compose in the URL (e.g., `?compose=1`/existing `intent`) and set `chrome.back` to the list; back closes compose through the guard. | no |
| F41 | Payment-report form | `requests.vue:130-133,213-218` | Med | Prefills a textarea template "Số tiền đã chuyển: \nThời gian chuyển: " that renters must edit in-line on mobile; validation only checks "text changed". | Structured amount (prefilled with balance, numeric keypad) + transfer time + evidence, composed into the description client-side (no API change). | no |
| F42 | Discard confirmations | `requests.vue:451-458`; `profile/edit.vue:182-188`; `profile/password.vue:157-162` | Med | Three different patterns: destructive "Bỏ bản nháp"/"Bỏ thay đổi" is primary teal in two, secondary in the third; row vs stacked; order differs. Muscle memory can't form; destructive looks like the safe default. | One pattern: "Tiếp tục chỉnh sửa" primary, discard danger-tone secondary, same order everywhere. | no |
| F43 | Dead-end contact copy | `requests.vue:330-336`; `PortalInvoicePaymentInstructions.vue:161-163`; `notifications/[id].vue:107-110` | Med | "Vui lòng liên hệ trực tiếp ban quản lý" (missing period) / "Liên hệ quản lý" — but no phone/Zalo for management exists anywhere in the portal. | Surface building management contact (tap-to-call/Zalo) on Phòng and in these states. | yes (data/API + IA) |
| F44 | Requests list pattern | `requests.vue:283-297` | Low | 1/2/3-column card grid with 6 stacked lines + "Xem chi tiết", unlike divided list rows used for invoices/notifications/documents. | Use the same list-row pattern; lead with status and "Đã phản hồi". | no |
| F45 | Form error focus | `requests.vue:213-219`; `profile/edit.vue:88-93`; `profile/password.vue:62-64`; `PortalInput.vue:133-141` | Low | On submit, errors render but focus stays on the button; each field's error is `role="alert"` so several fire at once; required fields have no visual marker; password page lacks hidden `username` for password managers. | Focus first invalid field; single summary alert; mark required; add hidden `autocomplete="username"`. | no |
| F46 | Timezone in shared formatters | `utils/format/time.ts:1-16`; used by `notifications/index.vue:41-43`, `notifications/[id].vue:18-22`, `invoices/**`, `room.vue` | Med | `formatViDate`/`formatTimeHHmm` don't pin `Asia/Ho_Chi_Minh`; SSR (UTC) renders notification times 7 h off, then the client patches (visible flip); dates near midnight can be wrong. `requests.vue:84-86` does it right. | Pass `timeZone: 'Asia/Ho_Chi_Minh'` in the shared formatters. | no |
| F47 | Inbox scannability | `notifications/index.vue:154-160` | Low | Rows show only title + time; no amount/due or excerpt; no day grouping. | One-line preview ("3.200.000 ₫ · hạn 10/07"), "Hôm nay / Trước đó" groups. | no (may need API field) |
| F48 | Invoice notification CTA | `notifications/[id].vue:80-104` | Low | Shows the snapshot status (not derived overdue) and a generic "Xem hóa đơn". | Derive state via `portalInvoiceState`; CTA "Xem và thanh toán" when outstanding. | no |
| F49 | Push switch (dark) | `PortalPushDeviceSetting.vue:65` | Low | Knob `bg-white` is bridged to `--portal-surface` → dark knob on dark track when off. | Fixed light knob colour. | no |
| F50 | iOS install guide copy | `PortalInstallPrompt.vue:97-101` | Low | Step 1 is a run-on sentence (no period after the Share icon). | Split into two sentences. | no |
| F51 | Update prompt footprint | `PortalUpdatePrompt.vue:41-58` | Low | On non-audited routes a full card with a disabled "Cập nhật" sits over content until "Để sau". | Collapse to a compact pill after first view. | no |
| F52 | Offline shell | `public/offline.html:142-165` | Med | Tenants see the ops-console shell: "ZENO · HỆ VẬN HÀNH", traffic-light dots (Hallmark re-drawn chrome), dark cyan mesh, "Đang chờ kết nối lại..." (three periods) — disconnected from the portal they installed. | Role-neutral shell using portal canvas colours and plain copy; "…". | yes |
| F53 | Profile card-in-card | `PortalProfileDossier.vue:156,182,218,244` | Med | Every field is a bordered `bg-smoke` tile inside a `PortalCard` — design-system "không nested card-trong-card", Hallmark critical. | Divided `dl` rows like Phòng → Điều khoản. | no |
| F54 | Identity split | `PortalProfileDossier.vue:196-230` + `profile/index.vue:138-173` | Med | "Giấy tờ tùy thân" (numbers) and "Ảnh định danh (CCCD)" (images) are separate sections far apart, both with shield icon and both explaining correction. | One identity section: numbers + images + one "Yêu cầu chỉnh sửa". | no |
| F55 | Infinite ping | `PortalProfileDossier.vue:86-93,103-106` | Low | Decorative infinite `animate-ping` "online" dot on the avatar (meaningless to a renter; Hallmark bans non-functional loops); commented-out status chip left in. | Remove both. | no |
| F56 | Identity preview | `PortalIdentityImageSlot.vue:52-59` | Low | CCCD previews can't be opened full-screen to verify; alt is only "Mặt trước". | Tap → full-screen sheet; alt "Ảnh CCCD mặt trước". | no |
| F57 | Documents/logout | `profile/index.vue:326,347-353` | Low | Every delete button says "Xóa tài liệu" (no file name); logout styled as accent action on accent-soft panel. | Include name in label; neutral secondary logout. | no |
| F58 | Login copy for renters | `pages/login.vue:57-61,62-72,117-120` | Med | "Tiếp tục công việc…" is staff copy; "Chưa có tài khoản? Đăng ký" invites self-registration though tenant accounts are operator-provisioned; Google sign-in is the first, most prominent option while tenants receive email + temporary password. | Role-neutral subtitle; tenant hint "Người thuê: dùng tài khoản ban quản lý cấp"; email form first. | yes (shared auth IA) |
| F59 | Auth visual continuity | `layouts/auth.vue:2-9` | Low | Installed tenant app launches on portal-coloured splash, then lands on the dark ops auth with cyan glow blobs (Hallmark aurora/orb tell). | Defer to design-system decision (auth is dark-first). | yes |
| F60 | Login small link | `pages/login.vue:102` | Low | "Quên mật khẩu?" is `text-xs` without a 44 px target. | `min-h-11 inline-flex`. | no |
| F61 | Vietnamese orthography | e.g. `utils/constants/portal-nav.ts:17` "Hoá đơn" vs `invoices/index.vue:159` "Tải thêm hóa đơn"; `utils/constants/portal-status.ts:41` "Đã hủy" vs `portal/index.vue:185` "huỷ"; `room.vue:125` "tòa" vs header "Toà"; `PortalSpendingChart.vue:29`, `PortalPushOptIn.vue:50`, `requests.vue`, notifications use "hóa" | Med | Old/new tone placement mixed on the same screen (invoices list header vs its own load-more button). Reads unedited. | Pick one convention for the portal (e.g., "hóa/hủy/xóa/tòa") and apply everywhere, including toasts and SW notification text. | no |
| F62 | Bottom sheet details | `PortalBottomSheet.vue:190-200` | Low | Drag zone is only ~18 px; dismissal is distance-only (no velocity); an empty `<h2>` renders when only `ariaLabel` is passed; teleports to `body` though the layout provides `#portal-overlay-root`. | Whole header as drag zone, velocity flick; omit empty heading; use overlay root. | no |
| F63 | Ledger skeleton shift | `invoices/index.vue:51-60` | Low | Six 128 px statement skeletons inside padded rows (~160 px each) vs real rows (~110 px) → layout jump on load. | Size skeleton rows to the real row height. | no |
| F64 | Pull-to-refresh feedback | `PortalPullToRefresh.vue:54-70,99` | Low | No completion feedback (visual or SR) after refresh. | Brief "Đã cập nhật" polite status. | no |

**Counts (64 findings):** **High 7** (F01, F02, F03, F04, F21, F30, F40) · **Med 24** (F05, F06, F07, F09, F10, F11, F14, F15, F18, F20, F22, F25, F29, F31, F32, F41, F42, F43, F46, F52, F53, F54, F58, F61) · **Low 33** (all others). DS-decision flagged: 13 findings (F01, F05, F07, F08, F11, F20, F21, F31, F35, F43, F52, F58, F59).

---

## 3. Top 10 opportunities (renter impact ÷ effort)

| Rank | ID(s) | Opportunity | Impact | Effort |
|---|---|---|---|---|
| 1 | F30 | Copy-amount button on payment instructions | Every transfer; fewer wrong amounts and reconciliation requests | XS (reuse existing copy pattern) |
| 2 | F03 | Fix undefined `portal-type-title` on ledger/detail | Restores statement hierarchy on the two most-used money screens | XS |
| 3 | F04 | Remove opacity-dimmed data text | Readable charge breakdown & paid/total context (AA) | XS |
| 4 | F01 | Darken light accent token | AA for every primary button/link/badge in light mode | XS code, needs DS approval |
| 5 | F02 | Solid, visible focus ring; drop admin cyan | Keyboard/switch access everywhere | S |
| 6 | F10 | Stop out-in slide on tab switches | Portal feels ~0.4 s faster on every tab tap | XS |
| 7 | F40 | Request compose in URL + header back | Fixes broken back behaviour in support and payment-report flows | S |
| 8 | F21 | Compact identity, debt-first home | "What do I owe / when / pay" above the fold | S code, needs spec decision |
| 9 | F31 + F32 | QR-first, "Lưu mã QR", legible transfer content | Faster, error-free VietQR payment on the same phone | M |
| 10 | F22 + F46 | Pin VN timezone (greeting, shared formatters) | No wrong times/greeting or hydration flicker | S |

Honourable mentions: F61 orthography sweep (S, trust), F42 one discard pattern (S), F43 management contact (M–L, high trust value; needs data).

---

## 4a. Proposed direction (within the existing independent portal theme)

**"Quiet statement, loud money."** Keep the navy chrome, teal accent, Inter, the five type roles and `.portal-money` signature — no new font, palette, or primitive. Re-spend boldness in one place: the amount owed and how to pay it. Every money screen gets exactly one primary figure (status-coloured, tabular, distinct ₫), and the accent is reserved for actions and focus, not decoration — remove the ~20 decorative icon tiles, eyebrows, the infinite ping, and duplicate h1s so hierarchy comes from type and spacing. Use one list-row grammar (divided rows inside a single card, whole row is the link) across invoices, notifications, requests and documents; one confirmation grammar for discard/delete; one money-format rule. Motion becomes purely functional: sheets and push/pop get short `--portal-ease-out` transforms, tab roots switch instantly, success is silent and errors persist. Fix the AA, focus, timezone and undefined-class defects first; they are cheap and raise the floor on every screen.

## 4b. Changes that need a design-system / product decision

| # | Change | Problem | Recommendation | Benefit | Cost / risk | Safe fallback |
|---|---|---|---|---|---|---|
| D1 | Light `--portal-accent` (F01) | Light-theme accent text/fills fail AA (3.57–3.74:1) — violates accepted "body text meets contrast". | `#0f766e` accent, `#115e59` hover, keep accent-soft; dark unchanged. | AA across buttons, links, badges, unread badge. | Slightly deeper teal; chart/splash/startup images use accent → regenerate if they reference it; visual sign-off. | Keep token, but use `--portal-title` for link text and a darker fill only for `PortalButton` primary. |
| D2 | Tailwind `portal.*` → CSS-var channels; retire light-alias bridge (F05, F26, F35, F49) | Hard-coded hex + class-string bridge → silent theme drift (amber stripes vs orange amounts, light skeletons in dark). | Add `--portal-*-rgb` channels; map `portal.*`, then migrate `bg-white/text-title/…` usages to `portal` names page by page. | One source of truth; opacity variants work in both themes. | Touches many templates; needs visual regression pass in both themes. | Add bridge rules for the specific missing variants only (stripes, `/50` skeletons, switch knob). |
| D3 | Home order: compact identity + debt-first (F21) | Room keycard pushes the debt card toward the fold; spec mandates room as primary identity surface. | One-line identity header; debt card first; room details live on Phòng. | Core renter question answered instantly. | Changes accepted requirement "Action-first portal home"; update capability + tests. | Keep order, shrink keycard to ~96 px (room + building + greeting only). |
| D4 | Hide tab bar on push/form routes (F20) | Keyboard + header + tab bar + sticky save bar leave little room; double safe-area inset. | Hide when `chrome.back` is set or an input is focused. | More usable forms and detail reading. | Changes "fixed bottom tab bar" behaviour in the native-shell requirement; navigation discoverability on detail pages relies on back. | Keep bar, hide only while a text field is focused. |
| D5 | Splash only on cold standalone launch (F11) | ≥300 ms splash over SSR-ready content on every load. | Mount only in `display-mode: standalone` cold start while bootstrap pending; 150 ms fade. | Faster perceived load in browser and on refresh. | Changes PWA capability "minimum brand interval"; startup-image continuity checks. | Keep, but skip when `status === 'success'` at mount and add a fade-out. |
| D6 | Mobile payment priority: QR-first + "Lưu mã QR" (F31) | QR small and below text; save relies on long-press. | QR first (~200 px), explicit save/share; text fields + copy below. | Faster VietQR payments from the same phone. | Responsive content-priority change; signed-URL download must not be cached (already ephemeral). | Keep order; enlarge QR and add "Lưu mã QR" button under it. |
| D7 | Management contact surface (F43) | Several states say "liên hệ ban quản lý" with no contact anywhere. | Expose building management phone/Zalo (tap-to-call) on Phòng and in dead-end states. | Removes dead ends; trust. | Needs DTO/API field + data governance (whose phone, privacy); IA addition. | Copy points to "Tạo yêu cầu" where a request is possible. |
| D8 | Tenant-facing PWA identity: theme-color, offline shell, auth entry (F07, F52, F58, F59) | Installed tenants see brand-blue status bar, ops-console offline page, staff login copy, a register link, dark auth after a portal-coloured splash. | Per-theme `theme-color`; role-neutral offline shell in portal canvas colours; role-neutral login copy, tenant hint instead of "Đăng ký", email first. | Continuous, trustworthy installed-app experience. | Shared across roles (dashboard + portal); auth is dark-first by design-system; product decision on Google sign-in and registration visibility. | Fix copy only (subtitle, "…") and add tenant hint; leave visuals. |
| D9 | Theme setting relocation (F08) | Header toggle wastes a primary slot; no way back to "system". | 3-way setting in Tài khoản; remove header toggle. | Cleaner header; respects OS preference. | Minor IA change; discoverability of theme switch. | Keep toggle, add long-press/menu for "Theo hệ thống". |
| D10 | Status side-stripe (F35) | Hallmark "side-stripe card" tell; colours off-theme. | Keep stripe (spec) with D2 colours, **or** replace with status-coloured amount + badge only. | Less templated look if removed. | Requirement "thin status-coloured accent" must change if removed. | Keep stripe; fix colours via D2. |
| D11 | Optional "title" type role (F03) | Ledger/detail wanted a size between display (28 px) and heading (16 px). | Either map to existing roles (no DS change) or add `portal-type-title` (≈20/28, 600). | Clearer statement hierarchy. | Adds a sixth role to the "explicit, reused type scale". | Map to `portal-type-heading` + numeral `text-xl font-semibold`. |

---

## 5. Trạng thái sau Đợt 1 (30/11/2026)

Ký hiệu: **Xong** = làm theo khuyến nghị; **Fallback** = chỉ làm cột “Safe fallback” của 4b; **Một phần** =
làm phần không cần API/DS, phần còn lại ghi rõ; **Hoãn** = chưa làm, lý do kèm theo. Commit:
`330197e7` (tiền/thanh toán), `1947405b` (truy cập/focus), `3746474a` (điều hướng/chuyển động),
`0c7e6513` (thời gian/chữ), `16d8d2a8` (còn lại). Kiểm tra trình duyệt (1.6) chưa làm.

| ID | Trạng thái | Ghi chú |
|---|---|---|
| F01 | Hoãn | D1 đã duyệt cho Đợt 2; không đổi token `--portal-accent` ở Đợt 1. |
| F02 | Xong | Vòng focus đặc `var(--portal-accent)`, bỏ alpha và `ring-cyan`; có test chặn tái phát. |
| F03 | Fallback | D11: tiêu đề chi tiết/số tháng dùng `text-xl font-semibold`; bỏ h1 trùng ở sổ hóa đơn. |
| F04 | Xong | Bỏ `opacity-*` trên chữ số liệu; dùng `text-body`/`text-portal-muted`. |
| F05 | Fallback | D2: thêm cầu nối cho vệt trạng thái, vòng focus danger, hover có điều kiện; skeleton `/50` đổi sang `bg-smoke-card`. |
| F06 | Xong | Script pre-paint `html[data-portal-theme]`; `data-theme` của shell chỉ gắn sau mount. |
| F07 | Hoãn | D8 (theme-color theo theme) thuộc Đợt 2. |
| F08 | Hoãn | D9 đã duyệt cho Đợt 2 (cài đặt 3 chế độ); không làm fallback nhấn giữ. |
| F09 | Xong | Chỉ h1 ở header; h2/h3 cho mục; tiêu đề `<p>` ở Phòng/Yêu cầu thành heading. |
| F10 | Xong | Tab gốc `pageTransition: false`; màn đẩy dùng `portal-push` chỉ có enter. |
| F11 | Fallback | D5: không hiện splash khi bootstrap đã xong lúc mount; mờ dần 150 ms. |
| F12 | Xong | Hover gắn `[@media(hover:hover)]` kèm cầu nối theme. |
| F13 | Xong | `touch-action: manipulation`, tắt tap highlight trong `.portal-shell`. |
| F14 | Xong | `PortalCard` có prop `to` (NuxtLink); hàng hóa đơn là link; hàng yêu cầu bỏ `aria-label` ghi đè. |
| F15 | Xong | Lỗi giữ 10 s với `role="alert"`; bỏ live region lồng; sao chép thành công im lặng. |
| F16 | Xong | Skeleton `aria-hidden`; mỗi vùng tải thông báo một lần. |
| F17 | Xong | Bỏ icon chung chung mặc định; tiêu đề dùng `portal-type-heading`. |
| F18 | Xong | Bỏ ô icon trang trí ở trang chủ, Phòng, Tài khoản, mật khẩu, thanh toán, opt-in; giữ icon phân biệt loại thông báo/tài liệu. |
| F19 | Xong | Tab bar `py-2`, `px-2.5`. |
| F20 | Một phần | Bỏ safe-area lặp ở thanh lưu của Sửa thông tin; ẩn tab bar (D4) để Đợt 2 vì Đợt 1 không đổi hành vi tab bar. |
| F21 | Fallback | D3: giữ thứ tự, thẻ phòng gọn (phòng, tòa, lời chào, người đứng hợp đồng). |
| F22 | Xong | `portalGreeting()` theo giờ Việt Nam. |
| F23 | Xong | Số nợ tô màu due/overdue. |
| F24 | Hoãn | Di chuyển opt-in làm đổi thứ tự trang chủ — ngoài phạm vi Đợt 1. |
| F25 | Xong | Bảng sr-only tháng → tổng; bỏ chú giải một chuỗi. |
| F26 | Xong | Fallback biểu đồ theo theme; vòng thanh toán dùng class kích thước tĩnh. |
| F27 | Xong | Chỉ số trang chủ dùng số + đơn vị; văn xuôi giữ Intl đầy đủ. |
| F28 | Xong | Một dòng “N hóa đơn” + nút Làm mới. |
| F29 | Xong | “Còn lại” theo tông trạng thái trong dòng tổng/đã trả; số chính ở phần tóm tắt. |
| F30 | Xong | Nút sao chép số tiền (chỉ chữ số). |
| F31 | Fallback | D6: giữ thứ tự, QR 208 px, nút “Lưu mã QR” (share sheet → tải xuống → hướng dẫn nhấn giữ). Superseded by tenant-portal-redesign-v2 (QR removed from the portal). |
| F32 | Xong | Nội dung chuyển khoản 16 px, `text-title`, nền trung tính, `break-all`. |
| F33 | Xong | Bỏ spinner khi sao chép; biểu tượng ✓ + trạng thái polite. |
| F34 | Xong | Tách 403/404 với lỗi kết nối; thêm “Về danh sách hóa đơn”. |
| F35 | Fallback | D10: giữ vệt trạng thái; màu theo theme qua cầu nối. |
| F36 | Xong | `PORTAL_CONTRACT_STATUS_STYLES`, `PORTAL_AMENDMENT_STATUS_STYLES`. |
| F37 | Xong | “Còn N ngày” khi hợp đồng đang hiệu lực kết thúc trong 60 ngày. |
| F38 | Xong | “Mở phụ lục” / “Mở hợp đồng”. |
| F39 | Xong | sr-only “Trước:” / “Sau:”. |
| F40 | Xong | Soạn yêu cầu trong URL (`?compose=1` hoặc intent), back header/OS đi qua guard nháp. |
| F41 | Một phần | Ô số tiền (bàn phím số) + thời gian chuyển ghép vào mô tả; điền sẵn số dư cần trường API mới. |
| F42 | Xong | Một mẫu xác nhận: hành động an toàn chính, đứng trước, tự focus; hành động phá hủy là secondary tông danger. |
| F43 | Fallback | D7: chép lại câu, chỉ tới “Tạo yêu cầu” khi có thể; thêm dấu chấm. |
| F44 | Xong | Danh sách yêu cầu dạng hàng chia vạch, dẫn đầu bằng trạng thái và “Đã phản hồi”. |
| F45 | Xong | Dấu bắt buộc, bỏ nhiều `role="alert"`, focus ô lỗi đầu tiên (form yêu cầu), ô `username` ẩn cho trình quản lý mật khẩu. |
| F46 | Xong | Formatter dùng chung cố định `Asia/Ho_Chi_Minh`. |
| F47 | Một phần | Nhóm “Hôm nay / Trước đó”; dòng xem trước số tiền/hạn cần trường API. |
| F48 | Một phần | CTA “Xem và thanh toán” khi hóa đơn chưa trả; badge quá hạn suy ra cần hạn thanh toán trong DTO thông báo. |
| F49 | Xong | Núm công tắc `bg-ui-knob`. |
| F50 | Xong | Tách câu bước 1. |
| F51 | Xong | Viên thu gọn ở route bị hoãn sau lần hiển thị đầy đủ đầu tiên. |
| F52 | Fallback | D8: chỉ sửa “…”; giao diện offline để Đợt 2. |
| F53 | Xong | Trường hồ sơ là hàng `dl` chia vạch. |
| F54 | Xong | Số giấy tờ, ảnh CCCD và một “Yêu cầu chỉnh sửa” trong cùng mục. |
| F55 | Xong | Bỏ `animate-ping` và chip bị comment. |
| F56 | Xong | Alt “Ảnh CCCD mặt trước/sau”; chạm mở ảnh cỡ lớn ở tab mới (không làm sheet riêng). |
| F57 | Xong | Nhãn xóa có tên tệp; Đăng xuất là secondary trung tính. |
| F58 | Fallback | D8: phụ đề trung tính + gợi ý cho người thuê; giữ Google/Đăng ký đến Đợt 2. |
| F59 | Hoãn | D8 (giao diện auth) thuộc Đợt 2. |
| F60 | Xong | “Quên mật khẩu?” cao 44 px. |
| F61 | Xong | Quy ước hóa/hủy/xóa/tòa cho chữ hướng tới người thuê (kể cả lỗi API hóa đơn của tenant); có test chặn. |
| F62 | Một phần | Vùng kéo gồm tiêu đề, vuốt nhanh để đóng, không render h2 rỗng; teleport vào `#portal-overlay-root` hoãn vì sheet cài đặt được mount ngoài layout tenant. |
| F63 | Xong | Skeleton theo cấu trúc hàng thật. |
| F64 | Xong | “Đã cập nhật”/gợi ý thử lại, hiển thị và đọc cho trình đọc màn hình. |

Đối chiếu yêu cầu đã chấp nhận cần làm khi promote (chưa sửa `docs/capabilities/**` vì 1.6 chưa xác minh):
`tenant-portal-ui` nói “route changes SHALL use page transitions” — Đợt 1 bỏ chuyển động ở tab gốc (F10) nên
cần đổi câu thành “pushed routes use transitions; tab roots switch instantly”; yêu cầu “Action-first portal
home” vẫn đúng (thẻ phòng gọn vẫn đứng đầu).

---

## 6. Trạng thái sau Đợt 2 (01/12/2026)

Người dùng duyệt D1–D11 (30/11/2026); Đợt 2 làm theo cột Recommendation của 4b và thay các fallback của
Đợt 1 (D3, D5, D6, D11). Commit: `6f13ba9e` (2.1 token/màu), `f3496340` (2.2 kiểu chữ), `8ae567dc` (2.3 bố
cục/điều hướng), `7f36975e` (2.4 thanh toán), `87f42124` + `f8f9ae37` (2.5 PWA/đăng nhập), `932d3934`
(2.6 liên hệ ban quản lý). Kiểm tra trình duyệt (2.7) chưa làm.

| D | Trạng thái | Thực hiện |
|---|---|---|
| D1 | Xong | Accent sáng `#0f766e`, hover `#115e59`; `--ui-accent` sáng theo; accent tối giữ `#2dd4bf`. Không còn `#0d9488` trong portal (F01). |
| D2 | Xong | Mỗi màu portal có kênh `--portal-*-rgb` (test giữ đồng bộ với hex); Tailwind `portal.*` trỏ kênh; mọi template/`portal-status.ts` chuyển sang tên `portal-*`; bỏ cầu nối alias (F05, F26, F35, F49). Nút danger dùng `portal-danger-ink`. |
| D3 | Xong | Trang chủ: một dòng danh tính (Phòng · Tòa · lời chào, link Phòng), công nợ là vùng đầu; người ở cùng/người đứng hợp đồng chỉ ở Phòng; opt-in thông báo dời xuống cuối (F21, F24). |
| D4 | Xong | Tab bar ẩn khi route có nút quay lại (luật theo route, SSR khớp) và khi đang nhập trên thiết bị cảm ứng; giữ inset an toàn (F20). |
| D5 | Xong | Splash chỉ khi app đã cài khởi động nguội và bootstrap còn chờ; bỏ 300 ms tối thiểu; mờ 150 ms (F11). |
| D6 | Xong, **superseded by tenant-portal-redesign-v2 (QR removed from the portal)** | QR ~208 px lên đầu, “Lưu hoặc chia sẻ mã QR” / “Lưu mã QR”, số tiền + thông tin chuyển khoản bên dưới; thiếu QR là dòng thông báo gọn (F31). |
| D7 | Xong (chưa apply cloud) | `buildings.management_contact_phone/zalo` (migration `20261206090000`, CHECK `^0[0-9]{9}$`), API `PUT /api/buildings/:id/management-contact`, quyền `building-management-contact.write` (admin/owner/manager), cài đặt tòa › Nâng cao; portal hiện gọi/Zalo ở Phòng, hóa đơn thiếu thông tin chuyển khoản (chỉ hợp đồng hiện tại), thông báo hóa đơn không còn khả dụng (F43). Trạng thái “chưa có nơi tiếp nhận” không có hợp đồng nên không có số để hiện. |
| D8 | Xong | `theme-color` theo chrome portal (media theo hệ thống trước mount), `color-scheme` trên `.portal-shell`, manifest `#1e3a5f`; `/offline` trung tính theo màu canvas portal; đăng nhập: form email trước, Google sau, ẩn “Đăng ký” khi redirect tới `/portal` hoặc thiết bị đã mở portal (F07, F52, F58). F59 (giao diện auth tối) giữ nguyên — ngoài khuyến nghị D8. |
| D9 | Xong | Cài đặt “Giao diện” 3 chế độ trong Tài khoản, mặc định Theo hệ thống, giữ lựa chọn sáng/tối cũ, xóa giá trị lạ; bỏ nút header (F08). |
| D10 | Xong | `PortalCard` bỏ prop `accent`/vệt cạnh; số tiền tô màu + badge (F35). |
| D11 | Xong | Vai trò `portal-type-title` (20/28, 600) cho số tháng ở sổ hóa đơn và tiêu đề kỳ ở chi tiết (F03). |

### Tương phản đo được (WCAG 2.x, sau Đợt 2)

| Cặp màu | Sáng | Tối |
|---|---|---|
| Tiêu đề / surface | 14.64 | 14.33 |
| Body / surface · canvas · surface-muted | 7.58 · 7.24 · 7.27 | 10.10 · 12.25 · 8.49 |
| Muted / surface · canvas · surface-muted | 4.76 · 4.55 · 4.56 | 5.85 · 7.09 · 4.92 |
| Accent (chữ/link) / surface · canvas · accent-soft | 5.47 · 5.23 · 5.23 (trước D1: 3.74 trên trắng) | 8.05 · 9.77 · 6.36 |
| Chữ nút chính (canvas) / accent · accent-hover | 5.23 · 7.25 (trước D1: 3.58) | 9.77 · 12.30 |
| Positive-ink / surface · nền 10 % | 5.48 · 4.99 | 9.84 · 8.06 |
| Warning-ink / surface · nền 10 % | 5.18 · 4.68 | 8.89 · 7.58 |
| Danger-ink / surface · nền 10 % | 6.47 · 5.66 | 7.90 · 6.97 |
| Chữ nút danger (canvas) / danger-ink | 6.18 | 9.58 |
| Chrome ink · chrome muted / chrome | 11.50 · 9.43 | 13.92 · 9.81 |
| Vòng focus accent / surface · canvas (UI ≥ 3) | 5.47 · 5.23 | 8.05 · 9.77 |
| Vòng focus chrome-ink / chrome (UI ≥ 3) | 11.50 (accent cũ trên chrome: 2.10) | 13.92 |

Ghi chú: viền `border-strong` / surface là 1.48 (sáng) và 2.34 (tối) — chỉ là đường phân cách trang trí;
ô nhập và nút có nhãn/viền/focus riêng. Không cần tạo lại ảnh splash/startup hay icon PWA: chúng chỉ dùng
màu canvas portal, logo (đen/cam) và xanh thương hiệu icon, không chứa màu accent.

