---
type: Change Design
title: "V2 workflow, business rules and data ownership"
status: draft
tags: [v2, phase-00, governance]
---

# Workflow and data ownership

Source boundary: [2026-12-03 pinned baseline](./baseline-2026-12-03.md). Keep/Improve/Missing describes a delta assessment, not a request to rewrite. **Missing implementation** and **missing verification** are distinct. Accepted [capabilities](../../capabilities/index.md) win over proposed V2 rules; resolve discrepancies explicitly before behavior changes.

## As-is → To-be and implementation delta

As-is: building defaults/room inventory → tenant selection/identity checks → contract quick create/draft/handover → versioned DOCX → period/readings/draft/issue/payment → renewal or return/final bill/deposit settlement → operations reporting. Portal, notifications, dashboard and audit span the lifecycle. Most domain functionality exists; the main work is handoff consistency, failure/retry behavior and verification.

To-be: configure once → reuse authorized identity → confirm inherited terms and handover → create/snapshot → review billing exceptions → collect/reconcile → renew or return physically → settle debt/deposit independently → report and notify within scope. Contextual actions preserve building, room, contract and period. Automation invokes the same services after the underlying workflow is safe.

| Module / evidence | Keep | Improve / candidate implementation gap | Missing verification | Phase |
| --- | --- | --- | --- | --- |
| [Buildings](../../capabilities/buildings-ui.md), [rooms](../../capabilities/rooms-ui.md) | Setup/readiness, defaults, batch creation, inventory | Explicit inheritance/context; QA clone PII and report filtering gaps | Concurrent setup/replay, inventory document lock, QA cloud and device checks | 01 |
| [Tenants](../../capabilities/tenants-api.md), [identity](../../capabilities/tenant-identity.md) | Quick create, scoped identity reuse and linking | Contextual duplicate/conflict UX, privacy gates | Busy tenant, unauthorized lookup/export, two-owner deployed flow | 02 |
| [Contracts](../../capabilities/contracts-api.md), [documents](../contract-documents/verification.md) | Quick create, draft, atomic create, handover and versioned DOCX | Context-switch-safe prefill/restore; appendix is unsupported and needs separate accepted scope if pursued | 409/timeout replay, private deployed document/failed regenerate | 03 |
| [Billing](../../capabilities/billing-api.md) | Workspace/calculation/snapshots/ledger and atomic close | Transactional unissue; stable payment replay contract; exception review | Historical close reconciliation, races, contract-specific utility handoff | 04 + safety |
| [Renewal](../../capabilities/contract-renewal.md), [checkout](../../capabilities/contract-checkout-settlement.md) | Atomic renewal and physical-return/financial-completion separation | Resolve deposit-source/legacy compatibility before changing behavior | 0/1/N occupants, competing renewals, successor and refund reconciliation | 05 |
| [Operations](../../capabilities/operations-report.md) | Expenses, reserve, other-income and exports | Define distributable profit and multi-owner policy delta; exclude QA by default target | Source-to-report reconciliation and cloud/browser sign-off | 06 |
| [Portal](../../capabilities/tenant-portal-api.md), [notifications](../tenant-notifications/verification.md) | Existing V2 UI, scoped housing/invoices/support, inbox/push source | Complete runtime integration without redesign or adding portal QR | Actor/device/offline/session matrix, cron/worker/push pilot | 07 |
| [Dashboard](../../capabilities/dashboard-api.md) | Current layout and scoped aggregates | Action center, consistent filters/navigation; QA aggregate exclusion target | Scoped totals, mobile/accessibility/task-time evidence | 08 |
| [AI](../../architecture/ai-agent.md), [performance](../../capabilities/api-performance.md) | Capability-filtered services, plans and existing instrumentation | Scoped automation only after domain gates; measured bottlenecks | Flags/privacy/cost/security evaluation and representative load results | 09 |
| [Audit](../harden-event-audit/verification.md) / [guard](../local-production-write-guard/verification.md) | Existing outbox/RPCs and tenant-facing guard | Remaining critical durability and mutation-scope coverage | Failure injection, live grants/config/recipient boundaries | Cross-cutting |

