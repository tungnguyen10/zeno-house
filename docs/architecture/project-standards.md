---
type: Engineering Standard
title: "ZENO House Project Standards ZS-01–ZS-12"
status: stable
tags: [v2, phase-00, governance]
---

# Project Standards

Applies project-wide to developers and coding agents: features, fixes, UI, refactors, migrations, automation and AI. Security and data integrity cannot be traded for simplicity, performance or cost. This document governs engineering decisions; accepted behavior remains in [capabilities](../capabilities/index.md). It does not certify that existing implementation already meets every standard.

Preserve the modular monolith, existing design system and OKF v0.2 `docs/**` root. [Architecture rules](./rules.md), [auth boundaries](./auth-permissions.md) and [workflow](../workflow.md) remain authoritative for their details. V2 excludes Commercial SaaS, subscriptions, speculative organization isolation and rewrites of working modules.

## Twelve standards and review evidence

| ID | Standard | Required decision or behavior | Review evidence |
| --- | --- | --- | --- |
| ZS-01 | Product-first | Name the actor, operational problem, As-is, To-be and lifecycle impact. Preserve working behavior; scope out commercial features. | Problem, Keep/Improve/Missing assessment, acceptance scenarios |
| ZS-02 | Simplicity | Reduce repeated entry and navigation; prefill trusted defaults; progressively disclose optional fields. Confirm consequential actions and preserve recoverable input. | Before/after journey, required fields, contextual errors and measured task time |
| ZS-03 | Reusability | Inspect existing component, composable, validator, service, repository and RPC before adding one. Reuse shared responsibility, not superficial similarity. | Existing implementation links and reason for each new abstraction |
| ZS-04 | Consistency | Use one vocabulary, financial formula and status policy per business concept. Preserve building/period context, DTOs, design tokens and error envelopes. | Cross-module scenarios and affected UI states |
| ZS-05 | Security | Validate sessions/account state, capabilities, building and tenant scope on the server. Deny by default; prevent IDOR/BOLA. Restrict private files, signed URLs, secrets, PII, caches, workers and external tools. | Positive/negative actor-resource matrix, RPC grants/RLS and private-storage checks where affected |
| ZS-06 | Data Integrity | Identify data owner, defaults versus confirmed snapshots and legal transitions. Critical DB mutations, money and their mandated audit commit atomically; preserve history and source links. | Rollback, duplicate retry, stale input, concurrency and reconciliation evidence |
| ZS-07 | Reliability | Handle timeout, lost response, double submit, disconnected sessions and provider/job failure without false success. Provide bounded retry, recovery and explicit unknown outcomes. | Failure injection and recovery results, monitoring, backup/restore evidence |
| ZS-08 | Performance | Measure representative workflows and P95 latency before optimizing. Use pagination, bounded batches, appropriate indexes and scoped caches only for demonstrated bottlenecks. | Dataset/device/network, before/after measurements and task-specific budgets |
| ZS-09 | Maintainability | Retain page → composable → API → service → repository layering, shared Zod validation and row-to-DTO mappers. Keep business rules out of UI/repositories; use typed contracts and deterministic tests. | Focused diff, ownership review, tests/typecheck/lint; no arbitrary line-count refactors |
| ZS-10 | Scalability | Support multiple buildings, owners and payment configurations without speculative infrastructure. Prefer the existing modular monolith; introduce complexity only for measured needs. | Growth constraint, compatibility and simpler alternatives considered |
| ZS-11 | Cost Efficiency | Reuse Nuxt/Nitro, Supabase, Vercel and npm infrastructure. Reduce overfetch, requests, storage and AI usage before increasing capacity. Budget external calls and workers. | Measured usage/cost; upgrade when security, backup or reliability requires it |
| ZS-12 | Verification | Separate source, automated tests, cloud SQL, browser/device and deployed smoke evidence. Report pass/fail/pending/blocked/N/A truthfully at the exact revision. | Verification record with command, revision, environment, outcome and remaining gates |

