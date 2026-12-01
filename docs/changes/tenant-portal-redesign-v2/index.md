# Tenant Portal Redesign V2

Redesign of `/portal/**` into a mobile-first residence-management app with a native-like PWA feel.
Branch: `feat/tenant-portal-production-pwa`.

Status:

- Implementation merged on the branch through Task 12 (tokens, navigation, API scopes, grouped invoices, QR-free transfer instructions, action-first home, Nơi ở, Hỗ trợ, Tài khoản, service worker policy test).
- Capability documents reconciled in Task 13.
- Follow-up (user request, 2026-12-01): Home recomposed after the owner's mockup with existing data only: greeting and avatar, tinted invoice card with a due countdown and `Thanh toán ngay`, room card, `Hỗ trợ nhanh` tiles, `Hoạt động gần đây` (open requests and the newest notifications). `Cần chú ý` and the recent-invoice card were removed. The mockup's room photo and request categories are not stored, so they are not shown.
- Tasks 14 (production migration) and 15 (QA) remain.
- Verification and release gates are open: production migration `20261206090000`, the browser matrix and device checks have not been run.
- No cloud rollout, browser or device verification is claimed.

- [Proposal](./proposal.md)
- [Design](./design.md)
- [Implementation plan](./implementation-plan.md) (the single execution checklist)
- [Verification](./verification.md)

V2 absorbs the open device-QA and release-gate items of [portal-ux-refresh](../portal-ux-refresh/index.md); it does not keep a second checklist for them.