## Logical ownership and inheritance contract

This maps responsibilities; it creates no new tables or schema. Reuse accepted [product flow](../../capabilities/product-flow-foundation.md), [building contract profile](../../capabilities/building-contract-profile.md), [contract payments](../../capabilities/contract-payments.md) and [checkout](../../capabilities/contract-checkout-settlement.md).

| Data | Source owner | Creation/use boundary | Later changes and consumers |
| --- | --- | --- | --- |
| Building policy/lessor/bank/service defaults | Building profiles/catalog | Prefill only; validate readiness for the intended action | New drafts may use updated defaults; never silently rewrite issued artifacts |
| Room identity/physical state/default rent/inventory | Room/inventory | Contract prefill and confirmed handover snapshot | Confirmed contract rent and handover own their values; room availability follows lifecycle |
| Identity, name, phone and documents | Tenant | Authorized lookup/link; recheck scope and availability before attach | Live profile may change; issued DOCX retains its snapshot; do not copy PII into logs |
| Commercial terms, dates, agreed deposit | Contract | Operator confirms defaults before create | Contract owns agreement; amendment/renewal follows accepted rules; room price does not override it |
| Primary tenant and roommates | Contract occupancy/stays | Distinguish identity from time-bounded occupancy and billing-counted flags | Preserve move-in/out history; portal and notifications derive scope, not a second tenant registry |
| Actual electricity/water readings | Room-scoped meter history with contract handover identity | Confirm actual handover room/time; monthly/checkout calculation references proper endpoints | Preserve history; different contracts in one room/month must not share consumption boundaries |
| Contract services, vehicles, handover inventory | Contract associations/snapshots | Copy selected defaults at confirmation | Edit according to status/document locks; building template updates are not retroactive |
| DOCX contents/version | Document snapshot + private artifact | Freeze at issue from authorized source data | Download authorized immutable version; regenerate/void/reissue explicitly |
| Invoice lines/amounts | Billing calculation → issued invoice snapshot | Validate inputs and freeze issue | Corrections use accepted void/reissue/adjustment/unissue; profile edits do not recalculate history |
| Receipts/allocations/held deposit/refunds | Contract deposit source + financial ledger | Current accepted held deposit = `contracts.deposit` less allocations/refunds, held from creation; deposit receipts do not change it | Preserve accepted formula and protected source links; proposed actual-received-funds semantics require the BR-010 policy decision; actual refund needs its own record |
| Expenses/reserve/profit/report | Finance source entries and report lifecycle | Reconcile with invoices, collections and allocations | Closure locks, adjustments and distributions preserve provenance; QA filtering remains a target |
| Portal/dashboard/AI | Authorized projections/orchestrators | Read or invoke existing services | Never establish parallel business truth; cache and session scope must follow actor/resource |

## Business-rule traceability

“Accepted” below means grounded in linked capability; it does not imply full runtime verification. “Target” means a V2 guardrail/delta requiring acceptance and evidence before promotion. Rule IDs are cross-module references, not duplicate capability specifications.

