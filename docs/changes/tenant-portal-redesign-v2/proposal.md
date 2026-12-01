---
type: Change Proposal
title: "Tenant portal redesign V2"
status: draft
tags: [tenant, portal, ui, pwa, redesign]
---

# Tenant portal redesign V2

Requested 2026-12-01 on `feat/tenant-portal-production-pwa`. Builds on [tenant-portal-production](../tenant-portal-production/index.md) and the two waves of [portal-ux-refresh](../portal-ux-refresh/index.md).

## Outcome

A tenant opens the app, sees what they owe and what needs attention within one screen, and can pay by bank transfer, report a problem or reach management with one hand on a phone. Primary tenants and roommates get the same shell, with unchanged authorization.

## Scope

- Single design language for `/portal/**`: new token set (light and dark), surface-based chrome, consistent type, spacing, radius and touch targets.
- Navigation relabelled: Trang chủ, Hóa đơn, Nơi ở (was Phòng), Hỗ trợ (was Yêu cầu), Tài khoản; notification bell in the header. URLs unchanged.
- Screen redesign: Home, Invoices and invoice detail, Residence, Support, Account, Notifications.
- Home becomes action-first; the spending chart moves to Invoices.
- Invoices and Support are grouped (outstanding or open versus history or resolved) using server-side filters.
- Remove the QR image and "Lưu mã QR" action from the portal. Bank-text transfer instructions with copy actions remain.
- Update accepted capabilities and the UX-refresh records that required QR.

## Boundaries

- No payment gateway, VietQR generation, online payment CTA, or tenant-driven "paid" state.
- No database schema change, no billing or authorization change, no new roommate access.
- Admin dashboard, invoice printing, invoice email and the building invoice profile keep their QR behavior.
- Notification delivery (recipients, Web Push, manager notices) stays in [tenant-notifications](../tenant-notifications/implementation-plan.md); V2 only redesigns the inbox UI.
- No new UI framework, web font or reusable primitive family; `Portal*` components and `usePortal*` composables are reused.
- Private drafts stay in memory; nothing private is written to browser storage or service-worker caches.

## Approved decisions (2026-12-01)

1. QR is removed from the portal only (not from admin, print or email).
2. Dark mode is derived in the same green family as the V2 palette; control borders get a separate token.
3. Two additive, read-only filters on existing tenant APIs are accepted (invoice list scope, request list status).
4. Support drafts are kept in memory and guarded against accidental navigation, as the accepted capability already requires.
