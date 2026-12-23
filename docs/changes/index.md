# Active Zeno House Changes

`docs/changes/**` contains open proposals, active implementation and outstanding verification/release gates. A checked historical implementation task is **not** proof of production deployment. Approved behavior lives in `docs/capabilities/**`; completed work is archived under `docs/history/**`. Use a single execution checklist per active change.

## In progress / planned

- [tenant-portal-redesign-v2](./tenant-portal-redesign-v2/index.md) — redesign of `/portal/**` (V2 tokens in light and dark, Nơi ở and Hỗ trợ labels, action-first home, grouped invoices and support, no QR in the portal); design and implementation plan written 2026-12-01; implementation merged on the branch through Task 12 and capabilities reconciled (Task 13); production migration `20261206090000`, browser matrix and device checks still open (Tasks 14 and 15).

- [Tenant notifications and Web Push](./tenant-notifications/implementation-plan.md) — kế hoạch đã chốt ngày 30/11/2026 và cập nhật sau review: hóa đơn (kể cả chốt trả phòng) cho người đứng tên và roommate đủ quyền, thông báo quản lý và hộp thông báo; giao theo V1a inbox → V1b Web Push → V1c thông báo quản lý; source inbox/Web Push/thông báo quản lý và tests đã có ở baseline `2d1d432`; verification record ghi nhận production migrations, 5 SQL scripts pass, Vault và cờ theo tòa; chưa kiểm tra lại trong Phase 00, và checklist SQL cũ trong record còn cần đối soát. Env/duration Vercel, deploy main, kill switch và thiết bị thật còn mở — xem [verification](./tenant-notifications/verification.md). Không suy ra đã bật gửi.

- [local-production-write-guard](./local-production-write-guard/index.md) — change tiên quyết của tenant notifications: dự án chỉ có production và local dùng chung DB production; chặn phía server việc app local phát hành hóa đơn/gửi nội dung tới cư dân thật, trừ tòa QA tạo khi QA (đã chốt); source guard và tests đã có, bảo vệ tám nhóm tenant-facing action; chưa phải guard mọi mutation. Cấu hình/cloud/QA còn mở — xem [verification](./local-production-write-guard/verification.md).

- [qa-building-clone](./qa-building-clone/index.md) — clone một tòa thật thành tòa QA (`is_qa`) với người thuê giả, gồm cấu hình, phòng, hợp đồng, chỉ số và lịch sử hóa đơn; admin hoặc owner tòa gốc; guard local tự cho phép tòa QA; đang triển khai.

- [portal-ux-refresh](./portal-ux-refresh/index.md) — audit UI/UX portal (64 phát hiện) và kế hoạch hai đợt; đợt 1 và đợt 2 (D1–D11) đã triển khai, capability đã cập nhật; các kiểm tra trình duyệt/thiết bị và apply migration liên hệ ban quản lý lên cloud vẫn mở, theo dõi trong [tenant-portal-redesign-v2](./tenant-portal-redesign-v2/index.md).

- [contract-handover-editor](./contract-handover-editor/implementation-plan.md) — edit handover inventory and preview current room inventory; focused tests/typecheck/lint passed; full-suite verification affected by concurrent Settings changes, browser/deployment verification pending.

- [Building other income](./operations-other-income/implementation-plan.md) — report receipts allocated to reserves or profit, with billing duplicate checks.
- [settings-redesign](./settings-redesign/design.md) — unified Settings area (personal, administration, building settings entry) with vertical nav, user detail drawer and page polish; implemented and verified (admin browser QA; owner/manager sessions open), capabilities promoted — see [verification](./settings-redesign/verification.md).

- [harden-event-audit](./harden-event-audit/verification.md) — 12/16 tasks; atomic DB audit/contract correlation and durable cross-system intent remain incomplete.
- [offsite-backup](./offsite-backup/index.md) — backup hằng đêm DB production và năm bucket Storage, mã hoá `age`, lưu Backblaze B2, kèm workflow tập khôi phục; đóng R-013/S6, mở khoá P10-3; thiết kế đã duyệt 18/12/2026.
- [e2e-qa-harness](./e2e-qa-harness/index.md) — Playwright E2E trên app local, chỉ ghi vào toà QA; thay phần lớn bước hai thiết bị của Wave 6 (P07-2, R-008, W5b-3, P07-1 phía server); thiết kế đã duyệt 19/12/2026.
- [modular-monolith-ai-foundation](./modular-monolith-ai-foundation/index.md) — chuyển dần sang modular monolith (facade `server/domains/<tên>/`, kiểm tra ranh giới trong CI), pilot Property/Building Intelligence; thiết kế duyệt 20/12/2026; plan PR 01 và PR 04 đã duyệt và đã thực hiện: PR 01 xong cục bộ trên `feat/mm-00-inventory`, PR 04 xong cục bộ trên `feat/mm-04a-property` (chồng lên PR 01), chưa push.
- [zeno-house-v2-optimization](./zeno-house-v2-optimization/index.md) — Phase 00 standards, commit-pinned 2026-12-03 baseline, workflow/ownership, safety risks, regression and master roadmap 00–10; [single checklist](./zeno-house-v2-optimization/implementation-plan.md) and [verification](./zeno-house-v2-optimization/verification.md). Docs preparation does not mean phase acceptance or safety remediation.
- [tenant-v2](./tenant-v2/spec-and-implementation-plan.md) — Original umbrella specification; Quick Create is now merged, Claude autofill merged behind flag. Review individual change verification records instead of treating the entire design as unimplemented.

