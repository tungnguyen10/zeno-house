---
type: Feature Guide
title: "billing"
status: stable
tags: [engineering, reference]
---

# Billing And Monthly Operations

Billing is the highest-risk workflow in the app. It is implemented as a monthly period workspace per building.

## User Routes

- `/billing`: period queue and filters.
- `/billing/[building]/[period]`: monthly workspace, where `period` is `YYYY-MM`.
- `/billing/invoices/[id]`: invoice detail by `invoice_code` or id.

## Core Concepts

| Concept | Meaning |
| --- | --- |
| Billing period | One building/month operational period. |
| Draft invoice | Server-computed preview for an active contract. |
| Invoice | Issued snapshot of draft lines and totals. |
| Charge | Invoice line item. |
| Payment | Collection event applied to invoice balance. |
| Utility usage override | Manual billable-usage override for meter issues. |
| Incidental charge | Positive one-off charge for one contract/room in one billing period. |
| Audit event | Append-only record of billing actions. |

## Period Statuses

- `draft`
- `readings`
- `review`
- `issued`
- `collecting`
- `closed`

The current service code mostly transitions through draft/open, issued/collecting, and closed. Older or future statuses remain part of the type surface.

## AI-Assisted Period Opening

An authorized user can ask the internal assistant to open a month using a building UUID, slug, or exact natural name.

1. `list_buildings` and the building resolver expose only buildings in the authenticated user's scope.
2. Duplicate exact names return candidates and require the user to clarify.
3. `plan_open_billing_period` checks whether the period already exists and creates a pending action card only for a new period.
4. Chat text never confirms the operation. The user must click **Xác nhận** on the action card.
5. Confirmation rechecks `billing.write`, building scope, action expiry, and the building `updated_at` version.
6. `open_or_get_billing_period_with_audit` atomically creates one draft period and one `period.opened` audit event. A retry or concurrent open returns the existing period without duplicating either row.

The same transactional open-or-get path is used by the regular billing API.

After a period is open, the assistant can preview deterministic meter paste, plan versioned reading corrections, calculate and explain server-authoritative billing drafts, plan utility-usage overrides, preview invoice issue, and plan invoice corrections. Every mutation still requires a direct action-card confirmation and the corresponding private server flag.

## Invoice Statuses

- `draft`
- `issued`
- `partial`
- `paid`
- `overdue`
- `void`

An invoice counts as overdue by one shared rule (`isOverdueInvoice`, `app/utils/billing/overdue.ts`): status `issued`,
`partial` or `overdue`, positive remaining balance, and `overdue_date` before today's Vietnam calendar date. Draft and
void never count.

Surfaces that use the shared rule: the invoice list badge and `overdue` filter (`server/services/billing/invoice-query.ts`),
the tenant portal (`app/utils/tenant-portal/invoice-statement.ts`, `server/services/tenant-portal/invoices.ts`), tenant
notifications, invoice e-mail documents, invoice print, the Dashboard (`server/repositories/dashboard/index.ts`) and the
building Finance block. On these surfaces a past-due partially paid invoice is overdue.

**Known exception:** `app/components/billing/BillingPaymentsStep.vue` (`deriveBucket`) keeps its own rule. It shows a
part-paid past-due invoice under "partial" and compares against the UTC date. Follow-up: migrate it to the shared rule.

A Dashboard overdue alert opens the invoice list with the period filter set to **Tất cả năm** and the oldest counted
period as "Từ MM/YYYY". The rows match the alert count only once migration `20261221090000` is applied and
`NUXT_DASHBOARD_SNAPSHOT_V2` is on. With the v1 snapshot the alert ignores earlier-year debt while the link still opens
all years, so the list can show more rows than the alert counts (finding D2).

## Draft Calculation

Draft calculation lives in `server/services/billing/drafts.ts`.
Before loading the billing input snapshot, draft and grid calculation call the same idempotent
`apply_due_contract_amendments` RPC used by the scheduler. This is a safety check for delayed cron
wake-ups: due terms reach `contracts` before draft lines are built, while already issued invoices
retain their original charge and due-date snapshots.

It computes per active contract:

- prorated rent
- electricity
- water
- enabled contract services
- period-scoped incidental charges (full value, never prorated)
- discount
- surcharge

Electricity and water use building pricing config:

- electricity: `per_kwh`, `fixed`, `per_person`, or blocked `tiered`
- water: `per_m3`, `per_person`, or `fixed_per_room`

