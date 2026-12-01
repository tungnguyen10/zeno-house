---
type: Verification Record
title: "Tenant portal redesign V2 verification"
status: draft
tags: [tenant, portal, verification]
---

# Verification

Only the Task 0 baseline and the local automated checks below are recorded; everything else is pending. A static or unit check is not evidence of cloud rollout or device behavior; record each row with date, environment and result.

## Release prerequisite

| Item | Evidence |
| --- | --- |
| Migration `20261206090000_building_management_contact.sql` applied on production project `alndujothmxhilmvykqs` | pending |
| `supabase/verification/building_management_contact.sql` ran without raising | pending |
| `app/types/database.types.ts` regenerated and bridge casts removed | pending |
| Decision on `supabase migration repair` for the Dashboard-applied migration | pending |

Pending on production and out of scope for V2: `20261201090000` to `20261205090000`. Do not use `supabase db push`.

## Automated

| Check | Result |
| --- | --- |
| Portal baseline before changes (Task 0) | 182 files / 1313 tests passing (2026-12-01, local) |
| `npm test` | 622 files / 4398 tests passing (2026-12-01, local, at `0965e53c`) |
| `npm run typecheck` | passing (2026-12-01, local, at `0965e53c`) |
| `npm run lint` | 0 errors, 1 existing warning in `app/components/app/AppAiDevChat.vue:427` (2026-12-01, local) |
| `npm run knowledge:check` | passing, 378 concepts (2026-12-01, local) |
| Admin isolation: file diff | Only `app/assets/scss/main.scss` changed outside portal/tenant files, and its hunks lie in the `.portal-shell` token and `.portal-money` rules (2026-12-01, `git diff`) |
| Admin isolation: dashboard screenshot comparison | pending |

## Browser matrix

Primary tenant and roommate × 320, 390, 768, 1024, 1440 px × light, dark, system × Home, Hóa đơn, chi tiết hóa đơn, Nơi ở, Hỗ trợ (list, detail, compose), Tài khoản (edit, password), Thông báo × loading, empty, error, offline.

| Cell group | Result |
| --- | --- |
| Primary tenant | pending |
| Roommate | pending |

## Devices

| Device | Result |
| --- | --- |
| iOS Safari | pending |
| iOS standalone PWA | pending |
| Android Chrome | pending |

## Carried over from portal-ux-refresh

Its manual checks covered by the matrix above (320/390 px visual pass, focus rings, tab switches, request compose navigation, confirmation sheets, profile layout) are not tracked separately. Checks the matrix does not cover are listed below, all pending. Also carry over, as part of the primary tenant and offline cells: first-launch installed app (startup image to content, no splash in a browser tab or after sign-in), `/offline` in the system light and dark scheme, sign-in copy without the register link for tenants, and the building-settings contact editing (owner and assigned manager can edit, another building's manager is blocked, invalid numbers error at the field, `+84` stored as `0`) with the Nơi ở, home shortcut and missing-snapshot contact actions appearing only when a number is published. Its QR checks no longer apply: the portal renders no QR.

Additional checks (all pending):

- Pull to refresh shows "Đã cập nhật" after reconnecting (iOS standalone, Android) — pending.
- Light theme: reload shows no dark flash; splash appears only while bootstrap is pending and fades in 150 ms — pending.
- Giao diện: three options switch immediately and survive reload; an existing user who chose Sáng stays light; users without a choice default to "Theo hệ thống" and follow OS changes while open; keyboard focus ring is visible on the selected option — pending.
- Dashboard (admin): install/update prompt, toast and bottom sheet show no off-theme colours after removing the old alias bridge — pending.
- Tab bar: hidden on invoice detail, notification detail, profile edit, password change and request compose; visible on the notification list; on a phone, tapping an input on a root tab hides the tab bar and it returns when the keyboard closes; no layout jump moving focus between two inputs; the Sửa thông tin save bar sits above the home indicator — pending.
- Home: greeting with avatar, invoice card (countdown tone, single vs several invoices), room card (`Đang thuê` wraps under the room at 320 px), `Hỗ trợ nhanh` tiles share one row, `Hoạt động gần đây` loading/empty/error/populated, notification opt-in at the bottom. Local check on 2026-12-01 at 336 px light and dark: layout and error state verified; the populated activity list could not be checked because the local notifications API returned 500 — pending.
- Notification and invoice times match Vietnam time from SSR with no jump after hydrate — pending.
- Partial and processing badges are readable on the light background — pending.
- Android splash and task switcher show navy `#1e3a5f`; this is the accepted D8 exception, record only — pending.
