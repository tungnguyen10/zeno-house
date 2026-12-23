---
type: Implementation Plan
title: "Phase 00 implementation plan and V2 execution checklist"
status: draft
tags: [v2, phase-00, governance]
---

# Phase 00 implementation plan and V2 execution checklist

Phase 00 goal: make the agreed standards and latest-source V2 plan reviewable without changing business logic, migrations, data, architecture or release automation. Architecture: extend the existing OKF change; engineering standards live once in architecture; link accepted capabilities and domain plans rather than duplicating them. Phase 00 scope: Markdown only, `AGENTS.md` plus `docs/**`; no SaaS or parallel knowledge root. Phase 01 source scope is separately authorized and tracked below.

This is the **single umbrella implementation checklist**. Baseline, roadmap, risk and regression tables are reference catalogs, not competing task lists. Existing domain checklists remain canonical for their own implementation. Execute inline in small reviewable steps; every checked item needs [verification evidence](./verification.md). Checkmarks for document delivery do not imply risk remediation or cloud acceptance.

## Phase 00 work packages and acceptance

| Package / owner role | Files and deliverable | Acceptance |
| --- | --- | --- |
| P00-A / maintainer | `docs/architecture/project-standards.md`; root `AGENTS.md`; `docs/workflow.md`; `docs/architecture/rules.md` | All ZS IDs, risk levels, DoR/DoD and verification levels; preserve OKF/layering/shared-DB policy |
| P00-B / maintainer | `baseline-2026-12-03.md`, `brief.md`, `docs/index.md`, `docs/changes/index.md` | Full develop/main SHA, same-SHA CI, inventory, source versus historical/cloud distinction; reconcile stale statuses without erasing history |
| P00-C / domain reviewer | `workflow-baseline.md` | As-is/To-be, Keep/Improve/Missing, BR-001–020, data/snapshot/inheritance owners and dependencies linked to capabilities |
| P00-D / security/platform/finance reviewer | `risk-register.md`, `regression-matrix.md`, `docs/development/testing.md` | R-001–015 with evidence, priority, role, containment and exit; RG-01–25 inputs/results; no fabricated live/backup result |
| P00-E / maintainer | `master-roadmap.md`, this plan, change `index.md` | Phase 00–10 outcome/dependencies/reuse/exit and small-PR strategy; exactly one umbrella execution checklist |
| P00-F / maintainer + reviewer | `verification.md`, PR into develop | Actual knowledge/link/diff checks and current CI, explicit blockers and review/merge gate; docs-only comparison |

Paths without a root above are within `docs/changes/zeno-house-v2-optimization/`.

- [x] P00-A: Author canonical standards and route agents/workflow/architecture to them. Review all 12 IDs against agreed requirements.
- [x] P00-B: Refresh remote develop/main; pin full SHAs and same-SHA baseline CI; inventory files and reconcile old labels/counts, preserving November provenance.
- [x] P00-C: Document workflow, module deltas, BR traceability and logical ownership/default/snapshot semantics.
- [x] P00-D: Record safety controls, owners and pending recovery evidence; author scenario/security matrix without asserting execution.
- [x] P00-E: Publish phased dependency/acceptance roadmap and register it under this existing bundle; retain this one checklist.
- [x] P00-F1: Run `npm run knowledge:check`, local Markdown target validation and `git diff --check`; inspect full diff and verify only allowed Markdown paths changed versus pinned develop.
- [x] P00-F2: Commit/push docs branch, open PR targeting develop and inspect actual head/CI jobs; record outcome/blockers without assuming green.
- [ ] P00-F3: Maintainer review and explicit merge approval; after CI/review and authorized merge record Phase 00 acceptance and enable Phase 01 readiness.

## Later phases — coordination only

Detailed tasks stay in linked domain plans from the [roadmap](./master-roadmap.md). These umbrella entries track phase acceptance, not a second copy of implementation tasks.

