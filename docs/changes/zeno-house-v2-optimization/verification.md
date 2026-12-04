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
| Backup entitlement/retention/RPO/RTO/restore drill | Unverified, R-013 open | Platform + approver, actual backup policy and isolated restore/reconciliation evidence |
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