| ID | Rule / authority | Status and phase |
| --- | --- | --- |
| BR-001 | Building supplies defaults: [profile](../../capabilities/building-contract-profile.md) | Accepted; inheritance consistency 01/03/04 |
| BR-002 | Room owns physical/default data: [product flow](../../capabilities/product-flow-foundation.md) | Accepted; 01/03/05 |
| BR-003 | Reuse tenant identity only with authorization: [tenants API](../../capabilities/tenants-api.md) | Accepted; 02/03 |
| BR-004 | Confirmed contract owns commercial terms: [product flow](../../capabilities/product-flow-foundation.md) | Accepted; 03/05 |
| BR-005 | Enforce availability/no illegal overlap: [contracts API](../../capabilities/contracts-api.md) | Accepted; 03/05 |
| BR-006 | Primary/roommate lifecycle retains history: [occupants](../../capabilities/contract-occupants-api.md) | Accepted; 02/03/07 |
| BR-007 | Handover readings match room/contract/time: [checkout](../../capabilities/contract-checkout-settlement.md) | Accepted; 03/04/05 |
| BR-008 | Issued invoice is a snapshot: [monthly billing](../../capabilities/monthly-billing-database.md) | Accepted; 04/06 |
| BR-009 | No double utility billing across successor contracts: [checkout](../../capabilities/contract-checkout-settlement.md) | Accepted; 04/05 |
| BR-010 | Agreed deposit versus actual receipt distinction: [payments](../../capabilities/contract-payments.md), [settlement](../../capabilities/contract-checkout-settlement.md) | **Unresolved proposed delta**: current accepted held-deposit formula is contract-based, not receipt-based; product/finance must decide before semantics change; 03/05/06 |
| BR-011 | Trace every payment: [billing API](../../capabilities/billing-api.md) | Accepted; 04/06 |
| BR-012 | Retry never duplicates a critical transaction: [standards](../../architecture/project-standards.md) | Target across uncovered paths; payment replay R-002; 03/04/05 |
| BR-013 | Physical return is separate from settlement: [checkout](../../capabilities/contract-checkout-settlement.md) | Accepted; 05 |
| BR-014 | Renewal inheritance follows accepted [renewal rules](../../capabilities/contract-renewal.md) | Accepted; 05 |
| BR-015 | Ending a contract does not erase debt: [checkout](../../capabilities/contract-checkout-settlement.md) | Accepted; 04/05/06 |
| BR-016 | Reconcile reports with sources: [operations](../../capabilities/operations-report.md) | Accepted; evidence open; 06 |
| BR-017 | QA and real buildings use the same business services | V2 operating constraint; guard verification required; all phases |
| BR-018 | Real aggregate reports exclude QA by default | Target; current QA verification records report inclusion; 06/08 |
| BR-019 | Primary and eligible roommates receive scoped notifications: [notification change](../tenant-notifications/implementation-plan.md) | Active-change target; rollout unverified; 07 |
| BR-020 | AI never bypasses service rights/rules: [AI foundation](../../capabilities/ai-agent-foundation.md) | Accepted; 09 |

## Explicit deposit-policy discrepancy

The planning discussion requests separating agreed deposit from actual received/held money. Accepted `contract-payments` currently treats `contracts.deposit` as held from creation, subtracts allocations/refunds, and states that deposit receipts do not change held funds. Migration `20261110090000_contract_deposit_single_source.sql` implements that model. Therefore BR-010 is a proposed policy delta, not an accepted receipt-based balance rule. Preserve the existing formula and history in Phase 00; product/finance must choose whether to retain it or approve a compatibility/reconciliation plan before any implementation change. The older renewal verification warning remains an unresolved checkpoint, not authority to supersede the capability.

## Dependency and conflict handling

Building → room/defaults → tenant authorization + availability → contract/occupancy → meter/issued snapshot → payment/debt → renewal/return/settlement → finance. Portal/notifications/dashboard depend on these source states; AI depends on the same permissions and services. Billing and checkout must agree on contract-specific utility endpoints and already-billed amounts before either changes calculation.

Phase 00 changes only documentation/governance. Candidate behavior changes require their existing domain change or a narrowly scoped new safety change, acceptance scenarios and independent PR. If a target conflicts with an accepted rule or existing release gate, record the discrepancy and obtain the product/security decision before implementation; do not weaken the capability. See [risk controls](./risk-register.md), [regression scenarios](./regression-matrix.md) and [phase exit gates](./master-roadmap.md).