- [ ] Phase 01: Building/room/defaults/inventory and QA safety exits accepted (RG-01–04).
- [ ] Phase 02: Tenant/identity/conflict/privacy exits accepted (RG-02/05/22).
- [ ] Phase 03: Move-in/context/draft/DOCX exits accepted (RG-06–08).
- [ ] Phase 04: Billing/collection/correction/close exits accepted (RG-09–13/15).
- [ ] Phase 05: Renewal/return/deposit/settlement exits accepted (RG-14–16).
- [ ] Phase 06: Finance/reporting/profit/QA-scope exits accepted (RG-13/16/19/20).
- [ ] Phase 07: Portal/communication/session/device exits accepted (RG-17/18).
- [ ] Phase 08: Management-context/accessibility exits accepted (RG-19/23).
- [ ] Phase 09: Scoped automation/security/performance exits accepted (RG-21–23).
- [ ] Phase 10: Applicable full matrix, recovery, deployed smoke and explicit release sign-off accepted.

Original sequencing required Phase 00 merge before Phase 01. On 2026-12-03 the user explicitly approved proceeding with Phase 01 on this same branch; this source-implementation exception does not mark Phase 00 accepted or authorize merge/release or shared-production writes. Relevant safety controls must be confirmed before affected live QA.

## Phase 01 — approved shared-branch execution

Design: [Phase 01 decisions](./phase01-design.md). Evidence: [Phase 01 verification](./phase01-verification.md). These are the canonical Phase 01 execution entries; existing domain plans are linked rather than duplicated.

- [x] T01: Recheck Phase 00/latest develop and record the user's shared-branch authorization and implementation decisions.
- [x] T02 (source/prepared artifacts; live acceptance separate): Enforce QA mutation guard and actual capability/scope boundaries across Phase 01 services; prove blocked-before-write and mixed-bulk behavior.
- [x] T03 (source/prepared artifacts; live acceptance separate): Harden QA clone privacy and outbound containment; prepare target SQL verification/rollout without executing production SQL.
- [x] T04 (source/prepared artifacts; live acceptance separate): Polish setup/readiness/save/refresh and recoverable-input behavior while preserving six steps/four required and optional inventory/services.
- [x] T05 (source/prepared artifacts; live acceptance separate): Harden room setup/inventory retries, intent identity/recovery, duplicate handling and composable reuse.
- [x] T06 (source/prepared artifacts; live acceptance separate): Enforce legal room status/deletion transitions and authoritative current-contract context, preserving archive/history and stable code URLs.
- [x] T07 (source/prepared artifacts; live acceptance separate): Prevent stale room/building/account inheritance and future-dated meter prefills across contract handoff.
- [x] T08-source: Complete scoped independent review and final local gates (4,605 tests, coverage, typecheck, lint, build, patterns, OKF); retain capability baselines with a pending reconciliation link and record AC01–18 evidence limits.
- [ ] T08-live: Current-head remote CI, authenticated browser/device QA, SQL/catalog/concurrency/backup verification, capability promotion, maintainer review and release acceptance. Prepared source and SQL do not close these gates.

## Safety track and Phase 02–10 task breakdown (discovery 2026-12-04)

Source: read-only discovery at `master-implementation-plan@19af52ad` against the owner's Phase 02–10 brief. Every task follows the [production database safety policy](../../architecture/project-standards.md#production-database-safety-policy-owner-approved-2026-12-04), works test-first, lands as one commit on `master-implementation-plan` (owner decision 2026-12-04) and records evidence in the matching verification record. Type: **impl** = source change, **ver** = evidence only (code exists), **dec** = owner/product decision before code. DB: **none**, **ro** (read-only checks), **add** (additive migration, per-file approval), **qa** (sanitized QA building writes).

Each task gets a detailed TDD step plan when it starts; it is not pre-written here, so it is based on the source as it stands then. Decisions D-01–D-10 are tracked below; dependent tasks stay blocked until resolved.

### S — Safety track (P0, before Phase 02)

Wave 1 execution detail (S2, S3, S7, P03-1, P03-2, P04-1): [wave-1-plan.md](./wave-1-plan.md). Status stays in this checklist.

