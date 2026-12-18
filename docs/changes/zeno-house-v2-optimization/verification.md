---
type: Verification Record
title: "Phase 00 verification and acceptance record"
status: draft
tags: [v2, phase-00, governance]
---

# Phase 00 verification and acceptance

Date: 2026-12-03 (Vietnam). Scope: documentation/governance only. Base source: `2d1d432dd954d4910b71f082819c6e9d0fc86b6c`; main ref `72f4d6091038174f437be42cf505cf9e8ca32c29`. This record is evidence, not another checklist. Execution status lives in [implementation-plan.md](./implementation-plan.md).

## Source and baseline evidence

Remote develop/main were refreshed and compared with GitHub. Source review confirmed unissue multi-write, per-request bulk-payment correlation, eight tenant-facing guard action types, service-role DB access and best-effort generic audit append. See [pinned baseline](./baseline-2026-12-03.md) and [risks](./risk-register.md) for exact references and limits. No production incident or duplicate payment was reproduced.

Baseline `npm run knowledge:check` exited 0: **378 concepts, 39 index files**. It validates OKF structure/frontmatter and index targets, not semantic correctness or all Markdown links.

## Knowledge and documentation checks

`npm run knowledge:check` exited 0 on the Phase 00 working tree: **386 concepts, 40 index files**. Separate local-target validation passed for **16 changed Markdown files and 232 existing local link targets**. ID coverage checks found all ZS-01–12, BR-001–020, R-001–015 and RG-01–25; checkbox scanning found exactly one umbrella checklist. `git diff --check` exited 0. These checks validate structure/targets and scope, not cloud behavior or external URL availability.

## CI

