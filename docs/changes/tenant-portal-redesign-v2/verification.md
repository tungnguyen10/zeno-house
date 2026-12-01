---
type: Verification Record
title: "Tenant portal redesign V2 verification"
status: draft
tags: [tenant, portal, verification]
---

# Verification

Nothing is verified yet. A static or unit check is not evidence of cloud rollout or device behavior; record each row with date, environment and result.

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
| Portal baseline before changes (Task 0) | pending |
| `npm test` | pending |
| `npm run typecheck` | pending |
| `npm run lint` | pending |
| `npm run knowledge:check` | pending |
| Admin isolation diff and dashboard screenshot comparison | pending |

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

Its open manual checks (320/390 px visual pass, focus rings, tab switches, request compose navigation, confirmation sheets, appearance setting, profile layout, notification time zone) are covered by the matrix above and are not tracked separately.