- [x] S1 impl/add (source + migration applied 2026-12-04; app deploy and two-session race pending): Atomic billing unissue (R-001). One RPC voids invoices, updates the period and writes the audit under a lock that rechecks payments; paid invoices are preserved. Fixture covers an injected failure plus a payment race in `BEGIN…ROLLBACK`. File: `server/services/billing/periods.ts:416-490`.
- [x] S2 impl/add (source done; migration `20261209100000` applied and verified 2026-12-04; app deploy and two-session retry test pending): Payment idempotency (R-002). Stable operation ID from client through API to DB for single and bulk payments; same ID returns the original result, a changed payload is rejected. Files: `server/services/billing/payments.ts:101-205`, `record_bulk_payments`.
- [x] S3 ver/ro (query run read-only 2026-12-04, 7 checks, 0 issues): Read-only financial reconciliation of invoice/payment/allocation/close accruals (R-006); anomalies reported, nothing repaired.
- [x] S4 ver/ro: Recovery state recorded (R-013): Free plan, zero backups, PITR off. Owner accepted the risk on 2026-12-04; no backup is built now.
- [x] S6 ver: Automated off-Supabase backup (D-01) — built 2026-12-18 ([offsite-backup](../offsite-backup/index.md)): nightly encrypted dump + Storage to Backblaze B2, first restore drill PASS. P10-3 is unblocked.
- [ ] S7: QA/real parity (stale-cron migration `20261209110000` applied 2026-12-04; QA exclusion done by P06-1 in Wave 3; stale cron item remains separate). Existing `is_hidden` already removes a building from lists and cross-building aggregates through `getVisibleBuildingIds` (`server/utils/scope.ts`: dashboard, billing, contracts, tenants, export, AI); operations reports are per building. The interim hide procedure is no longer needed for totals. Default QA exclusion without hiding is done (P06-1, `data_scope` default `real`; QA scopes are admin-only, D-12). Remaining work: remove or repoint the stale `send-monthly-invoices` cron job, which calls the non-existent `/api/cron/send-invoices` (separate approval). Update 2026-12-20: nonproduction DB-target guard and write-policy registry (110 residual routes) recorded in [modular-monolith verification](../modular-monolith-ai-foundation/verification.md) (PR 02).
- [x] S5 ver/ro (history repaired 2026-12-04; rollout of the two remaining migrations still undecided): Reconcile migration history: record the five manually applied versions with the agreed mechanism (D-02), and decide rollout of `20261206090000_building_management_contact` and `20261208090000_cron_run_details_retention`.

- [ ] S8 deferred: QA building teardown. Never runs automatically or as part of another task. Only when the owner explicitly requests it for a named QA building: prepare a script locked to `is_qa = true` and that `building_id`, run it first in `BEGIN…ROLLBACK` with per-table preflight counts, show the counts and real-building totals, and execute only after the owner confirms that exact run. Until then QA buildings are hidden, not deleted.

### Phase 02 — Tenant & Identity (mostly Keep; gaps are verification)

- [ ] P02-1 ver/qa: Cross-building identity, conflict, busy-tenant and no-existence-leak acceptance matrix (P02-B/C) with negative tests for admin/owner/manager/tenant × full/basic/none and building switch (P02-F).
- [x] P02-2 impl: Concurrent quick-create with the same phone/identity creates one profile or a clear conflict; no auto-merge (P02-C). DB: none, or add if a constraint is needed. (source; no migration; browser check: partial — see verification; CI pending)
- [x] P02-3 impl: Per-template DOCX required fields checked at issue time (D-03). (source; no migration; browser check: partial — see verification; CI pending)
- [ ] P02-4 ver: OCR stays off until privacy/security/benchmark gates pass; human confirmation required (D-04).

### Phase 03 — Contract & Move-in

- [x] P03-1 impl (source; CI and browser/two-tab check pending): Contract create idempotency survives reload/lost response: persist `request_id` with the draft so a retry replays instead of conflicting (`useContractForm.ts:208-215`).
- [x] P03-2 impl (source; not visually verified; CI pending): Visible autosave status; surface draft save errors instead of swallowing them (`useContractCreateDraft.ts:27-38`); confirm and test 30-day draft expiry on the server.
- [x] P03-3 impl: Action-oriented Done screen from server state (D-05). (source; no migration; browser check: partial — see verification; CI pending)
- [x] P03-4 impl: Record none/partial/full deposit receipt during create, separate from agreed deposit (D-06); held follows D-11 once P05-4 is accepted. Done in Wave 2b ([wave-2b-plan.md](./wave-2b-plan.md)) together with the bulk deposit reconciliation screen; migration `20261210110000` applied 2026-12-04.
- [ ] P03-5 ver: Amendments rollout status and appendix scope (not implemented today); record decision rather than build.

### Phase 04 — Billing & Collection (after S1–S2)