All per-person and service charges are prorated by the same contract-date factor as rent (`billableDays / periodDays`). Meter-based charges (per_kwh, per_m3) are not prorated — they reflect actual consumption in the period.

Readings source order:

1. Current monthly reading.
2. Previous monthly reading.
3. Handover fallback when previous monthly reading is missing.
4. Explicit utility usage override when consumption needs correction.

Common blockers:

- missing current reading
- missing previous reading
- negative consumption
- missing electricity/water rate
- unsupported tiered electricity
- duplicate active invoice

Common warnings:

- handover fallback used
- utility override applied
- occupant count fallback to contract value

The AI `calculate_billing_draft` tool calls this same service and derives a deterministic explanation from its response. It reports authoritative draft totals, charge totals, grouped blockers/warnings, and whether the next step is input correction, invoice preview, existing-invoice review, or no billable work. It does not recalculate or persist money.

Utility override saves use `save_utility_usage_override_with_audit`, which commits the override and `utility_override.saved` audit together with optimistic version/absence checks. Save and delete are blocked for closed periods or rooms with a non-void invoice; approval applies the same billing lock. Direct UI saves include the loaded override `updatedAt`, and AI plans store the same version.

Contract `surcharge_amount` remains a recurring contract term and is recalculated in every applicable month. A row in `billing_incidental_charges` is separate: it belongs to one billing period, contract, and room, contributes its full positive amount to draft subtotal, and becomes an `incidental` invoice-charge snapshot at issue. It is never copied to another period and never included in the recurring surcharge aggregate.

Incidental charges are managed only from **Soạn kỳ** through the room action and **Chi tiết phòng** drawer. Users may create multiple labelled charges, then edit or delete them with `expected_updated_at`. Source writes require `billing.write`, building write scope, an open period, and no non-void invoice for that contract. A void invoice re-enables source editing before reissue; otherwise corrections use the invoice-adjustment flow. Create retries reuse `operation_id`, and create/update/delete audit events commit atomically with the source mutation.

## Period Queue Metrics

Period list, workspace overview, draft calculation, and draft grid use the same server-side billing core definitions:

- billable contracts are overlapping contracts whose status is not `terminated`
- required reading progress is based on billable contract rooms and building pricing
- electricity requires a current monthly reading only for `per_kwh`
- water requires a current monthly reading only for `per_m3`
- `per_person` and `fixed_per_room` water do not add required reading work
- `per_person` electricity does not add required reading work
- a saved utility usage override counts as complete for the matching room/meter

## Workspace UI

The workspace route `/billing/[building]/[period]` has **two tabs** (simplified from three in v0.2):

1. **Soạn kỳ** (draft-grid): enter readings, manage one-off room charges, review blockers, bulk-issue ready rows, auto-issue-and-collect individual rows (when flag enabled). Draft rows are not printable.
2. **Thu tiền & công nợ** (payments): print issued invoices, collect payments, bulk collect, void/reissue, undo individual payments.

Single and bulk payment forms use `UiCombobox allow-custom` for the payment method.
Presets display Vietnamese labels and submit `cash`, `bank_transfer`, `card`, or `e_wallet`;
users can also type and select another method. Cash remains the default, clearing submits
`null`, and the control is disabled during recording. Existing payment history and API
string values remain unchanged.

Invoice rows use one order throughout the monthly workflow: floor ascending, natural room number ascending (`2` before `10`), then contract code, invoice code when present, and stable IDs. Soạn kỳ, issue preview documents and exclusions, and Thu tiền & công nợ follow this order. Voided invoices stay in a separate section and use the same room order. Rooms missing a floor or number appear last.

The cross-period Hoá đơn browser sorts before pagination: newest period first, then building name, floor, room, contract code, invoice code, and stable IDs. Its server-only `invoice_browse_rows` view flattens those fields for reliable page boundaries; the existing filters, scope checks, and API response remain the same. The period queue retains its own newest-month order.

Header overflow actions (`Hành động ▾`):

- audit drawer — with recent-24h badge when activity present
- Excel export
- close period (`Chốt kỳ`)
- unissue period (`Huỷ phát hành kỳ`)
- reopen period (`Mở lại kỳ`) — admin only, from `closed` back to `collecting`

## Issue Flow

Issuing invoices:

- requires `billing.write`
- requires `POST /api/billing/periods/[id]/issue-preview` before confirmation
- saves pending reading edits before preview and recomputes drafts server-side
- binds the calculation date, optional batch override, contract/building due configuration, resolved due/grace schedule per invoice, charge lines/totals, blockers/warnings, existing invoice state, period version, and current payment profile to a canonical `snapshot_hash`
- skips contracts with existing non-void invoice for the period
- skips blocked drafts
- requires the returned `snapshot_hash` and server-owned `operation_id` at `POST /api/billing/periods/[id]/issue`; stale previews return `409 CONFLICT` and write nothing
- creates invoice and charge snapshots
- advances the period to `issued` when appropriate
- writes audit metadata and replays the prior result when the same operation ID is retried

The AI `plan_invoice_issue` flow accepts a period and optional contract selection, never model-supplied charge lines or totals. The server recalculates drafts, displays issuable/blocked/already-issued rows, and stores a canonical snapshot hash. Confirmation recalculates that snapshot; a changed draft, blocker, or existing-invoice state makes the plan stale and writes nothing. Successful issue writes invoices, charge snapshots, period status, and audit atomically, while retrying the same plan replays its prior result.

### Bulk Issue

Select rows without blockers or an existing invoice in the draft grid → **Xem trước & phát hành (N)**. Warnings remain selectable. The responsive modal shows server-rendered **BẢN NHÁP** documents with the due date resolved separately for each contract. Resolution order is batch override → contract day → building day → four days after issue; days 29–31 clamp to the last day of short months and never produce an already-overdue new invoice. Enabling **Áp một hạn chung** exposes the shared override picker and reloads the preview/hash. Building grace days are snapshotted separately and determine `overdue_date` without changing the displayed due date. Draft documents are review-only and cannot be printed; invoice codes and immutable due/grace/payment-profile snapshots are created only inside the issue transaction.

### Auto-Issue and Collect (feature-flagged)

Each `ready` row in the draft grid shows an "Đã thu" button when `NUXT_PUBLIC_BILLING_AUTO_ISSUE_ENABLED=true`. Clicking it opens a modal to confirm payment details, then calls `POST /api/billing/periods/[id]/issue-and-pay` which atomically issues the invoice and records a full payment in one PL/pgSQL transaction (`public.issue_and_pay` RPC). The period advances to `collecting` on first success.

## Payment Flow

Payment operations live in `server/services/billing/payments.ts`.

Supported flows:

- single invoice payment
- bulk payments for selected invoices
- undo a recorded payment (`DELETE /api/billing/invoices/[id]/payments/[paymentId]`): soft-deletes the payment, recomputes `paid`/`balance`/`status`, emits `payment.undone` audit event. Blocked when period is `closed`.

Payment updates invoice paid amount, balance, and status.

## Checkout Final Billing

A returned contract (see `docs/features/contracts.md`) remains billable in the month of its actual return date alongside a successor in the same room. The draft grid shows pending final lines, existing invoice state, and a link to the contract. The dedicated final-bill RPC issues missing lines for standard buildings; the pilot settlement RPC issues them and applies held funds in one transaction. Both preserve already issued or paid invoice lines. A closed final-month period leaves the financial step blocked while physical return remains complete. Confirmed settlement allocations and refunds use `invoice_payments.funding_source` (`deposit`/`credit`) instead of `cash`; invoice paid/balance recomputation includes them, but cash-only report sums must filter `funding_source = 'cash'`. Undoing a non-cash payment through the ordinary undo-payment endpoint is rejected.

## Correction Flows

There are two supported workspace correction paths. Adjustment APIs remain only for legacy/back-office compatibility and are not exposed in the billing workspace.

### Void + Reissue

Use when the invoice has no payments and the period is not closed.

Flow:

1. Void original invoice with reason.
2. Recompute fresh draft for the same contract/period.
3. Create replacement invoice.
4. Link replacement to original invoice.

The assistant exposes void and reissue as separate, explicit plans. Void requires an unpaid invoice, open period, reason, expected version, and `billing.corrections`. Reissue is available only after void, binds a fresh server-computed draft, rejects an existing active replacement, and carries the correction correlation ID into the replacement operation. Neither plan can be confirmed in chat.

### Paid Invoice Correction

Use when an invoice already has a payment and the period is not closed.

Flow:

1. Undo the payment.
2. Void the invoice with reason.
3. Correct readings or billing inputs.
4. Reissue the invoice.
5. Record the payment again.

For a narrower accounting correction, the assistant can plan an explicit invoice adjustment charge. Its preview shows the before/after total, balance, and status; confirmation changes no payment rows. If a payment itself is wrong, the assistant explains that the operator must use the explicit undo-payment workflow before void/reissue. It does not silently move, delete, or recreate payments.

### Period Unissue

Admin-only recovery for period-level mistakes.

Rules:

- requires `billing.unissue`
- requires reason with at least 10 characters
- blocked when period is `closed`
- voids unpaid invoices
- retains invoices with payments
- returns period to `draft` when nothing is retained, otherwise `collecting`

## Reopen Flow

Reopening a closed period (`BillingPeriodRepository.reopenAtomic` -> `reopen_billing_period_atomic`):

- requires `billing.reopen` (admin only)
- requires a reason with at least 10 characters (also enforced in the RPC as `PERIOD_REOPEN_REASON_INVALID`)
- only allowed from `closed` status (`PERIOD_NOT_CLOSED` otherwise)
- transitions `closed -> collecting` and clears `closed_at`
- the status change and the `period.reopened` audit event (`{ reason, prior_status, trigger: 'manual' }`) are one transaction
- never edits or deletes the period's `monthly_accrual` row; closing again updates it
- invalidates the operations report cache for the building

## Close Flow

Closing a period (`BillingPeriodService.close` -> `close_billing_period_atomic`):

- requires `billing.close` and building write scope
- allowed only from `issued` or `collecting`
- requires zero non-void invoices with a balance (`PERIOD_HAS_OUTSTANDING`, message carries the count)
- the service computes revenue, profit, reserve rate and accrual with the one shared formula (`computeAccrualInputs`, `server/utils/billing/accrual-formula.ts`) and passes them to the RPC
- the RPC locks the period, re-checks revenue against the expected value (`PERIOD_SNAPSHOT_STALE` -> the service recomputes and retries once), sets `status = closed`, upserts the accrual and writes the `period.closed` audit event in one transaction
- accrual ownership belongs to the operations report: the accrual is only upserted while the month's operations report is open or missing. When the report is already closed the accrual is untouched and the response carries `accrualStatus = skipped_report_closed`; the period page then shows a warning and an admin must refresh the reserve fund. A successful accrual write returns `recorded`; a replay returns `null`
- a retry after success replays (`replayed = true`, no duplicate audit or accrual). A period that is `closed` without a matching `period.closed` audit event raises `PERIOD_CLOSED_INCONSISTENT` and must go through reconciliation instead of silently succeeding. Audit rows written by the old TypeScript flow (camelCase `closedAt`) still count as a matching close
- `POST /api/billing/periods/:id/close` returns `{ data: period, meta: { accrualStatus } }`

### Month-end automatic close

The `operations-report-auto-close` Supabase Cron job (23:55 `Asia/Ho_Chi_Minh`, acts only on the last day of the month) also closes billing periods through `runMonthEndClose` (`server/services/billing/month-end-close.ts`):

- for each active building the month's billing period is closed first, then the operations report, so the reserve accrual is written once by billing
- a period is closed only when it is `issued`/`collecting` and every non-void invoice is paid; periods with unpaid invoices (`has_outstanding`), `draft`/`readings`/`review` periods (`not_closable`), and missing periods (`no_period`) are skipped and left for an admin, while the operations report still closes
- the close uses the same atomic RPC with a NULL actor, so retries replay safely and the audit event has no actor
- one building failing never blocks the others; the route response lists the per-building `billing` and `report` outcome
- there is no day-20 or other schedule; `POST /api/billing/periods/:id/close` stays the manual path

### Closed-period locks

- `record_bulk_payments` locks the affected `billing_periods` rows (ordered by id, `FOR NO KEY UPDATE`) before locking any invoice, then rejects closed periods. `NO KEY UPDATE` is used instead of `SHARE` because the function moves `issued -> collecting` and two `SHARE` holders would deadlock on that update
- trigger `billing_period_closed_guard` blocks insert/update/delete on `invoice_payments` and updates to invoice `status`, `subtotal_amount`, `discount_amount`, `surcharge_amount`, `total_amount`, `paid_amount`, `balance_amount` when the invoice's period is `closed` (`PERIOD_CLOSED_LOCKED`, HTTP 409). Non-money columns still update
- lock order for every billing RPC: `billing_periods` -> `invoices` -> `invoice_payments`
- void, reissue and adjustment already reject closed periods in `InvoiceService`; the trigger is the last line of defence