Baseline [CI 46899726554](https://github.com/tungnguyen10/zeno-house/actions/runs/46899726554) at the exact base SHA independently read: completed/success; job `143525682662` succeeded for install, knowledge, lint, typecheck, test and coverage upload. This is not the Phase 00 PR result.

[PR #49](https://github.com/tungnguyen10/zeno-house/pull/49) targets develop at the same pinned base; source-doc head `1409cbda675dacb4275be4c5647a3bc58d59a49f` passed [CI run 47057033908](https://github.com/tungnguyen10/zeno-house/actions/runs/47057033908). Independently queried run/job `144082882448`: completed/success for install, knowledge, lint, typecheck, test and coverage upload. Job logs show **627 test files / 4458 tests passed**. Reported coverage (billing services scope only): statements 75.75%, branches 62.35%, functions 81.07%, lines 82.07%; not whole-project coverage.

This evidence-record update is a later docs-only commit and cannot cite its own future CI result. Recheck the PR's latest head/run before merge; the PR description is updated with that final observation. Maintainer review and explicit merge approval remain pending.

Local full lint/typecheck/test execution is not claimed: the fresh isolated checkout has no installed dependency tree. No dependency installation or local app/container startup is needed for this docs-only change. The unchanged CI workflow ran the full gates on the source-doc PR head noted above; the latest evidence-record commit must have its own successful CI before merge.

## Scope and semantic review

Inspected the existing-file diff and new document contents against the immutable base. Scope check passed: **16 Markdown files only**, in `AGENTS.md` and `docs/**`; no source, migration, lockfile, generated-type, application/config or CI workflow changes. Full ID coverage, existing-change reuse, single umbrella checklist and proposed/accepted/runtime distinctions were checked. Independent read-only review found two documentation issues: deposit target mislabeled as accepted and notification rollout evidence summarized too broadly. Corrected BR-010/ownership/standards/R-007/regression to preserve accepted contract-based held-deposit semantics and require a product/finance decision on the proposed delta. Retained attributed production notification SQL/Vault/flag evidence and identified its stale unchecked SQL list, separately from open Vercel/main/device gates. Follow-up independent read-only review at `1409cbda` reported no remaining findings. It did not check CI, cloud or live behavior.

## Cloud, backup and business verification

| Gate | State / reason | Evidence needed and accountable role |
| --- | --- | --- |
| Supabase catalog, migrations, functions, RLS/grants | Not run; no target cloud session inspected | Platform maintainer, target project/revision and sanitized query results |
| Shared-DB mutation guard/allowlist, clone/outbound privacy | Not run live; source scope reviewed only | Security/platform, QA target and recipient/zero-real-write proof |
| Historical finance reconciliation/concurrency/replay | Not run; docs-only scope | Billing/finance, safe fixtures and RG-10–16/19–21 outcomes |
| Backup entitlement/retention/RPO/RTO/restore drill | Verified 2026-12-18, R-013 closed: nightly B2 backup, retention 14/56/186 days, RPO 24 h, restore drill PASS 106/106 in 1 min ([offsite-backup](../offsite-backup/verification.md)) | Platform + approver, actual backup policy and isolated restore/reconciliation evidence |
| Auth/Storage/Vercel flags, worker/cron, browser/device, production smoke | Not run; no app rollout in this PR | Domain/platform/QA, exact deployment/config and respective scenario artifacts |

These are outside Phase 00's implementation scope and remain real safety/release blockers for affected later tests, not N/A claims about system safety. Historical evidence stays attributed to its original record/date. No live data, migration, cloud setting or production branch was changed by this task.

## Acceptance boundary

Documentation delivery can be reviewable while Phase 00 acceptance is pending. Phase 00 exits only after synchronized docs, successful current CI, maintainer review and explicitly authorized merge to develop. Phase 01 business work and risky QA do not auto-start. Open P0 controls and backup evidence must be resolved/confirmed before affected live experiments. This task does not merge or authorize release.

## Safety track evidence

### S1 — atomic billing unissue (R-001), 2026-12-04

- Source: commit `1f12f8a3` (service, repository, validator, composable, tests). CI [47257976931](https://github.com/tungnguyen10/zeno-house/actions/runs/47257976931) passed at that exact head: lint, typecheck, knowledge and the full test suite.
- Local: 390 billing/composable tests passed, including new service delegation, operation-id reuse and SQL structure tests.
- Pre-approval check: the migration body and `supabase/tests/s1-billing-unissue-atomic.sql` ran together in one `BEGIN…ROLLBACK` on the shared database. 9/9 checks passed; invoice, period, audit, contract and payment counts were identical before and after; the function did not persist.
- Applied with owner approval 2026-12-04 via Management API, one file: `20261209090000_billing_unissue_atomic.sql`. Preflight: function absent, no long transactions.
- Post-migration: security invoker, `search_path=""`, execute denied to `anon` and `authenticated`, granted to `service_role`. The fixture reran 9/9 passed, with invoice, period, audit and payment counts unchanged (440 / 37 / 1059 / 415).
- Not covered: a two-session concurrent payment/unissue race (the lock order mirrors `record_bulk_payments`, but no second session was run), browser QA of the unissue dialog, and deployment of the new app code.
- Migration history: recorded by the owner-run repair below.
- Recovery: `drop function public.unissue_billing_period_atomic(uuid, uuid, text, uuid)`; no data was changed.

### S5 / D-02 — migration history repair, 2026-12-04

- Pre-repair: 134 history rows. All six versions verified present in the schema by read-only checks; none was recorded yet.
- The owner ran `supabase migration repair --status applied` on the linked production project (CLI v3.1.0) for `20261205090000`, `20261208095000`, `20261208100000`, `20261208110000`, `20261208120000` and `20261209090000`. Only history rows were written; no migration SQL was rerun and `db push` was not used. The agent sandbox could not reach the database pooler, so the agent did not run the command.
- Post-repair read-only check: 140 history rows, all six versions present, no history row without a repo file. Only `20261206090000_building_management_contact` and `20261208090000_cron_run_details_retention` remain unapplied, as intended.

### Wave 1 — source and prepared SQL, 2026-12-04

Plan: [wave-1-plan.md](./wave-1-plan.md). Executed task by task with an independent review per task and a whole-branch review. Commits `3d2fa1b8` … `9f63dcc0` on `master-implementation-plan`. Local suites passed for each task; lint, typecheck and CI have not run on these commits (sandbox cannot run ESLint; the branch push is pending), so source acceptance waits for CI at the exact head.

| Task | Result | Evidence and limits |
| --- | --- | --- |
| S2 payments (R-002) | Source done; migration prepared, **not applied** | `20261209100000_billing_payment_idempotency.sql` plus its fixture ran together in one `BEGIN…ROLLBACK` on the shared database: 6/6 checks passed (record, replay without new rows, changed payload and other actor rejected, failed batch leaves no marker, null id rejected); row counts unchanged and the function did not persist. App code returns 503 `BILLING_PAYMENT_NOT_READY` until the migration is applied, so apply the migration before deploying. Not run: a two-session concurrent retry. |
| S3 reconciliation (R-006) | Query done and run read-only | `supabase/verification/s3_financial_reconciliation.sql`: 7 checks, all 0 issues (420 non-void invoices, 409 active payments, 34 closed periods). Reported only; nothing repaired. A guard test blocks write/DDL words and multi-statement edits. |
| S7 stale cron | Migration prepared, **not applied** | `20261209110000_remove_stale_monthly_invoice_cron.sql` removed `send-monthly-invoices` only inside a rollback transaction (10 → 9 jobs, restored afterwards). QA exclusion from aggregates is still open (P06-1). |
| P03-1 request id | Source done | The request id is saved with the server draft and reused after a reload; it is replaced on an account switch; a replayed create shows a notice, and a replay for a different room shows an error and takes a new id. Not run: a browser or two-tab test. |
| P03-2 autosave status | Source done | Autosave errors are visible and cleared on the next save; the status region is always present once the draft is ready. **Not visually verified** (no browser in the sandbox). |
| P04-1 same-month billing | Successor side pinned | Tests pass for 1200 → 1280 → 1400 (successor 120 kWh) and for three tenancies (successor 80 kWh), the room override, and the legacy exclusion. The departing tenancy's 80/50/70 kWh come from the checkout operation in SQL and are not pinned here: carry to P05-3. |

Rulings made during the wave: (1) with `operation_id` present, the single-payment service skips its void/over-balance/closed-period pre-checks because the RPC re-validates them, while scope checks still run first; (2) the S3 guard test was hardened because it is the only automated guard on a query run against the shared database; (3) the review fixes were done in one dispatch, with a replay for a different room treated as an error rather than a done screen.

Deferred, low risk (owner to schedule): a replay after a payment was deleted returns fewer rows; payload fingerprint depends on JSON formatting (client resends the identical body, so no false conflict was found); `as never` RPC casts until `database.types.ts` is regenerated after apply; `useRequestId` is not a composable by name; S2 fixture check 5 accepts any error and its header comment is inaccurate; S3 check 6 would flag a QA-cloned building with closed periods and check 7 ignores `deleted_at`; the Date.now() request-id fallback is not a UUID outside secure contexts; the retry helper is per composable instance.

### Wave 1 — migrations applied with owner approval, 2026-12-04

- `20261209100000_billing_payment_idempotency.sql` applied alone via the Management API. Preflight: function absent, no long transactions; counts 440 invoices / 415 payments / 31 operations / 1059 audit events / 10 cron jobs. Post-checks: security invoker, `search_path=""`, execute denied to `anon` and `authenticated`, granted to `service_role`. The rollback-only fixture reran 6/6 passed and the counts were identical afterwards. Deploy the app code after this point (done in this order, so no 503 window).
- `20261209110000_remove_stale_monthly_invoice_cron.sql` applied alone: `send-monthly-invoices` removed, the other 9 jobs unchanged (10 → 9), checked by name and schedule.
- Migration history: the agent inserted the two rows (`20261209100000`, `20261209110000`, with the applied file text as the statement) directly into `supabase_migrations.schema_migrations` on owner instruction, because the CLI cannot reach the database pooler from the agent sandbox. Result: 142 rows, no row without a repo file; only `20261206090000` and `20261208090000` remain unapplied, as intended.
- Generated types: regenerated by the owner with the CLI over a direct connection (`supabase gen types typescript --linked`), then formatted with prettier (`--parser typescript --no-semi`) to the committed style, so the diff is additions only (new tables, columns, functions) plus three line-wrapping changes in helper types. `vue-tsc -b --noEmit` (checked to fail on a deliberate type error) reports 0 errors with the new types, and the `as never` casts for `unissue_billing_period_atomic` and `record_bulk_payments_idempotent` were removed with 0 errors. `tests/server/buildings/qa-clone-sql.test.ts` parses this file by its exact indentation, which is why the formatting step matters. Casts for the older QA clone RPC remain.
- Browser check of the contract create page (owner-shared session, `https://localhost:3000/dashboard/contracts/create`, 2026-12-04 13:05): the status region exists and is empty before the first save; after typing a note the same element shows "Đã lưu bản nháp lúc 13:05"; after a reload the note is restored and the region is empty again; the stored server draft holds a valid UUID `request_id`. The test note was removed through the UI afterwards (the draft keeps default fields only). Not tested: the "Chưa lưu được bản nháp" error state (needs a network failure), the replay notices (need a real create, forbidden on real buildings) and layout shift by measurement.

### Wave 2 — D-11 held deposit (P05-4) and turnover fixture (P05-3), source and prepared SQL, 2026-12-04

Plan: [wave-2-plan.md](./wave-2-plan.md). Executed with subagent-driven development: per-task review, a final whole-branch review on the most capable model, one fix wave and a scoped re-review (all findings addressed). Commits `9d29087f..95b62297`.

- **Read-only reconciliation** (`supabase/verification/p05_4_deposit_reconciliation.sql`, production, read-only endpoint): 31 contracts `ok`, 14 `no_receipt` (13 active + 1 terminated, total shortfall 77,550,000), 0 `partial`, 0 `over_received`, 0 `used_exceeds_received`. No data was changed. The query falls back to `contracts.deposit` when a contract has no deposit source, while runtime treats agreed as 0 in that case (no source exists for any active contract today).
- **Rollback-only fixtures on production** (each a single transaction ending in `ROLLBACK`, with both migration bodies prepended):
  - `supabase/tests/p05-4-deposit-held-received.sql`: no receipt → held 0; partial; top-up; capped at agreed; over-refund rejected by the ledger guard; receipt delete/update/insert rejected after use or after a statement; renewal moves a zero-held deposit source and the successor's held = least(agreed, predecessor + successor receipts).
  - `supabase/tests/p05-4-deposit-shortfall-ack.sql`: blocker in settlement mode only; wrong amount, blank reason, replay, conflicting replay, stale acknowledgement after a top-up, immutable table, full receipts → no blocker. It also passed with `set local role service_role`, with the actor pre-selected into a temp table because `service_role` cannot read `auth.users`.
  - `supabase/tests/p05-3-same-month-turnover.sql`: A's checkout charges only 1200 → 1280 (80 kWh); A's unpaid invoice stays in `existingDebt`; B's `handover_in` = 1280; A's preview hash unchanged after B moves in. Passed on the current schema and with the Wave 2 migrations.
  - Negative controls: without the migrations the held fixture fails CHECK 1 (held 5,000,000 instead of 0), and without the acknowledgement migration the acknowledgement fixture fails CHECK 1 (no blocker).
  - Production row counts and an md5 of every `contract_checkout%` and `renew_contract_atomic` definition were identical before and after every run.
- **Local checks**: `npx vitest run` 648 files / 4737 tests pass; `npx vue-tsc -b --noEmit` reports 0 errors. ESLint cannot run in the agent sandbox; CI runs it.
- **Rollout notes**:
  - Apply `20261210090000` and `20261210100000` in the same window, in that order. The first alone sets held to 0 for the 13 contracts without receipts but adds no blocker; the second alone fails at runtime because it needs `contract_deposit_received`.
  - The app is safe either side of the migrations: the new keys are optional, and the acknowledgement endpoint returns 503 `CHECKOUT_DEPOSIT_ACK_NOT_READY` until the RPC exists.
  - After the apply, the 13 active contracts without a deposit receipt show "Cọc đang giữ 0 ₫" with the hint "Đã nhận 0 ₫ / {agreed} theo hợp đồng". Settlement checkout for them needs a recorded receipt or a shortfall acknowledgement. The standard final bill is not blocked.
- **Not yet done**:
  - Owner approval and apply of the two migrations.
  - The migration history rows.
  - Regenerated types.
  - Capability promotion (`contract-payments.md`, `contract-checkout-settlement.md`, `contract-renewal.md`).
  - A browser check of the checkout section.
  - A two-session concurrency test (needs committed QA data, P05-2).

### Wave 2 — migrations applied with owner approval, 2026-12-04

- **Before applying:**
  - The current definitions of `contract_checkout_source_balance`, `contract_checkout_payment_guard`, `renew_contract_atomic`, `contract_checkout_preview` and `contract_checkout_get` were saved for rollback, outside the repository.
  - Preflight: no long transactions; the new functions and table were absent; counts were 46 contracts / 31 contract payments / 45 checkout sources / 2 checkouts / 142 migration rows.
- **`20261210090000_deposit_held_received_funds.sql`** was applied alone through the Management API.
  - All four functions are security invoker with `search_path=""`; execute is denied to `anon` and `authenticated` and granted to `service_role`.
  - The renewal transfer condition is present.
  - Active-contract deposit sources: 43, agreed total 113,150,000, held total 40,900,000, and 13 sources hold 0. This matches the reconciliation.
  - Counts were unchanged.
- **`20261210100000_deposit_shortfall_ack.sql`** was applied next.
  - `contract_deposit_shortfall_acks` has RLS on and no policies; `anon` and `authenticated` have no access; `service_role` can select and insert. `service_role` also keeps Supabase's default update privilege, but the immutable trigger blocks update and delete.
  - The table has 0 rows.
  - The acknowledgement RPC is execute-only for `service_role`; preview carries the blocker and the new keys, and get carries the keys.
  - Counts were unchanged.
- **After applying:** all three fixtures passed again on the applied schema (rollback-only); the acknowledgement fixture also passed as `service_role`, and counts were unchanged afterwards.
- **Migration history:** two rows were inserted directly, the same way as in Wave 1, bringing the total to 144. `20261206090000` and `20261208090000` remain intentionally unapplied.
- **Capabilities updated:**
  - [contract-payments.md](../../capabilities/contract-payments.md): received-funds held deposit and its scenarios.
  - [contract-checkout-settlement.md](../../capabilities/contract-checkout-settlement.md): the shortfall reconciliation scenario.
  - [contract-renewal.md](../../capabilities/contract-renewal.md): the deposit source always moves.
- **Still open:**
  - The owner regenerates types; then prettier-format them and drop the `as never` cast on the acknowledgement RPC call if it becomes typed.
  - Push and deploy the app.
  - Browser check of the contract detail and checkout section on one contract without a receipt and one with a full receipt, without settling anything.
- **Browser check (local dev server `https://localhost:3000` on HEAD, production database after the apply, 2026-12-04 14:50, view-only):**
  - `hd-zhpn-2026-0001` (agreed 6,950,000, no receipt): hero shows "Cọc đang giữ 0 ₫" with "Đã nhận 0 ₫ / 6.950.000 ₫ theo hợp đồng". "—" shows while loading.
  - `hd-nttt-2026-0001` (agreed 1,800,000, receipt 1,800,000): hero shows "Cọc đang giữ 1.800.000 ₫" with no hint.
  - The checkout section of the pilot building opens at the handover step. The agreed / received / held rows, the shortfall callout and the acknowledgement appear only after a return is recorded, which would write to a real contract, so they were not exercised in the browser. The database side is covered by the rollback fixtures.

### Wave 2b — deposit reconciliation screen and deposit received at create (P03-4), 2026-12-04

Plan: [wave-2b-plan.md](./wave-2b-plan.md). Executed with subagent-driven development (per-task review, final whole-branch review on the most capable model, one fix wave, scoped re-review: all addressed). Commits `aae94815..4aff90d2`.

- **Rollback dry-runs on production** of migration `20261210110000` with `supabase/tests/p03-4-deposit-reconcile.sql`. The first three runs failed and each found a real defect, fixed before review:
  - a schema-qualified `greatest`;
  - a `tenant_id` column that `contract_payments` no longer has;
  - per-contract audits colliding on the unique `audit_events.operation_id` index (now `correlation_id`).
- **Final runs:** passed as postgres and as `service_role`. The negative control fails, and counts and the `create_contract_full` definition were unchanged.
- **Read-only accounting:** the screen lists 10 contracts / 54,350,000 instead of the 14 / 77,550,000 at planning time, because the owner manually recorded 4 deposit receipts earlier the same day (`hd-zhpth-2026-0001/2/3/5`, 23,200,000). No contract with a deposit lacks a deposit source.
- **Local checks:** `npx vitest run` 655 files / 4822 tests pass; `npx vue-tsc -b --noEmit` 0 errors.
- **Applied with owner approval:** `20261210110000_deposit_reconcile_and_create_receipt.sql`.
  - Preflight: no long transactions; the live `create_contract_full` matched the base used. The old definition was saved outside the repository for rollback.
  - Post-checks: both functions are security invoker with `search_path=""` and execute only for `service_role`; counts unchanged; the fixture passes on the applied schema.
  - Migration history now has 145 rows.
- **Rollout order:** migration first (done), then the app. An app deployed before the migration would silently skip the create-time receipt.
- **Browser (local dev on HEAD, production DB, view-only):**
  - The reconciliation screen lists the 10 contracts with correct agreed/received amounts and the footer "Đã chọn 10 hợp đồng · Tổng 54.350.000 ₫". The stacked-card layout below `xl` has no clipping, after one layout fix found in this check.
  - The create form hides "Đã thu cọc" while the deposit is empty and shows "Thu đủ / Một phần / Chưa thu" (default "Thu đủ") once a deposit is typed. The test value was cleared.
  - Not verified: the ≥1280px table layout, because the agent browser viewport is about 1000px. The owner performs the actual "Xác nhận đã thu", since it records real data.

### Wave 3 — reporting data scope, scope-safe cache and finance metrics, 2026-12-04

Plan: [wave-3-plan.md](./wave-3-plan.md). Covers P06-1, P08-1 and P06-2. Commits `7fbb4d70` (plan), `928867cd`, `7982424b`, `a541f88a`, `00d6f45a`, `8795b800`, `160ac76e`, `e24cfdfe`, `288b01fe`, `3c56c913`, `2d8d8772`, `262cd571` (final-review fix wave), `0b57b8de` (admin-only scope).

- **Behavior:**
  - `data_scope` defaults to `real` for the dashboard, report and export. `qa` / `all` are admin-only (D-12); hidden buildings stay excluded in every scope.
  - Dashboard and report caches are scope-keyed and invalidated by a reporting data version. Closed reports use the normal key with a 5 min TTL; failed mutations do not bump the version.
  - A building outside the scope returns 409 `REPORT_DATA_SCOPE_MISMATCH`. The new finance block comes from `operations_report_finance_snapshot`; a failing or missing RPC degrades to `finance: null` with `console.error`.
  - Final-review fixes (`262cd571`): empty-scope empty state, and the migration uses `create function`.
- **Rollback rehearsal on production** (migration body plus `supabase/tests/p06-2-finance-metrics.sql` in one `BEGIN…ROLLBACK`): CHECK 1–8 ok, PASSED. Negative control (fixture without the migration): 42883 function does not exist. Row counts invoices / invoice_payments / contract_payments / contracts / buildings = 440 / 415 / 45 / 46 / 4, unchanged. `service_role` executed the function on all 4 real buildings (2026-11); `authenticated` got 42501. The `service_role` variant of the fixture itself could not run because `service_role` has no INSERT on `building_other_incomes` (by design).
- **Applied with owner approval 2026-12-04:** `20261211090000_operations_report_finance_snapshot.sql`, Management API, single file, never `db push`. The history row was inserted directly into `supabase_migrations.schema_migrations` (same mechanism as earlier waves; the CLI cannot reach the pooler from the sandbox): 146 rows. Grants: `anon` = false, `authenticated` = false, `service_role` = true; security invoker. The fixture re-run in `BEGIN…ROLLBACK` passed with counts unchanged.
- **Read-only parity (2026-12, 4/4 buildings):**
  - `deposit_held_now` = Σ `greatest(contract_checkout_source_balance, 0)`: matches.
  - `deposit_receipts` = Σ deposit `contract_payments` by `paid_at`: matches.
  - `period_deposit_offset + period_credit_offset` = Σ non-cash invoice payments of the period: matches.
  - Total held across buildings is 123,850,000, equal to total deposit receipts. Nothing was repaired.
- **Local checks:** `npx vitest run` 665 files / 4910 tests pass; `npx vue-tsc -b --noEmit` 0 errors. `npm run knowledge:check` (392 concepts, 40 index files) and `git diff --check` pass on the docs commit.
- **Browser (https://localhost:3000, view-only, before the migration was applied):** the report renders the fallback "Chỉ số dòng tiền đang được cập nhật." and the new captions; the dashboard is unchanged and shows no scope selector (production has no QA building).
- **Browser (https://localhost:3000, view-only, admin, 2026-12-04, after the migration):** the operations report for building Nguyen Thanh Tung, 12/2026 renders the finance section with all three blocks (Thu theo kỳ hóa đơn / Dòng tiền trong tháng / Tiền cọc). "Cọc đang giữ" = 18.700.000 ₫ with "Tính đến 18:29 04/12", equal to the read-only parity value for that building; captions present.
- **Not verified:**
  - The Excel export file with the finance section was not opened in the browser.
  - QA scope behavior (`real` excludes, `qa` / `all` include, `qa-` filename) with a real QA clone.
  - CI: pending until the owner pushes.
  - A pre-existing hydration mismatch on the operations-report header description was observed; it was not introduced by Wave 3.

### Wave 4 — move-in and contract, 2026-12-04

Plan: [wave-4-plan.md](./wave-4-plan.md). Covers P02-2, P02-3, P03-3 and P04-3 (P03-4 was done in Wave 2b). **No migration.** Commits `b46a4897` (plan), `27690446`, `0e0e7d01`, `ad62e7e5`, `59e94cea`, `6a557d07`, `8eee50b6`, `12d0c083`, `6aafd4b7`, `5cd98aac`, `83822387` (final-review fixes).

- **Behavior:**
  - Tenant codes: a `tenants_code_uq` collision is retried up to 3 attempts with a recomputed code, so a same-name, same-identity race ends as `TENANT_DUPLICATE` / `TENANT_IDENTITY_CONFLICT`; exhaustion returns retryable 409 `TENANT_CODE_CONFLICT`.
  - DOCX: each template declares `requiredFields`; check, preview, issue and readiness evaluate the same rules. 422 `CONTRACT_DOCUMENT_INCOMPLETE` lists `missing` and `template`. New codes: `building.address`, `room.number`, `invoice_profile.bank_name`, `invoice_profile.account_holder`, `invoice_profile.account_number`. The appendix template requires only lessor and tenant identity. Contract creation is never blocked.
  - Done screen: `GET /api/contracts/:id/move-in-status` (`contracts.read` + building read scope) feeds a checklist of deposit, DOCX, portal account and handover; `unavailable` is neutral; loading and error show nothing as done. Portal state needs `tenant.account.provision` and full tenant access. The detail page scrolls once to its `#hash`.
  - Billing: meter-scoped draft codes carry `meta.meter_type`; the exception review lists blockers then warnings with human labels, one action per code, widens the filter when the row is hidden, and focuses the mobile card input.
  - Final-review fixes (`83822387`): contract-detail hash scroll made a one-shot composable (`useInitialSectionScroll`, hydration TDZ); handover with nothing metered is `not_required` ("Không cần ghi số bàn giao"); checklist skeleton while status is not loaded; pending DOCX reads "Đang tạo file DOCX"; an empty building id rate link falls back to the row detail.
- **Rulings R1–R12** (wave-4-plan.md, applied as recommended): R1 primary tenant only; R2 deposit done when received ≥ agreed (agreed 0 → `not_required`); R3 handover from metered utilities; R4 DOCX done at `issued` or `signed`; R5 missing permission → `unavailable`; R6 three code attempts then 409; R7 no new unique index; R8 appendix rules identity only; R9 new contract-template rules; R10 exception review rows = rows needing a draft decision; R11 rate blockers link to building settings `#basics`; R12 no per-field DOCX fix links (Wave 5, P08-2).
- **R3 owner answer:** not given; the owner allowed the run to continue. Applied with a refinement (nothing metered → `not_required`) and recorded as **D-13**, "applied, owner may revisit".
- **Local checks:** `npx vitest run` 676 files / 4982 tests pass; `npx vue-tsc -b --noEmit` 0 errors. Per-task targeted evidence:
  - Task 1: tenant identity repository suites, 21 files / 250 tests pass (5 new cases red then green); controller-only SQL fixture passed rollback-only on production.
  - Task 2: `npx vitest run tests/server/contract-documents`, 7 files / 50 tests pass.
  - Task 3: contract document readiness suites, 45 files / 371 tests pass.
  - Task 4: move-in-status 11/11; related suites 44 files / 403 tests pass.
  - Task 5: move-in checklist composable and component tests, 2 files / 7 tests pass.
  - Task 6: `npx vitest run tests/utils/contract-section-hash.test.ts tests/pages`, 60 files / 464 tests pass.
  - Task 7: `npx vitest run tests/server/billing`, 57 files / 381 tests pass.
  - Task 8: `tests/utils/billing-draft-exceptions.test.ts`, 4/4 pass.
  - Task 9: `tests/components/billing` plus workspace performance, 59 tests pass.
  - Final fixes: focused vitest 83 files / 572 tests pass.
  - Docs: `npm run knowledge:check` 393 concepts / 40 index files; `git diff --check` clean. ESLint could not run in the sandbox. **CI pending** (the owner pushes).
- **Controller SQL evidence (production, read-only plus one rollback fixture):**
  - Rechecks: `tenants_code_uq`, `tenants_id_number_uq`, `tenants_phone_uq` unchanged; `contract_deposit_received` exists; 0 duplicate phones or ID numbers among 64 tenants; all 4 buildings have complete invoice bank details and room numbers, so the new DOCX rules block nothing; 0 QA buildings.
  - `supabase/tests/p02-2-tenant-identity-index-order.sql` in one `BEGIN…ROLLBACK`: PASSED (CHECK 1 `tenants_code_uq` reports first, CHECK 2, CHECK 3). Negative control (CHECK 1 expecting `tenants_phone_uq`) failed with "CHECK 1 FAILED: reported by tenants_code_uq". Tenants 64 before and after; 0 tenants with code `zz-2099-%`.
- **Browser (https://localhost:3000, view-only, admin):** contract detail `hd-nttt-2026-0001#payments`, reloaded, scrolls to "Thanh toán hợp đồng" — done.
- **Not verified (pending, needs writes or a QA building; no QA building exists):**
  - Done screen after create (partial deposit, DOCX, portal, handover), DOCX issue and download, `?provision=` / `?q=` on tenant accounts, `#documents` / `#meter-readings` scroll.
  - Billing exception review panel (no draft period exists), including 375 px.
  - Two-tab quick-create with the same phone (R-008 stays open).
  - CI.
- **Deferred:** setup readiness vs DOCX invoice fields (Wave 5); bulk import identity conflicts still report `unexpected_error` (pre-existing).

### Wave 5 — deep links, scoped search and profit sharing, 2026-12-05

Plan: [wave-5-plan.md](./wave-5-plan.md). Covers P08-2, P08-3 and P06-3 plus the Wave 4 readiness deferral. Three migrations, applied one file at a time with owner approval. Commits `4403352b` (plan), `7ab21f3e` (amendment), `4f27f6cd` (T1), `76760887`, `5c466ffb` (T2), `622ed5d5` (T3), `04daa5a7`, `64d55ed6` (T3a), `f0a5ae7c`, `99243819` (T4), `2a1f94c2` (T5), `8a28c332`, `385c5e4d` (T6), `cb722324`, `746c1789`, `2827a640` (T7), `f9251400` (T8), `a03c5580` (T9), `ac572483`, `f1e58be7` (T10), `e3b22e71` (T11), `b9aab013`, `aa09954f` (final-review fixes), `0c1ceb5f` (lint).

- **Behavior:**
  - Deep links: one route helper (`app/utils/routes/context.ts`) owns `building_id`, `period_year`, `period_month` and `data_scope`; legacy `building` / `year` are read-only; URL sync uses `router.replace`; a guard test blocks raw `/dashboard/...?` literals. The broken `?building=<slug>` links on the building page now use `building_id`. `data_scope` is ignored without `reporting.qa-scope`.
  - Search: `GET /api/search` for buildings, rooms, tenants, contracts and invoices, accent-insensitive through `unaccent`, scoped by explicit ids resolved in the service; email and ID number only for full-access tenants; header dialog on `Ctrl/⌘ K`. The API performance plugin no longer logs the query string.
  - Profit sharing: six tables and four RPCs; ratios in basis points totalling 10000, remainder recipient, accrual-basis distributable, admin-only lock, recorded and voidable distributions, no automatic payout; stable `PROFIT_SHARE_*` codes. Profit-sharing audit events are hidden from callers without `profit-sharing.read`.
  - Readiness: contract readiness adds `building.address` and the three `invoice_profile.bank_*` / `account_*` codes, kept in sync with the DOCX template rules by a coverage test.
- **Owner decisions (2026-12-04), recorded as D-14:** R5 accent-insensitive search via `unaccent`; R9 owners assigned to the building edit ratios and record/void, lock is admin-only; R10 accrual basis. Other rulings R1–R4, R6–R8, R11–R16 applied as plan defaults. Controller rulings: Task 4 fixed the uncancelled debounce instead of the plan's guard-in-run design; Task 6 kept the stricter void/supersede CHECK that requires a reason; Task 7 re-checks report lock and `closed_at` on distribution create (`REPORT_OPEN` / `REPORT_CHANGED`) and allows void on a reopened month; Task 10 fixed test stubs, not the design; Task 11 uses a `UiSelect` for the remainder recipient; final review: distribution create also rejects when the live applied reserve accrual differs from the allocation's (service flags stale), and "Xem tất cả" is hidden for accent-less terms.
- **Local checks:** `npx vitest run` 701 files / 5147 tests pass; `npx vue-tsc -b --noEmit` 0 errors (both re-run on the final tree when this record was written); the lint residual was fixed in `0c1ceb5f` (ESLint cannot run in the sandbox). Per-task targeted counts were not recorded; the full-suite count above is the authoritative total. `npm run knowledge:check` passes (see the Wave 5 docs commit). **CI pending** (the owner pushes).
- **Controller SQL evidence (production, Management API):**
  - Preflight (read-only): `unaccent` installed in `public`, folds `Nguyễn Đông` to `Nguyen Dong`; no `search_*` function, `building_profit_*` table or `profit_share*` function; `idx_audit_events_operation` unique; the report close lock still `operations-report:%s:%s:%s`; latest migration `20261211090000`.
  - Rollback-only fixtures (`BEGIN … ROLLBACK`) before apply, production clean (0 objects) after each:
    - `supabase/tests/p08-3-global-search.sql`: passed. Negative controls fail as expected: no migration (`search_fold` missing); building scope forced to true (CHECK 2); room scope forced to true (CHECK 3/7); full-tenant forced to true (CHECK 4).
    - `supabase/tests/p06-3-profit-sharing-schema.sql`: the first run found a syntax error (extra parenthesis, fixed in `385c5e4d`); then passed. Negative controls fail: no migration; distributable CHECK removed; remainder unique made non-partial (23505); audit type missing (23514).
    - `supabase/tests/p06-3-profit-sharing-rpcs.sql`: the first run found a PL/pgSQL CASE-inside-IF parse error (fixed in `746c1789`); then passed. Twelve mutation negatives fail as expected: ratio total, admin-only lock, stale close, over-distribution, supersede with distributions, plan change under an allocation, floor changed to ceil, assignment check mutated, `REPORT_OPEN`, `REPORT_CHANGED`, missing `expected_closed_at`, accrual drift (CHECK 16).
  - Migrations applied with owner approval of each file, in order:
    1. `20261212080000_global_search_unaccent`: `search_fold`, `search_core_entities`; `security invoker`, `search_path = ''`; execute `anon` false, `authenticated` false, `service_role` true.
    2. `20261212090000_profit_sharing_schema`: six tables, RLS on, `select` for `service_role` only (no insert), nothing for `anon` / `authenticated`; `audit_events_entity_type_check` keeps every previous type and adds `building_profit_share_plan`, `building_profit_allocation`, `building_profit_distribution`; `audit_events` stays at 940 rows.
    3. `20261212100000_profit_sharing_rpcs`: `save_profit_share_plan`, `lock_profit_allocation`, `mutate_profit_distribution` (`security definer`), `profit_share_split` (`security invoker`); `search_path = ''`; execute `service_role` only.
  - Migration history 146 → 149 rows (max `20261212100000`). After apply, all three fixtures (fixture body only, rolled back) passed again; 0 shareholders, 0 allocations, `audit_events` 940. The `explain analyze` of `search_core_entities` was not recorded in the controller evidence; it stays pending.
- **Browser (https://localhost:3000, view-only, admin, dark, about 1280 px):** `Ctrl/⌘ K` opens "Tìm kiếm" with the idle hint; `dao duy` returns "Zeno House Đào Duy Anh" (accent-insensitive) and "Xem tất cả" is hidden for the accent-less term; before the search migration the dialog showed the error state "Không tìm được. Thử lại sau." The operations report deep link `?period_year=2026&period_month=11` restored Tháng 11/2026; "Chia lợi nhuận · Tạm tính" shows "Chưa có tỷ lệ chia cho tháng này" and "Thiết lập tỷ lệ"; the plan modal opens (month/year, shareholder, %, remainder recipient, total, note; save disabled until valid) and cancel returns focus to the trigger. No writes were made. The operations report header hydration mismatch is pre-existing.
- **Not verified (pending; needs writes, a QA building or extra accounts; no QA building exists):** saving a plan, locking, recording and voiding a payout, the 409 over-payout copy, owner and manager two-account checks (an owner never seeing another building; no lock button for owners; an owner opening an admin's `?data_scope=qa` link), building-page "Xem phòng" / "Xem hợp đồng", copied-link and Back restore, tenant/contract/invoice search checks with and without diacritics, 375 and 768 px, light theme, readiness on a complete building, and CI.
- **Deferred (tracked in [risk-register.md](./risk-register.md) R-016 to R-018 or noted here):**
  - RLS `audit_events_manager_select` still lets managers read profit-sharing audit rows through direct PostgREST (R-016; 0 managers in production).
  - `server/utils/ai-telemetry.ts` logs the query string (R-017).
  - No written rollback SQL for the two profit-sharing migrations; restoring the old audit check after profit-sharing audit rows exist needs `NOT VALID` (R-018).
  - The `p08-3` fixture has no contract or invoice scope assertions; list `q` filters stay accent-sensitive; `UiConfirmModal` has no non-danger variant (the lock confirm is red; a design-system decision); the plan modal default month knows only the viewed month's allocation; `app/types/database.types.ts` is not regenerated for the new tables and RPCs (typed local clients / `as never` until the documented generator is run).


### Wave 5b — follow-ups and QA verification, 2026-12-05

Plan: [wave-5b-plan.md](./wave-5b-plan.md); rollback SQL: [wave-5-rollback.md](./wave-5-rollback.md). Executed with subagent-driven development (per-task review, a final review on the most capable model, one fix wave and a re-review). Commits `c3109cfe` (R-017), `d0e2e75f` (R-016 policies), `41e34d10` (rollback SQL), `633f13cb`, `59877c57`, `81c09716`, `cdd6aa32`, `df4d143d` (accent-insensitive lists), `8c2f4cb1` (confirm variant), `03123a2d` (types), `fb9f1ae6` (casts), `5378489a` (final fixes F1, F2), `80e05d3e` (rollback hardening).

- **Local checks (final tree):** `npx vitest run` 707 files / 5196 tests pass; `npx vue-tsc -b --noEmit` 0 errors; `npm run knowledge:check` run with this record. **CI pending** until the owner pushes.
- **Owner decisions:** recorded as D-15.
- **Migrations applied to production with owner approval of each file, one at a time:** `20261213080000_audit_policy_scope` (history 150; policies are `admin_all` plus `*_manager_select_assigned`; `authenticated` has no select) and `20261213090000_list_search_match_ids` (history 151; `search_match_ids`, grants ok). Each had a rollback-only fixture that passed before and after apply; negative controls fail as expected (the audit-policy fixture with three, the search fixture with all scope and sensitive-field mutations). Post-apply fixtures passed.
- **Rollback dry-runs (rollback-only):** blocks 3 to 6 succeeded with nothing persisted; section 2 passed after the second apply; after hardening, sections 2 and 3 passed and section 5 stops with `R018_TABLES_NOT_EMPTY` while QA rows exist, as designed.
- **Types:** `app/types/database.types.ts` regenerated through the Management API typegen (the Supabase CLI was blocked by the sandbox). Diff +486/-36; all 36 removals retype `contract_browse_rows` / `invoice_browse_rows` columns as nullable (generator view inference, not schema drift). Repositories now use the generated types.
- **Read-only checks (admin, about 1668 px):** palette `nguyen` groups buildings, tenants and contracts with name and code only, "Xem tất cả" links keep `q`; tenants `q=nguyen` and `q=Nguyễn` return the same 19 rows; `q=dao duy` finds "Zeno House Đào Duy Anh"; contracts `q=tien` finds 2; invoices `tenant_search=tien` for 11/2026 finds 2; profit-sharing empty state in dark and light; no hydration warning on the report; building links keep `building_id`. `search_core_entities` took 84.7 ms and `search_match_ids` 5.2 ms (rollback, `explain analyze`).
- **QA building:** a clone of a source building was created as "QA - Nguyen Thanh Tung" (id `343e9488-b22e-4a29-bb8b-ee684a0b654d`; the first choice failed, F4): QA flag set, fake address, 14 of 14 tenants renamed with fake phone and email and no ID number, `auto_send` off, no invoice profile. Real buildings were identical before and after. The copied owner assignment was removed. Archived at the end: status `inactive` and `is_hidden` true, 0 assignments, 0 active distributions; palette search finds nothing.
- **Profit-sharing browser check (admin, QA building, `data_scope=qa`, steps 1 to 7 and 11):** deep link restored the QA building; closed QA report 11/2026 with profit 25,353,000 and reserve 0 %; saved plan 60 % remainder and 40 % gave 15,211,800 and 10,141,200 (sum 25,353,000); the lock confirm is a primary button (light theme checked); allocation lines match; over-amount shows "Số tiền vượt phần còn lại" with submit disabled, 0 is disabled, a double-click records one distribution; void without reason shows "Nhập lý do" with `aria-invalid`, with a reason it is voided and struck through; reopening the report shows "Báo cáo đã thay đổi" and hides record buttons; re-lock on an open report returns 409 "Báo cáo tháng chưa chốt. Chốt báo cáo trước khi chốt số chia."; after closing, re-lock with a reason supersedes the old allocation; viewing 10/2026 defaults the plan modal to the month after the latest allocation with a hint. Audit rows exist for clone, assignment removal, report close and reopen, plan saved, allocation locked twice, distribution recorded and voided.
- **Access checks (API level with an owner and a manager test account assigned only to the QA building; no browser logout was possible):** both see only the QA building in `/api/buildings`; a real building report returns 404; the QA report with `data_scope=qa` returns 403 "Chỉ quản trị viên được xem dữ liệu QA." (D-12); profit-sharing returns 403 for the owner (R16/R12 default) and the manager; `/api/audit` for the QA building returns 11 rows with profit-sharing events for the owner and 6 rows with none for the manager; search `nguyen` returns only the QA building, `dao duy` nothing, and tenant items carry no PII keys; direct PostgREST on `audit_events`, `billing_audit_events`, `building_profit_allocations` and `building_profit_distributions` returns 42501 for both (R-016 holds live). The manager token read 5 buildings through `/rest/v1/buildings` (R-019). Both test users were then hard-deleted (0 live managers) and password sign-in fails; a deleted manager's old token kept reading buildings until expiry (F7, R-019). Passwords and tokens were never recorded.
- **Findings and triage (final review):** F1 (raw English Zod text in the plan modal) and F2 (re-lock button shown on an open report) fixed in `5378489a`; rollback doc hardened in `80e05d3e` (locks first, idempotent policy restore, checks). F3 theme hydration mismatch after a theme switch, F6 plain-text password field (recheck whether components set `type=password`), F8 buildings list ignoring `include_hidden`, and the deferred minors move to Wave 6. F4 clone failure on legacy handover readings (R-020, owner: Wave 6), F5 building detail occupancy 0 versus dashboard 5/5 (R-021), F7 (R-019), Task 8 URL length (R-022) and the NOT VALID permanence (R-018 residual) are in the [risk register](./risk-register.md).
- **Pending (not run, with reasons):** Task 13 steps 8 to 10 (Done screen, DOCX, R-008 two-tab quick-create, billing draft exception panel) need contract configuration of the QA building (15 fields) and reliable browser input; 375 px and 768 px widths (the browser tools could not resize); Excel export download (cannot be opened here); CI. **All except CI were run in the follow-up below.**

### Wave 5b QA follow-up — pending checks, 2026-12-05

**Setup:**
- A temporary owner account was assigned only to the QA building `343e9488…`. The building was reactivated (unhidden by the admin, set to `active` by the owner account).
- Through the app API, the account filled fake lessor data (14 contract profile fields) and a fake invoice profile with a QR image. Readiness then reported contract `ready` and billing `ready`.
- It also added rooms QA901 to QA905.

**Done screen (admin browser):**
- The wizard applied the building defaults (12 months, deposit equal to one month's rent). With tenant identity missing, it warned about the DOCX and hid "Tạo & xuất DOCX".
- Quick-creating the fictional tenant "QA Khách 5c" with a partial deposit of 1,000,000 of 3,000,000 created `hd-qa343e9488-2026-0001`.
- The Done screen showed:
  - deposit "Cần làm", 1,000,000 of 3,000,000 received, 2,000,000 outstanding;
  - DOCX "Cần làm", listing the missing fields;
  - portal account "Cần làm", linked to `?provision=qk5-2026-0001`;
  - handover "Đã xong".
- "Mở tài liệu" scrolled to `#documents`. Minor: the section tab bar still highlights "Tổng quan".

**DOCX:**
- After the tenant identity was filled, the issue dialog said the data was complete, and "Phát hành" issued version 1 (`issued`, 82,354 bytes).
- The file downloaded through the signed URL:
  - its sha256 matched the stored value and it is a valid zip;
  - it contains the tenant, lessor, room, rent and bank values;
  - it has no leftover `{}`, `undefined` or `null`.
- Move-in status changed to document `done`.

**R-008 (API, concurrent threads, QA rooms only):**
- Two quick-creates with the same phone: one 201, one 409 `TENANT_DUPLICATE`.
- A busy roommate: 409, nothing written.
- Two tabs on the same room: one 201, one 409.
- Two concurrent retries with the same request id: one contract, returned to both.
- **Defect:** a sequential retry after the first request committed returned 409 from the service pre-checks instead of the replay.
  - Fixed in `ContractService.create`, with a new `AuditOperationRepository.findByKey` lookup and service tests.
  - Retested live: the replay returns the same contract, still one contract and one audit row; a new request id on the same room is still rejected with 409.
  - An independent code review found no issues.
- Browser: switching the wizard room from QA904 (3,500,000) to QA905 (4,200,000) replaced both rent and deposit.

**Billing draft exception panel (QA 12/2026, opened by the temporary owner):**
- It showed "34 lỗi chặn" (17 contracts × electricity and water), expanded by default.
- "Nhập chỉ số" focused the matching meter input.
- One reading autosaved: "Đã lưu 1 chỉ số", 1/34, panel at 33 blockers.
- The "giảm hơn 50%" hint appears only while typing.

**375 and 768 px:**
- Pages were checked through a temporary same-origin page that embedded each one in an iframe; the file was deleted and not committed.
- The billing period at 375 and 768 px and the contract detail at 375 px lay out without horizontal overflow: titles wrap and filter tabs scroll.
- Minor: the floating AI chat button covers the start of the exception panel header at some scroll positions.

**Excel export (operations report, QA building 11/2026):**
- The temporary account was raised to admin for this step only, then set back to owner.
- `data_scope=qa` and `all` returned an xlsx named `bao-cao-van-hanh-qa-…`; `real` returned 409 (D-12).
- Opened with exceljs:
  - the title carries "— DỮ LIỆU QA";
  - the overview and the three finance blocks are present;
  - "Cọc đang giữ" is 25,700,000, which equals the 17 deposit receipts of the building (no offsets or refunds).

**Cleanup:**
- The QA building was set `inactive` and hidden again; the assignment and the temporary user were deleted.
- The admin's contract-create draft, which held only QA905, was deleted.
- Real buildings, contracts, rooms, invoices, tenants and both profile tables hash the same before and after; auth users are back at 10.
- Note on F7: the admin-role JWT issued during the export step stays valid until it expires, even though the user is deleted (R-019).