## Security, integrity and recovery requirements

Repository access uses a service-role client: RLS is a safety net for direct access, not authorization for these queries. Every service operation must enforce capability and resource scope. Check exports, bulk actions, background jobs, file download and tenant/roommate routes as well as CRUD. Keep secrets server-only, redact identity/financial data from logs, scope caches by user/resource and clear sensitive PWA/session state on account change. Authenticate webhooks/internal workers and resist replay. Review dependency vulnerabilities for affected changes; do not imply a dedicated scanner exists merely because CI passed.

Contract create/renew/return, invoice issue/unissue, payment/undo, period close, deposit allocation/refund and profit distribution require atomicity, stable replay handling, audit and concurrency protection appropriate to the operation. Distinguish agreed deposit and receipt records without redefining the accepted held-deposit formula. Current [contract-payments](../capabilities/contract-payments.md) derives held deposit from `contracts.deposit` minus allocations/refunds, treats it as held from creation, and excludes deposit receipts from that balance. A proposed actual-received-funds model conflicts with this rule and requires a product/finance decision before implementation (V2 R-007/BR-010); distinguish revenue, collection, outstanding debt, refundable balance and operating expense. Never silently rewrite historical money data. Across Auth, Storage and DB, use durable intent, idempotent completion, reconciliation and compensation; do not pretend a cross-system transaction exists.

## Shared database and migration policy

Local and production share Supabase. QA buildings use the same business services and may participate in schedulers, but development writes must stay within an explicitly authorized QA scope and outbound email/push must reach test recipients only. Verify guard coverage and allowlists before live writes; the current tenant-facing guard is not a universal mutation guard. QA clones require PII, bank/profile/snapshot and asset review. Real aggregate reports should exclude QA by default as a **target requiring implementation verification**, not a claim about current reports. Never run destructive/load tests on real data. A QA building is not a backup or migration rehearsal environment.

Follow accepted [database change control](../capabilities/database-change-control.md): reviewed SQL in `supabase/migrations/`, manual Supabase Dashboard SQL Editor execution; no automatic `supabase db push`. Document compatibility, object/grant/RLS changes, scoped backfill, verification queries and rollback/forward-fix before execution. Obtain explicit approval for destructive changes and historical repair. Regenerate database types after verified schema changes; never edit them by hand. Phase 00 requires no schema or data changes.

### Production database safety policy (owner-approved 2026-12-04)

There is one shared production Supabase database and no separate staging. Security and data integrity are mandatory gates and are never skipped for schedule.

| Activity | Allowed? | Conditions |
| --- | --- | --- |
| Read-only queries (analysis, preflight, verification, reconciliation) | Yes | Bounded load; aggregate or redact sensitive data in results |
| Additive, backward-compatible migration | Yes, after per-file approval | SQL, dependency, lock-impact, recovery and verification review first |
| Fixture tests in `BEGIN … ROLLBACK` | Yes | Short `lock_timeout`/`statement_timeout`; must not touch real data or trigger email, push, webhook or other external side effects |
| Full business testing inside a sanitized QA building | Yes | Fictional data only; same schema and business logic as real buildings |
| Development or Preview writes to a real building | No | — |
| Data repair, backfill, destructive SQL, RLS/grant changes, behavior change of a critical RPC/trigger | Only with separate explicit approval | Never as part of an additive migration |
| `supabase db push` against shared production | No | — |
| Test notifications to real tenants; edits to historical financial data | No | — |

