---
type: Change Design
title: "V2 risk register and safety track"
status: draft
tags: [v2, phase-00, governance]
---

# Risk register and safety track

Evidence is pinned by the [baseline](./baseline-2026-12-03.md). All risks below remain **open**; none is claimed reproduced on production or remediated by this docs PR. “Source gap” means observed source structure; “verification gap” means evidence is missing, not that behavior is absent. Owners are accountable roles proposed for assignment, not claims that a named person accepted the work. The maintainer assigns an individual before execution.

## Register, owner and containment

| ID / priority / kind | Evidence and impact | Accountable role / route | Containment and exit evidence |
| --- | --- | --- | --- |
| R-001 P0 source gap | [periods.ts L416–490](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/server/services/billing/periods.ts#L416-L490): unissue voids invoices, updates period and appends audit separately; partial result/payment race possible | Billing maintainer; independent safety PR before risky unissue QA, then Phase 04 | Do not exercise unissue on real financial data. Atomic mutation+audit, locked payment recheck, injected failure and race/retry proof preserving paid invoices |
| R-002 P0 source/replay hypothesis | [payments.ts](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/server/services/billing/payments.ts): `record_bulk_payments` gets `newCorrelationId()` each request; transaction alone does not prove lost-response idempotency | Billing maintainer; safety PR / Phase 04 | No live timeout replay experiment. Reproduce in isolated fixtures, establish operation identity across client/API/DB; retry commits one receipt/allocation/audit outcome |
| R-003 P0 source/verification gap | [guard](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/server/utils/tenant-facing-write-guard.ts): eight tenant-facing action types; production bypass and allowlist OR `is_qa`; not universal mutation protection | Security + platform maintainer; existing [write guard](../local-production-write-guard/verification.md) and [QA clone](../qa-building-clone/verification.md) | No shared-DB test writes until server-resolved QA scope, exact environment, allowlist, every intended mutation and test recipients verified. Negative real-building tests must show zero writes/sends |
| R-004 High architecture control | [db.ts](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/server/utils/db.ts) uses service role; RLS does not protect these app queries | Security/domain maintainer; [authorization](../tenant-authorization-scope/verification.md), each phase | Deny unauthorized probes in safe fixtures; verify capability + building/tenant/resource scope for list/detail/export/bulk/files/workers |
| R-005 High source gap | [audit.ts L99–126](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/server/services/audit.ts#L99-L126) catches append errors; critical coverage incomplete | Security/domain maintainer; reuse [harden-event-audit](../harden-event-audit/verification.md) tasks 3.1/3.2/3.3/4.2 | Do not certify global durability. Failure injection proves atomic audit or durable pre-effect intent/reconciliation per critical route |
| R-006 P0 verification gap | [Atomic close](../atomic-billing-close/verification.md): historical accrual reconciliation and races open | Finance + billing maintainer; existing close change, Phase 04/06 | Read-only reconciliation first; review anomalies before separately approved repair. Retain close/payment and two-close race evidence; do not rerun close to repair history |
| R-007 High verification gap | [Renewal](../atomic-contract-renewal/verification.md): deposit-source compatibility and successor/occupants checks open | Contract + finance maintainer; existing renewal, Phase 05 | No refund sign-off from agreed deposit alone; reconcile received/held/transferred/allocated/refunded funds, legacy data and replay/races |
| R-008 High verification gap | [Quick create](../contract-quick-create/verification.md): 409 and timeout journeys open | Contract maintainer + QA; Phase 03 | Fictional drafts only; verify room/building switch clears stale inherited fields, restore scope, one contract on retry |
| R-009 High implementation/verification gap | [QA clone record](../qa-building-clone/verification.md) reports QA in aggregates | Finance/report maintainer; Phase 06/08 | Do not certify business totals without explicit real-building scope. Default exclusion + explicit QA opt-in and export/dashboard parity tests |
| R-010 High source/privacy gap | [QA clone migration](https://github.com/tungnguyen10/zeno-house/blob/2d1d432dd954d4910b71f082819c6e9d0fc86b6c/supabase/migrations/20261205090000_qa_building_clone.sql) copies owner contacts, bank/lessor profile and invoice snapshots despite fake tenants | Security + building maintainer; existing clone, Phase 01 | No assumption of complete anonymization; review/sanitize profiles/snapshots/asset refs and destination recipients before clone pilot; source assets must remain safe |
| R-011 High verification gap | [Portal V2](../tenant-portal-redesign-v2/verification.md), [notifications](../tenant-notifications/verification.md): browser/device, migrations, worker/cron/push evidence open | Portal/platform maintainer; Phase 07 | Keep outbound rollout gated; fictional accounts/devices, primary/roommate lifecycle and session A→B→A isolation, negative scope, cron/kill-switch proof |
| R-012 High verification gap | [Identity autofill](../tenant-identity-autofill/verification.md): privacy/security/benchmark gates open | Identity/AI + security maintainer; Phase 02/09 | Do not enable real-ID processing based on source tests; fictional fixtures, consent/data minimization, retention, provider/cost and feature-flag acceptance |
| R-013 High unverified recovery | No current backup entitlement, restore test, RPO/RTO or recovery artifact inspected in Phase 00 | Platform maintainer + product/finance approver; safety track / Phase 10 | Before live risky changes obtain actual backup/retention evidence and agreed RPO/RTO; restore to isolated target and reconcile results. QA building does not prove recoverability |
| R-014 Medium measurement gap | Instrumentation exists; representative end-to-end/device/load/cost baseline not measured here | Performance/domain maintainer; Phase 09 | No broad shared-DB load test. Capture safe dataset/network/device/P95/cost baseline before optimization |
| R-015 Medium docs drift | Old counts and “not implemented” index labels contradict source; November baseline remains historical | Documentation maintainer; Phase 00 | Link current pinned baseline, remove brittle counts, reconcile statuses without fabricating cloud checks; knowledge/link checks + review |

## Safety sequencing and evidence requests

P0 does not wait for the numbered business phase. Scope safety fixes independently; Phase 00 only records them. R-001/R-002/R-006 block affected financial acceptance; R-003/R-010/R-013 block unsafe shared-DB/live experiments. Read-only source work and isolated fictional fixtures may proceed. Operational containment here is a documented restriction, **not a deployed kill switch**. Maintainers must confirm actual controls before executing affected operations.

For cloud authorization/backup evidence, the platform maintainer must identify target project/environment and timestamp, inspect migration catalog/function bodies/grants, inspect environment guard/allowlist and recipient configuration without exposing secrets, and retain sanitized results. For recovery record provider plan/backup type and retention, last recoverable point, agreed RPO/RTO, isolated restore start/end, data reconciliation and approver. None was executed or established by this PR. A rollback SQL file or CI green is insufficient.

## Security acceptance matrix

| Boundary | Required negative/positive evidence | Owner / regression |
| --- | --- | --- |
| Actor/resource | Authorized admin/owner/assigned manager versus unassigned/other-owner/disabled account; list/detail/export/bulk/file UUID and code paths | Security + domain; RG-02/RG-05/RG-20 |
| Tenant/roommate | Correct contract-time invoice/document/notification scope; revoked access and account switch clear caches | Portal; RG-17/RG-18 |
| DB and audit | Service-only grants, invoker/definer review, direct-client denial, no success without required audit | Platform/domain; RG-10/RG-21 |
| Shared DB/outbound | Guard before repository write; allowlist/QA flag checked; only test recipients | Platform; RG-03 |
| Private data and AI | Authorized signed URL; no PII in logs; scoped tools, explicit confirm, quota/kill switch | Security/AI; RG-05/RG-08/RG-22 |

Scenario IDs and expected results are in the [regression matrix](./regression-matrix.md); execution status belongs in the single [implementation checklist](./implementation-plan.md) and evidence in [verification](./verification.md). No duplicate safety task list is created here.