### Grants

`close_billing_period_atomic`, `reopen_billing_period_atomic`, `issue_period_invoices`, `record_bulk_payments` and `issue_and_pay` are `SECURITY INVOKER`, revoked from `public`, `anon` and `authenticated`, and executable only by `service_role`. The server uses the service role and `app/` never calls `.rpc(`.

### Legacy data reconciliation (PR3a, before deploying the migration)

1. Run `supabase/verification/billing_close_integrity.sql` in the Dashboard (read-only): closed periods without close audit, closed periods without accrual (split by effective rate), accruals pointing at non-closed periods, writes after `closed_at`, and current RPC grants.
2. Run `node scripts/reconcile-reserve-accruals.mjs --out report.csv` with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (read-only). It recomputes each closed period with the shared formula and reports `match`, `mismatch` or `missing_accrual`.
3. Review the report. The repair script (`supabase/sql-editor/repair-billing-close.sql`) is written only after the report is approved.
4. Apply `supabase/migrations/20261105140000_atomic_billing_close.sql`, run `supabase/verification/atomic_billing_close.sql` (rolls back) and the concurrency exercise described at its top, then regenerate `app/types/database.types.ts`.

## Export

`GET /api/billing/periods/[id]/export` returns an Excel workbook for the period. Export is available to users with `billing.read`.
The workbook uses the shared Excel title, table, total, and date styles also used by tenant and operations exports; its columns and monetary formats remain unchanged.

Incidental invoice lines remain individually labelled in invoice detail/print and operations-report revenue. The period workbook includes their amount in **Phụ phí/Dịch vụ** while preserving the invoice total.

## Issued Invoice Printing

Printing is invoice-centric and available from **Thu tiền & công nợ** and the cross-period `/dashboard/invoices` browser. The shared route `/dashboard/invoices/print?ids=<uuid,...>` accepts one to 100 selected invoices. It renders persisted invoice charges and their issue-time calculation metadata, plus current paid and balance totals; it never recalculates from the draft grid.

Each building can configure **Nhận diện & thanh toán trên phiếu** in building settings. The profile contains bank name, account holder, account number, a transfer-content template, a required owner-uploaded bank QR, and an optional building logo. Owner/admin can update it in building scope; manager access is read-only. Templates support only `{building_code}`, `{room_number}`, `{invoice_code}`, and `{period}`.

Invoice issuance captures a schema-versioned copy of that profile, including the rendered transfer content and immutable private asset paths. A central invoice-insert trigger covers period issue, issue-and-pay, and reissue transactions. A building without a profile can still issue invoices. The first profile save backfills non-void legacy invoices that have no snapshot once; later edits never rewrite historical invoices.

`POST /api/billing/invoices/print-data` loads the complete batch in selection order and rejects the whole request when an invoice is missing, outside building scope, still draft, or void. Active invoices remain printable after a period is closed. `POST /api/billing/invoices/printed` records one `invoice.printed` print-dialog intent event per invoice with its billing period and one correlation ID for the batch. Audit failure does not block the native print dialog.

The print artifact is titled **Phiếu tính tiền nhà tháng MM/YYYY**. It keeps the existing total/paid/balance summary, presents charge snapshots in a six-column table, and shows snapshotted bank instructions with the QR in its footer. Invoice detail surfaces use the same snapshot. When an invoice has no snapshot, both detail and print show a neutral contact-management message and never fall back to the building's current profile.

The `/dashboard/invoices` selection is limited to its current server-paginated page and clears when the result set changes. In **Thu tiền & công nợ**, a mixed selection can still be printed while bulk collection remains disabled unless every selected invoice is outstanding and its period is open.

## Invoice Email Delivery

When `NUXT_PUBLIC_INVOICE_EMAIL_ENABLED=true`, users with `billing.write` can send one or up to
100 active invoices from invoice detail, the cross-period invoice browser, or **Thu tiền & công
nợ**. The server snapshots the tenant's current normalized email into a durable delivery row,
renders an escaped Vietnamese HTML message and an A4 PDF from persisted invoice charges, current
collection totals, and the issue-time payment profile, then sends both through Resend. Missing or
invalid recipient email produces a visible skipped result.

