# Tenant Portal Redesign V2

Redesign of `/portal/**` into a mobile-first residence-management app with a native-like PWA feel.
Branch: `feat/tenant-portal-production-pwa`.

Status:

- Implementation merged on the branch through Task 12 (tokens, navigation, API scopes, grouped invoices, QR-free transfer instructions, action-first home, Nơi ở, Hỗ trợ, Tài khoản, service worker policy test).
- Capability documents reconciled in Task 13.
- Tasks 14 (production migration) and 15 (QA) remain.
- Verification and release gates are open: production migration `20261206090000`, the browser matrix and device checks have not been run.
- No cloud rollout, browser or device verification is claimed.

- [Proposal](./proposal.md)
- [Design](./design.md)
- [Implementation plan](./implementation-plan.md) (the single execution checklist)
- [Verification](./verification.md)

V2 absorbs the open device-QA and release-gate items of [portal-ux-refresh](../portal-ux-refresh/index.md); it does not keep a second checklist for them.