## V2 implementation merged — verification/release gates open

- [building-contract-defaults](./building-contract-defaults/verification.md) — PR1: source merged; 2026-11-15 migration, SQL and selected visual QA recorded; deployment sign-off and capability promotion pending.
- [room-setup-inventory-lite](./room-setup-inventory-lite/verification.md) — PR2: source merged; production SQL passed; function-hardening migration `20261116100000` and the atomic contract-inventory RPCs (`20261117090000`) are applied, grants verified and types regenerated; capability promotion (new room-inventory capability) pending.
- [tenant-quick-create](./tenant-quick-create/verification.md) — PR3: source merged; busy-tenant duplicate and generic conflict browser states remain.
- [contract-quick-create](./contract-quick-create/verification.md) — PR4a: source merged; create/restore QA performed, retry and 409 end-to-end verification remain.
- [contract-documents](./contract-documents/verification.md) — PR4b: source merged, contract DOCX verified locally; deployed smoke and failed regeneration pending; **appendix issuance not supported yet**.
- [tenant-identity-autofill](./tenant-identity-autofill/verification.md) — PR5: source merged behind flags; generated types now include `tenant_ocr_usage` (regenerated 2026-11-17); OCR privacy/security/benchmark gates remain and the flags stay off. 2026-11-19: scanner is now a shared identity module (`POST /api/identity/extract` with `purpose`, also used by the lessor profile); rename migration `20261119090000_identity_ocr_usage.sql` applied to production and verified; types regenerated.

## Other implementation present — verification or rollout gates open

- [add-dashboard-light-mode](./add-dashboard-light-mode/verification.md) — 11/12 tasks; responsive interactive visual QA 4.3 remains.
- [tenant-authorization-scope](./tenant-authorization-scope/verification.md) — ZH-SEC-01; scoped SQL verified, application/visual acceptance pending.
- [atomic-contract-renewal](./atomic-contract-renewal/verification.md) — ZH-CTR-01; financial/deposit compatibility sign-off pending.
- [atomic-billing-close](./atomic-billing-close/verification.md) — ZH-BIL-01; historical accrual reconciliation and concurrency gate pending.
- [add-contract-amendments](./add-contract-amendments/verification.md) — application implemented; worker/cron rollout and new canonical capability approval pending.

## Completed and archived — not active

- [tenant-access-contract-linking](../history/2026-11-18-tenant-access-contract-linking/index.md) — Tenant optimization PR1 (P0): tenant-attach authorization on contract create/update/occupant add, cross-owner re-rental via phone + ID/name verification and a short-lived link token, per-tenant DB availability guard. Accepted into `tenants-api`, `contracts-api` and `tenants-ui`; production migration, SQL verification and Vercel secret recorded. Visual QA of the verify row done (a popup-overlap defect was found and fixed); application deployment and the deployed two-owner smoke are not done.
- [building-onboarding-v2](../history/2026-11-18-building-onboarding-v2/index.md) — Create building → setup mode → first contract; owner folded into lessor; contract profile split with partial PATCH. Merged as PR #29, production migration and SQL verification recorded; 768 px, keyboard and reduced-motion checks not done.
- [building-settings-setup-flow](../history/2026-11-18-building-settings-setup-flow/index.md) — Settings as readiness card plus collapsible steps; accepted into `buildings-ui` and superseded in step order by building-onboarding-v2; keyboard QA not done.
- [atomic-building-room-setup](../history/2026-11-11-atomic-building-room-setup/index.md) — PR0 accepted and archived; retry/concurrency deployment gates are retained explicitly in its history verification record.
- [dashboard-layout-refresh](../history/2026-11-10-dashboard-layout-refresh/index.md) — 8/8 imported implementation tasks checked; accepted dashboard spec reconciled and implementation history archived.
- [harden-tenant-identity-data](../history/2026-11-09-harden-tenant-identity-data/index.md) — Production schema, identity verification and affected-state checks recorded.
- [restrict-tenant-portal-profile-edits](../history/2026-11-10-restrict-tenant-portal-profile-edits/index.md) — Source and production SQL verified; application rollout is separately tracked.

## Lifecycle

1. Verify actual source, tests, grants, cloud rollout and relevant UI/finance gates, not just checked boxes.
2. Reconcile approved behavioral deltas into `docs/capabilities/**` and update engineering guides.
3. Move completed design, execution and evidence into `docs/history/<date>-<slug>/**`, preserving provenance.
4. Remove completed bundles from the active list; retain a redirect `docs/changes/<slug>/index.md` only when useful for old references.
5. Run `npm run knowledge:check`, scoped verification and CI before merging documentation cleanup to `develop`.

See [workflow](../workflow.md).