Agent migration procedure, applied one file at a time through the Supabase Management API after owner approval of that specific file (fall back to prepared SQL for the owner's SQL Editor if the API is unavailable):

1. Inspect current schema and migration history.
2. Review SQL, dependencies, backward compatibility and lock impact.
3. Run read-only preflight.
4. Present the change, risk and recovery plan.
5. Wait for owner approval.
6. Apply the single file.
7. Run post-migration verification.
8. Check RLS, grants, constraints and related RPCs.
9. Regenerate database types when the schema changed.
10. Record results in the change `verification.md` and in the agreed migration history.

If any step fails, stop, report the cause and propose recovery. Every change carries verification evidence and a recovery path proportional to its risk.

## UI, automation and performance

Use the existing UI quality workflow in `AGENTS.md`. Verify mobile/tablet/desktop, keyboard/focus/labels/contrast, loading/empty/error/success/disabled/offline states, unsaved changes and contextual validation when affected. Draft restoration must not overwrite a different room/building context.

AI reuses authenticated capability-filtered domain services. Plan/preview then explicit authenticated confirmation for consequential mutations; validate model output, scope tools, redact PII, retain audit, bound quota/time/cost, provide fallback and a kill switch. AI may not independently change contracts, delete data, refund money or grant access.

Initial **proposed measurement targets**, not measured results or unconditional release thresholds: LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1; ordinary read API P95 ≤500 ms, ordinary mutation ≤1 s, dashboard ≤1.5 s; search debounce 250–300 ms and interaction feedback <100 ms. Bulk billing, DOCX, exports and AI need separate dataset-specific budgets. Initial UX hypotheses: setup 20 rooms in 10 min, tenant quick create 30–60 s, contract + DOCX 3 min, renewal 1 min, billing preparation after readings 5 min, payment 10 s, settlement after complete inputs 3 min, tenant debt within two actions. Measure baseline and after-change results before claiming improvement.

## Risk classification and Definition of Ready

| Level | Trigger | Required depth |
| --- | --- | --- |
| L0 Critical | Money, authorization, identity privacy, incompatible migration | Full affected-rule specification, security/integrity matrix, failure/retry/concurrency and recovery plan |
| L1 High | Contract, billing, checkout, portal workflow | Design, implementation plan, cross-module E2E and relevant security tests |
| L2 Standard | Scoped CRUD, filtering, search, forms | Scoped delta and focused regression |
| L3 Low | Documentation, copy, minor layout without behavior change | Scoped review, links/knowledge validation; visual QA when rendered UI changes |

Use the highest applicable level; a financial label typo remains L3 if calculations and behavior are unchanged. Ready means: named actor/outcome; pinned latest source and accepted capability; As-is/To-be and explicit scope; owner/default/snapshot rules; dependencies and existing change reuse; risk/security/financial impacts; independently testable acceptance scenarios; one canonical implementation checklist; safe verification environment and recovery plan for risky actions. Record unresolved decisions before dependent implementation.

## Definition of Done and evidence levels

Done means scoped implementation and documentation agree, acceptance scenarios have evidence, required checks passed at the reviewed revision, and an appropriate review accepted the result. Record each applicable gate with evidence; N/A needs a reason. Failed/blocked/pending is not passed. Follow `develop` for review and `main` for production; preserve existing release/version workflow. Merge and release require their own authorization and gates. Never suppress validation or skip a test to make CI green.

| Level | Evidence |
| --- | --- |
| V1 | Source/static review, knowledge, lint/typecheck |
| V2 | Unit tests |
| V3 | Service/integration tests |
| V4 | Actual target DB/RPC/RLS/grants verification |
| V5 | Business lifecycle E2E |
| V6 | Security/retry/concurrency/failure injection |
| V7 | Browser/device/visual/accessibility QA |
| V8 | Deployed production smoke and release sign-off |

These levels describe evidence types, not a claim that every change needs all eight. For docs-only Phase 00, V1 and CI apply; live business/DB/browser execution is outside this PR and retained as future gates in the [verification record](../changes/zeno-house-v2-optimization/verification.md). Accepted capabilities change only after behavioral acceptance; active plans remain proposals. Keep a single execution checklist per change, links instead of copies, and preserve history. Optional 0–5 assessments require evidence per criterion; no aggregate score substitutes for a release gate.