The email and attachment follow the issued-invoice print artifact: title, invoice identity and
status, room/tenant and issue/due details, six charge columns including electricity/water readings,
current totals, and snapshotted payment instructions. The PDF uses an A4 print hierarchy; the
email uses a responsive equivalent and embeds valid snapshotted logo/QR assets as private Resend
CID attachments. Missing or invalid optional assets fall back to payment text without blocking send.

Building settings expose **Tự động gửi khi phát hành**. It defaults off, can be changed only by
owner/admin, and affects future invoices only. When enabled, the invoice-insert transaction queues
all issuance paths atomically; provider outages never roll back invoice issuance.

The outbox worker claims at most 20 rows with concurrency three. Retryable failures use delays of
1 minute, 5 minutes, 30 minutes, 2 hours, and 6 hours for six provider calls total. Every retry
uses the delivery UUID as the Resend idempotency key. Detail history shows queued, processing,
accepted, delivered, skipped, failed, bounced, and complained states newest first. Resend webhook
events are signature-verified, deduplicated, and applied with event-time/terminal precedence.

## Audit Drawer

The audit drawer is opened via the `Hành động ▾` menu. It shows the full history of billing actions for the period.

Features:

- **Grouped by time**: today, yesterday, last 7 days, then by calendar month.
- **Category icons & colors**: create (emerald), edit (amber), destructive (rose), status (sky), other (slate).
- **Diff view**: `reading.saved`, `payment.undone`, and `utility_override.saved` events render an inline before → after delta.
- **Correlation grouping**: click "Xem cùng nhóm" on any event to filter to events sharing the same transaction.
- **Quick open**: `→ Mở` link navigates to the related invoice.
- **Filter bar**: multi-select actor, category chips, date range, free-text search (300ms debounce), "Chỉ critical" toggle (`destructive` + `status`).
- **Pagination**: "Tải thêm" loads the next page of events via cursor.
- **CSV export**: client-side, UTF-8 BOM, filename `audit-<period>-<date>.csv`; disabled while there are more cursor pages to avoid partial export.
- **Recent badge**: the `Hành động ▾` button shows a count badge for events in the last 24h.

Backed by `GET /api/billing/periods/[id]/audit` (supports actor/category/from/to/q/correlation_id/cursor/limit).

## Important Files

- Page: `app/pages/billing/[building]/[period].vue`
- Period list composable: `app/composables/billing/useBillingPeriodList.ts`
- Workspace composable: `app/composables/billing/useBillingPeriodWorkspace.ts`
- Audit list composable: `app/composables/billing/useBillingAuditList.ts`
- Recent audit count composable: `app/composables/billing/useRecentAuditCount.ts`
- Invoice actions composable: `app/composables/billing/useBillingInvoiceActions.ts`
- Invoice printing composable: `app/composables/invoices/useInvoicePrinting.ts`
- Shared print page: `app/pages/dashboard/invoices/print.vue`
- Printable invoice card: `app/components/invoices/InvoicePrintCard.vue`
- Building invoice profile settings: `app/components/buildings/BuildingInvoiceProfileSettings.vue`
- Invoice snapshot payment card: `app/components/invoices/InvoicePaymentProfileCard.vue`
- Draft grid: `app/components/billing/BillingDraftGridStep.vue`
- Payments: `app/components/billing/BillingPaymentsStep.vue`
- Auto-issue modal: `app/components/billing/BillingAutoIssueModal.vue`
- Audit drawer: `app/components/billing/BillingAuditDrawer.vue`
- Audit entry: `app/components/billing/BillingAuditEntry.vue`
- Unissue modal: `app/components/billing/BillingUnissueModal.vue`
- Services: `server/services/billing/**`
- Repositories: `server/repositories/billing/**`
- Types: `app/types/billing.ts`
- Constants: `app/utils/constants/billing.ts`
- Validators: `app/utils/validators/billing.ts`
- Audit grouping: `app/utils/billing/audit-grouping.ts`
- Audit category visuals: `app/utils/billing/audit-category.ts`
- Audit entity link: `app/utils/billing/audit-entity-link.ts`
- Audit display helpers: `app/utils/billing/audit-display.ts`
- Charge grouping helpers: `app/utils/billing/charge-groups.ts`
- Meter display helpers: `app/utils/billing/meter-display.ts`