- [x] P04-1 impl/ver (successor side pinned; departing-tenancy segment is SQL and moves to P05-3): Fixture for 2–3 sequential contracts in one room per month (1200→1280→1400 → 80 + 120), including `legacy` checkout mode and a utility override. Overrides are keyed room+meter (`drafts.ts:251-252`); scope them per contract if the fixture fails.
- [ ] P04-2 ver: Close/reopen against concurrent payment and two concurrent closes (R-006) in `BEGIN…ROLLBACK` fixtures.
- [x] P04-3 impl: Exception review links each blocker/warning to the exact row to fix (P04-D), reusing the existing draft codes. (source; no migration; browser check: partial — see verification; CI pending)

### Phase 05 — Renewal, Checkout & Settlement

- [ ] P05-1 ver: Renewal successor/occupant/service inheritance and retry (no duplicate successor) with 0/1/many roommates (R-007 checks).
- [x] P05-4 impl/add (D-11): Received-funds held-deposit model. Steps: (1) read-only reconciliation of every active contract: agreed deposit vs recorded `deposit` receipts, transfers, allocations, refunds; report gaps without fixing them; (2) failing tests for the held formula, over-refund/over-offset/over-transfer rejection, idempotent replay and concurrent settlement; (3) additive migration with lock-protected checks in the settlement/renewal RPCs (behavior change of a critical RPC: separate approval); (4) contracts with insufficient receipt evidence return a reconciliation-required blocker instead of settling; (5) update the three capabilities on acceptance. Wave 2 (2026-12-04): steps 1–5 done; migrations `20261210090000` and `20261210100000` applied with owner approval and verified; capabilities updated. Remaining follow-ups: regenerated types, browser check of the checkout section after the app deploy, and concurrency under P05-2.
- [ ] P05-2 ver: Settlement single commit under concurrency, on top of P05-4.
- [ ] P05-3 ver/qa: Same-month turnover end-to-end (shares the P04-1 fixture) with the old tenant's debt kept. Wave 2: rollback fixture `supabase/tests/p05-3-same-month-turnover.sql` passes on production (see verification.md); QA end-to-end in a QA building remains.

### Phase 06 — Finance & Operations

- [x] P06-1 impl: Real/QA/All scope for report snapshot, dashboard and export; Real is the default (R-009). Files: `server/repositories/operations-report/report.ts:76-105`, dashboard repository/cache. (source; migration `20261211090000` applied 2026-12-04; browser check: done (export file pending); CI pending)
- [x] P06-2 impl: Separate revenue / collection / cash flow / deposit / offset / refund metrics with formulas (D-07). (source; migration `20261211090000` applied 2026-12-04; browser check: done (export file pending); CI pending)
- [x] P06-3 impl/add: Multi-owner effective-dated ratios, distributable profit and recorded actual distribution (D-08); no automatic payout. (source; migrations `20261212090000`, `20261212100000` applied 2026-12-05; browser check: partial (view-only: empty state and plan modal; no writes, no QA building, no owner account); CI pending; see verification.md "Wave 5")

### Phase 07 — Tenant Portal & Communication (mostly Keep; gaps are device/runtime)

- [ ] P07-1 ver/qa: Push pilot in the QA building first (D-09): Vercel secrets, function duration ≥35 s, kill switch, primary + roommate test devices. Server side partly verified 2026-12-19: per-tenant device registration for primary and roommate ([evidence](../e2e-qa-harness/verification.md)); inbox-on-issue test written but waits for the QA building's invoice-notification setting and QA903 readings.
- [ ] P07-2 ver: Session A→B→A cache isolation and roommate revocation on real devices. A→B→A and roommate revocation verified by Playwright 2026-12-19 ([e2e-qa-harness](../e2e-qa-harness/verification.md)). Update 2026-12-20: client private-state clearing on logout and user switch has unit tests; real-device check still pending ([modular-monolith verification](../modular-monolith-ai-foundation/verification.md)).

### Phase 08 — Management Experience

