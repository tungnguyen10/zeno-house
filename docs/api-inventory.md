---
type: API Inventory
title: "API Inventory And Performance Contracts"
status: stable
tags: [api, generated, engineering]
---

# API Inventory And Performance Contracts

Generated from checked-in handlers by `node scripts/generate-api-inventory.mjs`.
Route count: **265**.

All business routes require server-side authorization unless explicitly documented as an internal-secret route. Initial reads use Nuxt `useFetch`; imperative reads and mutations use `apiFetch` with a 15-second timeout, request ID, no automatic mutation retry, and normalized server envelopes.

| Method | Route | Pagination | Cache / invalidation | Budget |
| --- | --- | --- | --- | --- |
| POST | `/api/access-requests/[id]/approve` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/access-requests/[id]/reject` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/access-requests` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/ai/actions/[id]/cancel` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/ai/actions/[id]/confirm` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/ai/chat` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/ai/conversations/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| DELETE | `/api/assignments/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/assignments/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/assignments/buildings-without-manager` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/assignments/by-building/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/assignments` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/assignments` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/audit` | bounded | request/DTO policy | p95 ≤ 400ms |
| GET | `/api/auth/access-request/me` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/auth/tenant-onboarding/password` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/invoices/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/billing/invoices/[id]/adjustment` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/invoices/[id]/email-deliveries` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/billing/invoices/[id]/email-deliveries/resend` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/invoices/[id]/payments` | domain-bounded | no long cache | p95 ≤ 400ms |
| POST | `/api/billing/invoices/[id]/payments` | n/a | no long cache | p95 ≤ 250ms |
| DELETE | `/api/billing/invoices/[id]/payments/[paymentId]` | n/a | no long cache | p95 ≤ 250ms |
| PATCH | `/api/billing/invoices/[id]/profile-snapshot` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/[id]/reissue` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/[id]/void` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/bulk-payments` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/email-deliveries` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/print-data` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/invoices/printed` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/audit` | bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/billing/periods/[id]/close` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/draft-grid` | n/a | no long cache | p95 ≤ 800ms |
| GET | `/api/billing/periods/[id]/drafts` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/export` | n/a | request/DTO policy | p95 ≤ 250ms |
| DELETE | `/api/billing/periods/[id]/incidental-charges/[chargeId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/billing/periods/[id]/incidental-charges/[chargeId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/incidental-charges` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/billing/periods/[id]/incidental-charges` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/invoices` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/billing/periods/[id]/issue-and-pay` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/periods/[id]/issue-preview` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/periods/[id]/issue` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/overview` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/billing/periods/[id]/reopen` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/periods/[id]/unissue` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/billing/periods/[id]/utility-usages` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods/[id]/utility-usages` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/billing/periods/[id]/utility-usages` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/periods/[id]/utility-usages/[override_id]/approve` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/billing/periods` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/billing/periods` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/billing/workspace/bootstrap` | n/a | request/DTO policy | p95 ≤ 800ms |
| DELETE | `/api/building-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/building-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/building-expenses/[id]/receipt` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/building-expenses/[id]/receipt` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/building-expenses` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/building-expenses` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/building-fixed-costs/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/building-fixed-costs` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/building-fixed-costs` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/building-other-incomes/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/building-other-incomes/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/building-other-incomes` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/building-other-incomes` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/building-services/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/building-services/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/building-services` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/building-services` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/buildings/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/buildings/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/announcements/[announcementId]` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/announcements` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/buildings/[id]/announcements` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/buildings/[id]/announcements/preview` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/contract-profile` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PATCH | `/api/buildings/[id]/contract-profile` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PUT | `/api/buildings/[id]/contract-profile` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/buildings/[id]/inventory-template/apply` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/inventory-template` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PUT | `/api/buildings/[id]/inventory-template` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/invoice-email-settings` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PUT | `/api/buildings/[id]/invoice-email-settings` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/invoice-profile` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PUT | `/api/buildings/[id]/invoice-profile` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PUT | `/api/buildings/[id]/management-contact` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/buildings/[id]/qa-clone` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/readiness` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/rooms/[room]` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/buildings/[id]/rooms/batch` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings/[id]/settings-bootstrap` | n/a | request/DTO policy | p95 ≤ 800ms |
| PATCH | `/api/buildings/[id]/visibility` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/buildings/bulk` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/buildings` | bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/buildings` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contract-documents/[docId]/download` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/contract-documents/[docId]/regenerate` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contract-documents/[docId]/sign` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contract-documents/[docId]/void` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contract-documents/readiness` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/contract-services/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/contract-services/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contract-services/by-building` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/contract-services` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/contract-services/sync` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/contracts/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/amendments` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/amendments` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/contracts/[id]/amendments/[amendmentId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]/amendments/[amendmentId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/amendments/[amendmentId]/cancel` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/amendments/[amendmentId]/publish` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/checkout` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]/checkout` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]/checkout/charge-modes` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/charges` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/confirm` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/corrections` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/credits` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/issue-final` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/preview` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/refunds` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/checkout/return` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/documents/check` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/documents` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/contracts/[id]/documents` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/documents/preview` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/handover-inventory` | n/a | request/DTO policy | p95 ≤ 250ms |
| PUT | `/api/contracts/[id]/handover-inventory` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/occupants` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/contracts/[id]/occupants` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/contracts/[id]/occupants/[occupantId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]/occupants/[occupantId]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/payments` | domain-bounded | no long cache | p95 ≤ 400ms |
| POST | `/api/contracts/[id]/payments` | n/a | no long cache | p95 ≤ 250ms |
| DELETE | `/api/contracts/[id]/payments/[paymentId]` | n/a | no long cache | p95 ≤ 250ms |
| PATCH | `/api/contracts/[id]/payments/[paymentId]` | n/a | no long cache | p95 ≤ 250ms |
| POST | `/api/contracts/[id]/renew` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/[id]/renewals` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| GET | `/api/contracts/[id]/vehicles` | n/a | request/DTO policy | p95 ≤ 250ms |
| PUT | `/api/contracts/[id]/vehicles` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/contracts/bulk` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/contracts/create-draft` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts/create-draft` | n/a | request/DTO policy | p95 ≤ 250ms |
| PUT | `/api/contracts/create-draft` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/contracts` | bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/contracts` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/dashboard/summary` | n/a | 20s scoped | p95 ≤ 800ms |
| POST | `/api/identity/extract` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/ai/retention-cleanup` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/audit/reconcile` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/contract-documents/cleanup` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/contracts/amendments/apply-due` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/invoice-email/dispatch` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/operations-report/auto-close` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/internal/tenant-notifications/dispatch` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/invoices` | bounded | request/DTO policy | p95 ≤ 400ms |
| PATCH | `/api/meter-readings/[id]` | n/a | no long cache | p95 ≤ 250ms |
| GET | `/api/meter-readings/bulk` | n/a | no long cache | p95 ≤ 250ms |
| POST | `/api/meter-readings/bulk` | n/a | no long cache | p95 ≤ 250ms |
| GET | `/api/meter-readings` | domain-bounded | no long cache | p95 ≤ 400ms |
| POST | `/api/meter-readings` | n/a | no long cache | p95 ≤ 250ms |
| GET | `/api/meter-readings/latest` | n/a | no long cache | p95 ≤ 250ms |
| POST | `/api/operations-report/close` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/operations-report/export` | n/a | request/DTO policy | p95 ≤ 250ms |
| GET | `/api/operations-report` | domain-bounded | 15s open / versioned closed | p95 ≤ 800ms |
| POST | `/api/operations-report/reopen` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/prepaid-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/prepaid-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/prepaid-expenses` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/prepaid-expenses` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/recurring-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/recurring-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/recurring-expenses/[id]/dismiss` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/recurring-expenses/[id]/record` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/recurring-expenses` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/recurring-expenses` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/reserve-fund-rates/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/reserve-fund-rates` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/reserve-fund-rates` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/reserve-funds/[buildingId]/deposit` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/reserve-funds/[buildingId]` | n/a | request/DTO policy | p95 ≤ 250ms |
| POST | `/api/reserve-funds/[buildingId]/refresh-accrual` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/reserve-funds/[buildingId]/withdraw` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/rooms/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/rooms/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/rooms/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/rooms/[id]/inventory` | n/a | request/DTO policy | p95 ≤ 250ms |
| PUT | `/api/rooms/[id]/inventory` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/rooms/bulk` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/rooms` | bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/rooms` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/service-catalog` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/service-catalog` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/shared-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/shared-expenses/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/shared-expenses/[id]/allocate` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/shared-expenses` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/shared-expenses` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenant-accounts` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| DELETE | `/api/tenant-accounts/orphans/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenant-accounts/orphans` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PATCH | `/api/tenant-support-requests/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenant-support-requests` | bounded | request/DTO policy | p95 ≤ 400ms |
| GET | `/api/tenant/bootstrap` | n/a | no-store | p95 ≤ 800ms |
| GET | `/api/tenant/contract-documents/[id]/download` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/contract-documents` | domain-bounded | no-store | p95 ≤ 400ms |
| GET | `/api/tenant/contract` | n/a | no-store | p95 ≤ 250ms |
| DELETE | `/api/tenant/documents/[id]` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/documents/[id]/download` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/documents` | domain-bounded | no-store | p95 ≤ 400ms |
| POST | `/api/tenant/documents` | n/a | no-store | p95 ≤ 250ms |
| DELETE | `/api/tenant/id-images/[side]` | n/a | no-store | p95 ≤ 250ms |
| POST | `/api/tenant/id-images/[side]` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/id-images` | domain-bounded | no-store | p95 ≤ 400ms |
| GET | `/api/tenant/invoices/[id]` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/invoices` | bounded | no-store | p95 ≤ 400ms |
| GET | `/api/tenant/me` | n/a | no-store | p95 ≤ 250ms |
| PATCH | `/api/tenant/me` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/notifications/[id]` | n/a | no-store | p95 ≤ 250ms |
| POST | `/api/tenant/notifications/[id]/read` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/notifications` | bounded | no-store | p95 ≤ 400ms |
| POST | `/api/tenant/notifications/read-all` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/notifications/summary` | n/a | no-store | p95 ≤ 250ms |
| POST | `/api/tenant/password` | n/a | no-store | p95 ≤ 250ms |
| DELETE | `/api/tenant/push-subscriptions` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/push-subscriptions` | domain-bounded | no-store | p95 ≤ 400ms |
| PUT | `/api/tenant/push-subscriptions` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/requests/[id]` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/requests` | bounded | no-store | p95 ≤ 400ms |
| POST | `/api/tenant/requests` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/requests/invoice-context` | n/a | no-store | p95 ≤ 250ms |
| GET | `/api/tenant/room-members` | n/a | no-store | p95 ≤ 250ms |
| DELETE | `/api/tenants/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenants/[id]` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/tenants/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/tenants/[id]/account` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenants/[id]/account` | domain-bounded | request/DTO policy | p95 ≤ 400ms |
| PATCH | `/api/tenants/[id]/account` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/[id]/account` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/[id]/account/reset-password` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/tenants/[id]/id-image` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/[id]/id-image` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/bulk-create` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/bulk` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/tenants/export-candidates` | n/a | no-store | p95 ≤ 800ms |
| POST | `/api/tenants/export` | n/a | no-store | p95 ≤ 800ms |
| GET | `/api/tenants` | bounded | request/DTO policy | p95 ≤ 400ms |
| POST | `/api/tenants` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/link-verify` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/tenants/parse-import` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/users/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| PATCH | `/api/users/[id]` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/users` | n/a | invalidate affected domain | p95 ≤ 250ms |
| GET | `/api/users/me` | n/a | request/DTO policy | p95 ≤ 250ms |
| PATCH | `/api/users/me` | n/a | invalidate affected domain | p95 ≤ 250ms |
| DELETE | `/api/users/me/avatar` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/users/me/avatar` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/users/me/password` | n/a | invalidate affected domain | p95 ≤ 250ms |
| POST | `/api/webhooks/resend` | n/a | invalidate affected domain | p95 ≤ 250ms |
