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

- [ ] S1 impl/add: Atomic billing unissue (R-001). One RPC voids invoices, updates the period and writes the audit under a lock that rechecks payments; paid invoices are preserved. Fixture covers an injected failure plus a payment race in `BEGIN…ROLLBACK`. File: `server/services/billing/periods.ts:416-490`.
- [ ] S2 impl/add: Payment idempotency (R-002). Stable operation ID from client through API to DB for single and bulk payments; same ID returns the original result, a changed payload is rejected. Files: `server/services/billing/payments.ts:101-205`, `record_bulk_payments`.
- [ ] S3 ver/ro: Read-only financial reconciliation of invoice/payment/allocation/close accruals (R-006); anomalies reported, nothing repaired.
- [ ] S4 dec+ver: Backup/recovery evidence (R-013): plan, retention, last recoverable point, agreed RPO/RTO. Owner supplies dashboard evidence (D-01).
- [ ] S5 ver/ro: Reconcile migration history: record the five manually applied versions with the agreed mechanism (D-02), and decide rollout of `20261206090000_building_management_contact` and `20261208090000_cron_run_details_retention`.

### Phase 02 — Tenant & Identity (mostly Keep; gaps are verification)

- [ ] P02-1 ver/qa: Cross-building identity, conflict, busy-tenant and no-existence-leak acceptance matrix (P02-B/C) with negative tests for admin/owner/manager/tenant × full/basic/none and building switch (P02-F).
- [ ] P02-2 impl: Concurrent quick-create with the same phone/identity creates one profile or a clear conflict; no auto-merge (P02-C). DB: none, or add if a constraint is needed.
- [ ] P02-3 dec+impl: DOCX required-field list per template (D-03); readiness matches it (P02-E).
- [ ] P02-4 ver: OCR stays flag-off; confirm runtime flag state, no real IDs (P02-G, R-012). Enabling needs D-04.

### Phase 03 — Contract & Move-in

- [ ] P03-1 impl: Contract create idempotency survives reload/lost response: persist `request_id` with the draft so a retry replays instead of conflicting (`useContractForm.ts:208-215`).
- [ ] P03-2 impl: Visible autosave status; surface draft save errors instead of swallowing them (`useContractCreateDraft.ts:27-38`); confirm and test 30-day draft expiry on the server.
- [ ] P03-3 dec+impl: Done screen shows real follow-ups (deposit receipt, DOCX, portal account, handover) per D-05.
- [ ] P03-4 dec: Whether quick create records the actually received deposit as a separate payment (D-06; held-deposit formula unchanged, BR-010).
- [ ] P03-5 ver: Amendments rollout status and appendix scope (not implemented today); record decision rather than build.

### Phase 04 — Billing & Collection (after S1–S2)

- [ ] P04-1 impl/ver: Fixture for 2–3 sequential contracts in one room per month (1200→1280→1400 → 80 + 120), including `legacy` checkout mode and a utility override. Overrides are keyed room+meter (`drafts.ts:251-252`); scope them per contract if the fixture fails.
- [ ] P04-2 ver: Close/reopen against concurrent payment and two concurrent closes (R-006) in `BEGIN…ROLLBACK` fixtures.
- [ ] P04-3 impl: Exception review links each blocker/warning to the exact row to fix (P04-D), reusing the existing draft codes.

### Phase 05 — Renewal, Checkout & Settlement

- [ ] P05-1 ver: Renewal successor/occupant/service inheritance and retry (no duplicate successor) with 0/1/many roommates (R-007 checks).
- [ ] P05-2 ver: Settlement never refunds more than held = contract deposit − allocations − refunds; concurrent settlement commits once.
- [ ] P05-3 ver/qa: Same-month turnover end-to-end (shares the P04-1 fixture) with the old tenant's debt kept.

### Phase 06 — Finance & Operations

- [ ] P06-1 impl: Real/QA/All scope for report snapshot, dashboard and export; Real is the default (R-009). Files: `server/repositories/operations-report/report.ts:76-105`, dashboard repository/cache.
- [ ] P06-2 dec+impl: Clarify "total collected cash" (other income and reserve-allocated receipts) per D-07.
- [ ] P06-3 dec: Multi-owner profit sharing (not implemented): basis, effective-dated ratios, rounding (D-08). No code before the decision.

### Phase 07 — Tenant Portal & Communication (mostly Keep; gaps are device/runtime)

- [ ] P07-1 ver: Push runtime gates: Vercel secrets, function duration ≥35 s, kill switch, QA-only recipients, real-device pilot (iOS/Android) (D-09).
- [ ] P07-2 ver: Session A→B→A cache isolation and roommate revocation on real devices.

### Phase 08 — Management Experience

- [ ] P08-1 impl: Dashboard cache key includes a data version/invalidation and is proven scope-safe; QA exclusion shares P06-1.
- [ ] P08-2 impl: Deep links preserve building/period/filter consistently; one shared route helper.
- [ ] P08-3 dec: Global search: whether to build it, result types, permission scope (D-10).
- [ ] P08-4 ver: Keyboard/focus/accessibility and mobile pass on representative management flows, with before/after step counts.

### Phase 09 — Automation & Performance (separate changes; each needs a decision first)

- [ ] P09-1 dec: Bank reconciliation — provider, credentials, matching policy (no integration exists; external dependency).
- [ ] P09-2 dec+impl: Payment and expiry reminders — cadence, recipients, dedupe, kill switch; reuses the notification queue.
- [ ] P09-3 ver: Confirm actual scheduler configuration (`vercel.json` declares no crons; Supabase Cron per docs).
- [ ] P09-4 ver: Performance baseline (P95, payload, query count) on fictional data; no load test on production.

### Phase 10 — Production Acceptance

- [ ] P10-1 dec: E2E tooling. No Playwright today; adding it is a dependency install needing approval.
- [ ] P10-2 ver/qa: Full lifecycle scenario in a sanitized QA building (RG-01–25 applicable rows).
- [ ] P10-3 ver: Isolated restore drill (needs S4), release sign-off and production smoke.

### Open decisions

| ID | Decision | Blocks |
| --- | --- | --- |
| D-01 | Backup plan/retention/RPO/RTO evidence source | S4, P10-3 |
| D-02 | Migration-history mechanism for manually applied versions (`migration repair` vs a record table) | S5 |
| D-03 | Required tenant/lessor fields per DOCX template | P02-3 |
| D-04 | OCR launch (consent, provider, retention, budget) | P02-4 enablement |
| D-05 | What the contract Done screen must show and which items block | P03-3 |
| D-06 | Record actual deposit receipt during quick create? | P03-4 |
| D-07 | Definition of "total collected cash" | P06-2 |
| D-08 | Multi-owner profit-sharing rules | P06-3 |
| D-09 | Push pilot buildings, latency/retry target, production sign-off | P07-1 |
| D-10 | Global search scope | P08-3 |
