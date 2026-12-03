---
type: Acceptance Matrix
title: "V2 master business regression matrix"
status: draft
tags: [v2, phase-00, governance]
---

# Master business regression matrix

These are acceptance scenarios, **not executed test results**. Every row starts **pending** for the V2 lifecycle acceptance; historical module evidence is preserved in linked changes via the [baseline](./baseline-2026-12-03.md). This table is a scenario catalog, not another execution checklist. Attach runs/outcomes in [verification](./verification.md) or the owning change's verification record; track work only in the canonical [plan](./implementation-plan.md).

Use fictional identities and deterministic monetary/readings fixtures. Before any shared-DB write satisfy R-003/R-010/R-013 in the [risk register](./risk-register.md). Do not execute these live financial scenarios as part of docs-only Phase 00. V levels refer to [Project Standards](../../architecture/project-standards.md).

| ID / phase | Setup and action | Expected business/security result | Evidence level / risk |
| --- | --- | --- | --- |
| RG-01 / 01 | Create building + 20 rooms; lose response; replay same operation; race duplicate setup | One building/room set, same result on replay; invalid payload leaves no partial rows | V3/V4/V6; integrity |
| RG-02 / 01–08 | Unassigned manager and another owner use UUID/code for list/detail/edit/export/bulk; repeat as assigned actor | Unauthorized data and writes denied server-side, authorized scope succeeds; no counts/PII leak | V3/V6; R-004 |
| RG-03 / safety/01 | Nonproduction real-building mutation, invalid/missing environment, allowlist and QA cases; enqueue/publish with test recipient | Block before write/send outside authorized QA scope; no real recipient; lookup error fails closed | V3/V4/V6; R-003/R-010 |
| RG-04 / 01/03 | Edit room/template inventory; issue contract document; try changing locked handover inventory | Unlocked changes atomic; issued/signed document lock enforced; source template edit does not rewrite snapshot | V3/V4/V5; R-008 |
| RG-05 / 02 | Quick-create tenant, matching/ambiguous/busy identity; cross-owner lookup/link and export | Reuse only authorized identity; conflict is actionable without leaking restricted profile; no duplicate tenant on replay | V3/V5/V6; R-004/R-012 |
| RG-06 / 03 | Select room A then B/building B, restore stale draft, change defaults before submit | No stale rent/services/readings/identity from A; confirmed contract terms owned by contract | V3/V5/V7; R-008; BR-001–007 |
| RG-07 / 03 | Concurrent contract create for same availability; injected failure; lost response replay | Single legal occupancy; explicit 409/stale response; no partial contract/occupants/readings/inventory/audit | V3/V4/V6; R-008 |
| RG-08 / 03 | Issue/download DOCX, edit source profile, void/reissue; fail regeneration and try another tenant's URL | Immutable authorized version, explicit failure/recovery, no private file leakage or fake success; appendix remains unsupported until accepted | V3/V5/V7/V8; R-004 |
| RG-09 / 04 | Prepare period with missing/regressing readings and occupancy/service changes; then complete inputs | Block invalid issue, correct proration/fees and meaningful exception review; no silent estimate substitution | V2/V3/V5; BR-007/008 |
| RG-10 / 04 | Unissue mixed paid/unpaid invoices while payment races; force failure between steps | Paid invoices retained, unpaid voided, coherent draft/collecting status and audit; failure fully rolls back; closed period blocked and reason/capability enforced | V3/V4/V6; R-001/R-005 |
| RG-11 / 04 | Partial/bulk payment commits but client times out; retry same operation, double click and competing payment | Exactly one receipt/allocation per operation; no overpayment or duplicate audit; mismatched replay rejected | V3/V4/V6; R-002; BR-011/012 |
| RG-12 / 04 | Payment undo, void/reissue and adjustment before/after collection/close | Accepted correction policy and reason/rights apply; preserved source links and balances; issued snapshot not silently recalculated | V3/V4/V5; BR-008/011 |
| RG-13 / 04/06 | Read-only historical close reconciliation; two close requests; close versus payment; reopen | No duplicate accrual/audit, no outstanding-close bypass, closed report not overwritten, anomalies reported before repair | V3/V4/V6; R-006 |
| RG-14 / 05 | Renew with 0/1/N roommates, services and actual held deposit; race/retry/fail mid-operation | One successor, correct stays/services/billing boundary, source-linked deposit once and complete rollback/audit | V3/V4/V5/V6; R-007 |
| RG-15 / 04/05 | Same room/month: initial 1200 kWh, A returns at 1280, B ends at 1400 | A 80 + B 120 = 200 kWh; no overlap/overwritten handover; preserve already billed usage, water equivalent | V2/V4/V5; BR-007/009 |
| RG-16 / 05/06 | Return physically while period closed; agreed deposit differs from received; later final bill/refund with old debt | Physical release independent of settlement; debt retained, only actual available funds allocated, refund not paid until actual record, retries allocate once | V3/V4/V5/V6; R-007; BR-010/013/015 |
| RG-17 / 07 | Primary and eligible roommate view invoices/documents, receive notifications; end stay/revoke account | Contract-time scope correct, revoked data denied and cache invalidated; no cross-household data | V3/V5/V7/V8; R-011; BR-019 |
| RG-18 / 07 | A→B→A account switch, expired session, offline/reconnect, browser/PWA across iOS and Android | No sensitive prior-session content/push; correct offline/recovery and authorized refresh; existing portal UI retained, no QR | V3/V6/V7; R-011 |
| RG-19 / 06/08 | Real + QA buildings with invoices, receipts, expenses, reserve and other income; filter and export | Default real totals exclude QA target; explicit QA opt-in; revenue/collection/debt/deposit/cash/profit reconcile to sources without double counting | V2/V3/V4/V5; R-009; BR-016/018 |
| RG-20 / 06 | Create/edit/void other-income, recurring/prepaid/shared expense and reserve receipt; close/reopen report; allocate profit among >2 owners with effective dates | Closed/stale edits denied, allocation rules explicitly accepted, reserve/profit/cash history source-linked; software access rights independent of profit shares | V3/V4/V5; R-004/R-006 |
| RG-21 / all | Inject critical audit failure, Auth/Storage timeout and unknown provider result | Atomic local DB+audit or durable intent before external effect; recover once, reconcile unknown outcomes; redact PII | V3/V4/V6; R-005 |
| RG-22 / 02/09 | Fictional OCR, hostile prompt/output, unauthorized AI tool, stale plan, repeat confirm, budget/provider failure | No permission bypass; validated suggestions, explicit confirm, one mutation, bounded quota/cost and safe fallback/kill switch | V3/V6; R-012; BR-020 |
| RG-23 / 08/09 | Representative building/period dataset; phone/tablet/desktop, light/dark, keyboard and error states; measure workflow and API P95 | Existing design system/accessibility and scoped caches hold; measured before/after meets agreed task-specific budgets | V5/V7; R-014 |
| RG-24 / safety/10 | Inspect backup policy, agree RPO/RTO, restore into isolated target and reconcile financial/identity relationships | Dated recoverable point and successful measured restore; no shared-production overwrite; owner signs recovery result | V4/V6; R-013 |
| RG-25 / 10 | Fictional QA full lifecycle: setup → tenant → contract/DOCX → readings/issue/collect → renew → return → final bill/settle/refund → new tenant → finance/portal | All transitions, scope, snapshots, meter boundaries, deposits/debt and notifications reconcile; capture rollout smoke and explicit release sign-off | V5/V6/V7/V8; all open blockers |

Each execution record must identify scenario ID, exact app commit/deployment, DB migration/function version if relevant, actor/scope, sanitized fixture, timestamp, expected versus actual, log/artifact and reviewer. A mocked test, checked source task or historical SQL result cannot stand in for the target environment check. Phase 10 exits only after all applicable cases are evidenced and exceptions explicitly accepted; rerun the affected subset after changes, not every row for a copy edit.