- [x] P08-1 impl: Dashboard cache key includes a data version/invalidation and is proven scope-safe; QA exclusion shares P06-1. (source; migration `20261211090000` applied 2026-12-04; browser check: done (export file pending); CI pending)
- [x] P08-2 impl: Deep links preserve building/period/filter consistently; one shared route helper. (source; no migration; browser check: partial (operations report deep link done; building page links, copied-link and owner `data_scope` checks pending); CI pending)
- [x] P08-3 impl: Scoped search for core entities reusing existing APIs/PostgreSQL (D-10). (source; migration `20261212080000` applied 2026-12-05; browser check: partial (admin only: dialog and accent-insensitive building match; owner, 375 px and other entity types pending); CI pending)
- [x] W5b-1 impl/ver: Manager audit RLS scoped to assigned buildings (R-016), AI telemetry without query string (R-017), rollback SQL (R-018), accent-insensitive list filters (R4), `confirmVariant`, regenerated types; migrations `20261213080000`, `20261213090000` applied 2026-12-05; fixtures and dry-runs passed; vitest 707 files / 5196 tests, vue-tsc 0 errors (see verification.md "Wave 5b"; CI pending)
- [x] W5b-2 qa: QA building clone, profit-sharing browser steps 1 to 7 and 11, API-level owner and manager checks, test accounts removed, QA building archived (inactive and hidden)
- [x] W5b-3 qa: Done screen, DOCX, R-008 two-tab quick-create, billing draft exception panel, 375 and 768 px widths and Excel export verified by Playwright 2026-12-19 ([evidence](../e2e-qa-harness/verification.md)); found defect: "Tạo & xuất DOCX" can create the contract without exporting while the readiness check is pending (fixed in PR #60)
- [ ] W5b-4 follow-up (Wave 6): R-019 revoke unused `authenticated` grants, revoke sessions on user delete, shorter token lifetime; R-020 clone of legacy handover readings; R-021 occupancy count (parity Dashboard ↔ Building Detail implemented behind `propertySummaryV2` with tests on `feat/mm-04a-property`; browser check on the QA building and production flag pending, see [verification](../modular-monolith-ai-foundation/verification.md)); F3 theme hydration, F6 password field type, F8 `include_hidden`; Task 8 and 9 minors. R-019: file migration `20261220150000`, fixture và snapshot đã có trên `feat/mm-02-security-tests`, chưa áp. Để áp cần: chủ dự án duyệt, chạy snapshot, chạy fixture trong transaction rollback trên DB phù hợp, rồi áp. Thời hạn token và thu hồi phiên khi xóa người dùng còn mở. Chủ dự án quyết định lúc áp: có bỏ comment lệnh toàn cục `alter default privileges for role postgres revoke execute on functions from public;` hay không (lệnh theo schema không chặn được PUBLIC cho hàm tạo sau này; trong lúc chờ, test tĩnh bắt mọi migration sau `20261220150000` tự thu hồi EXECUTE trên hàm `public` nó tạo) ([rollback](wave-5-rollback.md#9-r-019-client-grants-20261220150000)). Migration `20261221090000_dashboard_source_snapshot_v2.sql` (PR 05 của chương trình modular monolith) cũng chưa áp; khi áp thủ công thì áp sau R-019 (hai migration độc lập nhau) và chạy `supabase/tests/mm05-dashboard-snapshot-v2.sql` trong transaction rollback trước. Migration `20261222090000_ai_provider_call_quota.sql` (PR 07) cũng chưa áp và đi sau R-019 khi áp thủ công; chạy `supabase/tests/mm07-ai-provider-call-quota.sql` trong transaction rollback trước.
- [ ] P08-4 ver: Keyboard/focus/accessibility and mobile pass on representative management flows, with before/after step counts.

### Phase 09 — Automation & Performance (separate changes; each needs a decision first)

- [ ] P09-1 dec: Bank reconciliation — provider, credentials, matching policy (no integration exists; external dependency).
- [ ] P09-2 dec+impl: Payment and expiry reminders — cadence, recipients, dedupe, kill switch; reuses the notification queue.
- [ ] P09-3 ver: Confirm actual scheduler configuration (`vercel.json` declares no crons; Supabase Cron per docs).
- [ ] P09-4 ver: Performance baseline (P95, payload, query count) on fictional data; no load test on production. Tooling from MM-03 (`npm run perf:measure`, route-template telemetry, query budgets, Playwright timing spec) is in the repo; real P95/RPS/egress numbers stay BLOCKED (DEC-08) until an isolated environment exists — see [baseline §10](../modular-monolith-ai-foundation/baseline.md). The load tool (`perf:load`, GET only, DB-ref guard) and the cost model (`perf:cost`) from MM PR 08 are in the repo; load and egress numbers stay BLOCKED (DEC-08), see [baseline §12](../modular-monolith-ai-foundation/baseline.md).

### Phase 10 — Production Acceptance

- [ ] P10-1 dec: E2E tooling. No Playwright today; adding it is a dependency install needing approval.
- [ ] P10-2 ver/qa: Full lifecycle scenario in a sanitized QA building (RG-01–25 applicable rows).
- [ ] P10-3 ver: Isolated restore drill (needs S4), release sign-off and production smoke. Restore drill part done 2026-12-18 (run 50319539899, PASS 106/106); release sign-off and production smoke remain. Update 2026-12-20: backup manifest v2 with digests and file access matrix added; real backup and drill runs pending after merge ([modular-monolith verification](../modular-monolith-ai-foundation/verification.md)).

### Wave roadmap (2026-12-04)

Wave 1 is done ([wave-1-plan.md](./wave-1-plan.md)). The remaining work is grouped into five waves. Each wave has its own plan file written just before it starts, and every migration still needs per-file owner approval.

| Wave | Theme | Tasks | Notes |
|---|---|---|---|
| 2 | Received-funds held deposit | P05-4, P05-3 | [wave-2-plan.md](./wave-2-plan.md). Two migrations. 13 active contracts have no deposit receipt and will require reconciliation before checkout. |
| 3 | Reporting scope and finance metrics | P06-1 (+S7 remainder), P08-1, P06-2 | [wave-3-plan.md](./wave-3-plan.md). Real/QA/All scope with Real as the default; separate metric formulas (D-07). One additive read-only migration (`20261211090000`). |
| 4 | Move-in and contract | P03-4, P03-3, P02-3, P02-2, P04-3 | [wave-4-plan.md](./wave-4-plan.md). No migration: tenant identity indexes already exist; the tenant-code race is fixed in the repository. P03-4 (deposit receipt at create, D-06) was done in Wave 2b. Done screen (D-05), per-template DOCX required fields (D-03), billing exception review (P04-D). |
| 5 | Management experience and profit sharing | P08-2, P08-3, P06-3 | [wave-5-plan.md](./wave-5-plan.md). **Source complete, three migrations applied 2026-12-05** (`20261212080000`, `20261212090000`, `20261212100000`); browser check partial; CI pending. Deep links (one route helper), scoped accent-insensitive search (D-10, R5), multi-owner ratios and recorded distributions (D-08, R9, R10; six new tables). Also closes the Wave 4 deferral: setup readiness checks the DOCX building fields. |
| 5b | Wave 5 follow-ups and QA verification | R-016 to R-019, P08-3, P06-3 | [wave-5b-plan.md](./wave-5b-plan.md). **Source complete, two migrations applied 2026-12-05** (`20261213080000`, `20261213090000`); QA building verification done except the pending items in verification.md "Wave 5b" (Done screen, DOCX, R-008, billing draft panel, 375/768 px, Excel); CI pending. Manager audit RLS scoped, accent-insensitive list filters, `confirmVariant`, regenerated types, rollback SQL; R-019 opened for Wave 6. |
| 6 | Field verification and release | P02-1, P04-2, P05-1, P05-2, P07-1/2, P08-4, P09-1–4, P10-1–3, P02-4, P03-5 | Needs the QA building, real devices and owner decisions (P09-1, P10-1); S6 done 2026-12-18; P10-3 restore drill done, sign-off and smoke remain. |

### Decision register (owner decisions 2026-12-04)

Decisions are design direction. Each is reconciled with accepted capabilities and current source before behavior changes; conflicts are reported, not silently resolved.

| ID | Decision | Acceptance criteria | Tasks | Conflict / blocker found |
| --- | --- | --- | --- | --- |
| D-01 Backup | **Decided 2026-12-18: backup built** (GitHub Actions → `age` → Backblaze B2, US East; [offsite-backup](../offsite-backup/index.md)). Superseded 2026-12-04 decision: no backup, risk accepted (R-013). Original direction: stay on Supabase Free if confirmed. Daily logical backup, encrypted copy outside Supabase. Retention 14 daily / 8 weekly / 6 monthly. Target RPO ≤ 24 h, RTO ≤ 4 h. Separate Storage backup, risk-based pre-migration backup, monthly restore drill on an independent target. | A scheduled job produces a dated encrypted dump plus a Storage copy and enforces retention. A restore into an isolated database reconciles row counts and key financial totals within the RTO. Targets count as met only after a recorded restore. | S4, S6, P10-3 | Management API 2026-12-04: org plan `free`, `backups: 0`, PITR off. Since 2026-12-18 the nightly offsite backup covers this; first restore drill PASS 106/106. |
| D-02 Migration history | **Approved 2026-12-04.** `supabase migration repair --status applied` for exactly `20261205090000`, `20261208095000`, `20261208100000`, `20261208110000`, `20261208120000` after postcondition checks. Leave `20261206090000` and `20261208090000` untouched. Never rerun SQL or `db push`. Docs keep provenance only. | History lists the five versions as applied; the two unapplied versions stay absent; post-repair history check recorded in Phase 01 verification. | S5 | Postconditions verified 2026-12-04 (all five true, none yet recorded, 134 rows). The agent sandbox cannot resolve the Supabase pooler host (`ENOTFOUND`), so the owner runs the CLI command; nothing was changed by the failed agent attempt. |
| D-03 DOCX | Required fields per template, checked at issue time. | Each template declares its own required fields; issue rejects with the list of missing fields; contract creation itself is not blocked. | P02-3 | — |
| D-04 OCR | Optional, human confirmation, privacy/security/benchmark gates before enabling. | Flag stays off until gates have evidence; extracted values never save without explicit user confirmation. | P02-4 | — |
| D-05 Done screen | Action-oriented: status plus remaining work; no extra mandatory steps. | Shows the real state of deposit receipt, DOCX, portal account and handover, with a link to each pending action; never reports a follow-up as done without server state. | P03-3 | — |
| D-06 Deposit receipt | Allow recording the actually received deposit in the create flow, kept separate from the agreed deposit; supports none, partial and full. | Receipt is a separate `deposit` payment (atomic with create or a clearly separate step); agreed amount unchanged; UI shows agreed vs received vs outstanding. | P03-4 | **Conflict:** accepted `contract-payments` capability defines held deposit = contract deposit − allocations − refunds, independent of receipts. With partial receipts, settlement could refund more than was actually received. Needs a refund-cap decision (D-11) before P05-2. |
| D-07 Collection | Separate issued revenue, collection by invoice period, cash flow by transaction date, deposits, offsets and refunds; no double counting. | Each metric has a written formula and source; a fixture month with deposit, offset, refund, other income and reserve shows every amount counted exactly once. | P06-2 | Current `totalCollectedCash` adds all other income, including reserve-allocated receipts (`server/services/operations-report/report.ts:162-172`). |
| D-08 Profit sharing | Multiple owners, effective-dated ratios, distributable profit and recorded actual distribution; no automatic money movement. | Ratios per period total 100% with a defined rounding remainder rule; distributable and actually distributed amounts are stored separately with history. | P06-3 | Not implemented; no owner-share tables exist. Needs additive schema. |
| D-09 Push pilot | QA building first; real buildings after approval. Primary tenant and eligible roommates both receive. | QA pilot delivers only to test devices; a real building is enabled only by recorded approval; primary and roommate receive invoice notifications; a departed roommate does not. | P07-1 | Vercel secrets, function duration and kill switch are still unverified. |
| D-10 Search | Scoped search for core entities, reusing existing APIs and PostgreSQL. | Returns only entities in the actor's building scope; no PII beyond the actor's access level; no new search engine. | P08-3 | — |
| D-11 Deposit held = actually received | **Approved 2026-12-04.** Refund, offset and deposit transfer are capped by the amount actually still held, not the agreed contract deposit. Support none, partial, full and top-up receipts. Track transfers in/out, offsets and refunds. No automatic backfill; never assume historical contracts were fully paid; insufficient history requires reconciliation before settlement. | Held = receipts + transfers in − transfers out − offsets − refunds. Any refund/offset/transfer above held is rejected. Each operation is atomic, idempotent, concurrency-safe and audited. Historical contracts lacking receipt evidence are flagged for reconciliation and block settlement until resolved. Capabilities `contract-payments`, `contract-checkout-settlement` and `operations-report` are updated when the implementation is accepted. | P03-4, P05-4, P05-2 | Supersedes the accepted rule "held = contract deposit − allocations − refunds; receipts do not change held" (`contract-payments.md:53`) and the BR-010/R-007 compatibility note. Existing contracts have no reliable receipt history, so the read-only reconciliation in P05-4 runs before any behavior switch. |
| D-12 Reporting data scope and dashboard collected amount | **Approved 2026-12-04.** (a) R1: data scope `qa` / `all` is **admin-only** (capability `reporting.qa-scope`); a non-admin request returns 403 "Chỉ quản trị viên được xem dữ liệu QA." and the selectors are hidden for non-admin users. (b) R10 (delegated to the controller): dashboard `paidAmount` / `collectionRate` stay an invoice-settlement metric (Σ `invoices.paid_amount`, includes deposit and credit offsets); the cash-only view is the operations report finance block (`collection.cash`, `cashFlow`). No migration. | `real` is the default everywhere; `qa` / `all` only narrow the caller's visible scope and never include hidden buildings; QA exports are marked; formulas are written in `operations-report.md`. | P06-1, P06-2, P08-1 | Supersedes the Wave 3 plan's recommended R1 ("every role may choose"). `totalCollectedCash` is kept (R11) as the D-07 conflict note. |
| D-13 Move-in handover definition | **Applied 2026-12-04 (Wave 4, ruling R3); the owner allowed the run to continue without a stop and may revisit.** "Room handover" is done when a contract-linked `handover_in` reading exists for every meter billed by reading (electricity unless `fixed`, water only `per_m3`). Refinement: when no meter is read the item is `not_required` ("Không cần ghi số bàn giao"), never done. Inventory is context only; handover readings stay optional at create. | Server `move-in-status` derives handover from meters and recorded readings only; never done from client state; an empty room is valid; no signed handover document is required (none exists). Changing the rule (for example requiring inventory) needs a new decision. | P03-3 | Alternative not chosen: also require at least one inventory item or a signed handover document. |
| D-14 Wave 5 owner decisions (search, profit sharing) | **Approved 2026-12-04, applied 2026-12-05.** (a) **R5 (extends D-10):** search is accent-insensitive through the installed `unaccent` extension (`public.search_fold`, extra migration `20261212080000`). (b) **R9 (extends D-08):** owners assigned to the building may read, save plans and edit ratios, and record and void distributions; locking or re-locking a month's allocation is admin-only; managers and tenants have no access. (c) **R10 (extends D-08):** distributable = `max(profitByRevenue − applied reserve accrual, 0)` (accrual basis); the cash net is shown as context with a warning. Other plan rulings R1–R4, R6–R8 and R11–R16 were applied as the plan defaults. Controller rulings: a distribution create re-checks the report lock and `closed_at` (`REPORT_OPEN` / `REPORT_CHANGED`) and rejects when the live applied reserve accrual differs from the allocation's; void stays allowed on a reopened month; void and supersede rows require a reason; "Xem tất cả" is hidden for accent-less terms because list filters stay accent-sensitive; profit-sharing audit events are hidden from callers without `profit-sharing.read`. | Ratios total exactly 10000 bp with one remainder recipient; money is never moved automatically; every write is an audited, idempotent, concurrency-safe RPC; search can only narrow the scope the service passes in. | P08-3, P06-3 | Alternatives not chosen: owner-only ratio edits (R9), cash-basis distributable (R10), ILIKE search that ignores accents without `unaccent` (R5). |
| D-15 Wave 5b owner decisions | **Approved 2026-12-05.** R1, R2, R3, R5, R10 and R11 yes; R9 yes, amended: the QA clone source is "Nguyen Thanh Tung" because the first choice and a second building fail to clone (legacy handover meter readings without a contract); R4 = A (accent-insensitive list filters, controller ruling on "best solution"); R13 = archive the QA building (inactive and hidden). Other rulings R6 to R8, R12 and R14 to R16 stayed plan defaults. Controller rulings: accept the Task 8 scope deviations (include_hidden scope uses the assigned ids, else visible plus hidden; a tenant without building ids keeps the legacy `ilike`) and nullable view typings from the generator. | Accent-insensitive list filters can only narrow the scope the service passes in; QA data never reaches real reporting; test accounts are removed. | P08-3, P06-3 | Not chosen: an unaccented clone of a failing building; deleting the QA building. |
