---
type: Capability Specification
title: "operations-report"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/operations-report/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

## Purpose

Define monthly operations report expense-category and fixed-cost management behavior.
## Requirements

### Requirement: Operations mutations are visible in entity history
The system SHALL append entity audit events for expense receipt attachment/removal, shared expense create/update/deactivate/allocation, reserve rate create/update, manual reserve accrual refresh, and report close/auto-close/reopen.

#### Scenario: Derived reserve deduction stays under the expense intent
- **WHEN** a building expense create, update, or void changes its reserve deduction
- **THEN** its business-level building-expense event metadata contains the linked reserve deduction snapshot
- **AND** no redundant low-level audit event is required for the same calculation

#### Scenario: Reserve-funded create is atomic
- **WHEN** a reserve-funded expense is created
- **THEN** the expense, reserve deduction, and `building_expense.created` event commit in one transaction

#### Scenario: Atomic report lifecycle
- **WHEN** close, refresh, or reopen fails while writing audit
- **THEN** the corresponding closure or accrual mutation is rolled back

#### Scenario: Reopen retains the accrual snapshot
- **WHEN** an administrator reopens a closed report
- **THEN** its monthly accrual row is retained but is not applied while the report is open
- **AND** the reopen audit metadata captures that retained accrual

#### Scenario: Repeated close is safe
- **WHEN** auto-close retries an already closed report
- **THEN** the existing close provenance is returned without another audit event
- **AND** a manual repeated close is rejected
### Requirement: Extended expense categories
The system SHALL support the expense categories `insurance`, `bank_fee`, and `fire_safety` in addition to the existing categories.

#### Scenario: Create expense with a new category
- **WHEN** an authorized user creates a building expense with category `insurance`, `bank_fee`, or `fire_safety`
- **THEN** the system accepts and stores it and the report groups it under that category with a Vietnamese label

#### Scenario: Category enum shared across boundaries
- **WHEN** an expense is validated on the client and the server
- **THEN** both use the same category enum including the new values, and the database CHECK constraint accepts them

### Requirement: Fixed-cost management in building settings
The system SHALL manage building fixed costs from building settings rather than the operations report page.

#### Scenario: Manage fixed costs in settings
- **WHEN** a user with `building-fixed-costs.write` opens `/buildings/[id]/settings`
- **THEN** they can create a fixed cost, end an existing fixed cost with an effective-to period, and view fixed-cost history for that building

#### Scenario: Settings management requires capability
- **WHEN** a user without `building-fixed-costs.write` opens building settings
- **THEN** the fixed-cost management controls are not available to them

#### Scenario: Fixed-cost label can be typed or selected
- **WHEN** an authorized user configures a fixed cost with a typed label or a suggested label
- **THEN** the system stores that label in the existing fixed-cost note field without requiring a schema migration

### Requirement: Read-only fixed costs in operations report
The system SHALL show applicable fixed costs on the operations report without inline management controls.

#### Scenario: Report shows fixed costs read-only
- **WHEN** a user views the operations report for a building/month
- **THEN** the report displays the fixed costs applicable to that period without create or edit controls

### Requirement: Prepaid contribution to report totals
The system SHALL include active prepaid monthly allocation in operations report totals and expose it as a distinct breakdown.

#### Scenario: Total expense includes prepaid
- **WHEN** the operations report is generated for a month with an active prepaid window
- **THEN** the report's total expense and profit figures include the prepaid monthly allocation alongside fixed costs and one-off expenses

#### Scenario: Prepaid breakdown returned
- **WHEN** the report DTO is produced
- **THEN** it includes a prepaid section listing contributing prepaid items and their monthly amounts

#### Scenario: Export includes prepaid
- **WHEN** the operations report is exported to Excel for a month with active prepaid allocation
- **THEN** the workbook includes the prepaid section consistent with the on-screen report

### Requirement: One-off expense label entry
The system SHALL let authorized users choose a suggested label or type a custom label for one-off building expenses while keeping category as the controlled reporting dimension.

#### Scenario: Expense label stored in note
- **WHEN** an authorized user creates or updates a one-off building expense with a typed or selected label
- **THEN** the system stores the label in the existing expense note field and preserves the selected category for report grouping

### Requirement: Expense funding source
The system SHALL mark whether a building expense was paid directly or deducted from the reserve fund.

#### Scenario: Default funding is direct
- **WHEN** an expense is created without specifying a funding source
- **THEN** the system stores `funded_by` = `direct`

#### Scenario: Reserve-funded expense marked in report
- **WHEN** an expense funded from the reserve appears in the operations report
- **THEN** the report marks it as reserve-funded while still counting it as a building expense

#### Scenario: Reserve-funded expense can make reserve negative
- **WHEN** an authorized user creates a reserve-funded expense whose amount exceeds available reserve
- **THEN** the expense is stored and operations report shows a negative reserve balance when applicable

### Requirement: Reserve fund surfaced with the report
The system SHALL surface reserve fund accrual, deduction, monthly balance, and cumulative balance alongside the operations report for authorized users.

#### Scenario: Fund panel shown to authorized users
- **WHEN** a user with `reserve-fund.read` views the operations report for a building
- **THEN** the page shows the effective reserve rate, issued revenue, monthly accrual, monthly reserve deductions, monthly reserve balance, and cumulative reserve balance

#### Scenario: Fund panel hidden without capability
- **WHEN** a user without `reserve-fund.read` views the operations report
- **THEN** the reserve fund panel is not shown and the client does not request reserve fund details

#### Scenario: Manual movement controls removed
- **WHEN** an authorized user views the reserve fund panel
- **THEN** the panel does not show manual deposit or manual withdrawal controls

#### Scenario: Reserve totals follow active expenses
- **WHEN** a reserve-funded expense is voided
- **THEN** the operations report excludes that expense's deduction from reserve totals

### Requirement: Operations report period closure
The system SHALL maintain a close state for each building/month operations report independent of billing period status.

#### Scenario: Report returns closure state
- **WHEN** the monthly operations report is fetched for a building/month
- **THEN** the response includes the report closure status, and missing closure rows are treated as open

#### Scenario: Admin closes report
- **WHEN** an admin closes a building/month operations report
- **THEN** the system marks that report period closed and refreshes the monthly reserve accrual from latest operations profit

#### Scenario: Admin reopens report
- **WHEN** an admin reopens a closed operations report with a reason
- **THEN** the system marks the report period open and allows normal authorized expense edits again

#### Scenario: Non-admin cannot close report
- **WHEN** an owner or manager attempts to close, reopen, or refresh the report accrual
- **THEN** the system rejects the action with a forbidden error

#### Scenario: Closed report locks report inputs
- **WHEN** a report period is closed
- **THEN** expense mutations and configuration changes that affect that building/month are blocked until admin reopens the report

#### Scenario: Cancel prepaid without changing closed history
- **WHEN** a prepaid expense is cancelled from the current open month and it contributed to earlier closed reports
- **THEN** the earlier reports retain their allocations and the cancellation is not blocked by those earlier closed periods

#### Scenario: Current closed report still blocks prepaid cancellation
- **WHEN** the current month operations report is already closed
- **THEN** cancelling a prepaid expense from that month is blocked until an admin reopens the current report

#### Scenario: Auto-close report at month end
- **WHEN** the internal auto-close task runs on the last day of a month in `Asia/Ho_Chi_Minh`
- **THEN** active building reports for that month are closed and reserve accruals are refreshed

#### Scenario: Auto-close skips non-month-end days
- **WHEN** the internal auto-close task runs on any day that is not the last day of the month in `Asia/Ho_Chi_Minh`
- **THEN** it does not close any operations report period

#### Scenario: Report close does not close billing
- **WHEN** an operations report is manually closed, manually reopened, or auto-closed
- **THEN** no billing period is automatically closed or reopened

### Requirement: Operations report period filter respects building operational start
The operations report month/year filter SHALL be constrained by each building's configured operational start period when available.

#### Scenario: Start-period year limits selectable years
- **WHEN** a building has `operational_start_year` set
- **THEN** the year filter excludes years earlier than that value

#### Scenario: Start-period month limits first year months
- **WHEN** selected year equals `operational_start_year` and `operational_start_month` exists
- **THEN** month options start from `operational_start_month` and hide earlier months

#### Scenario: Missing operational start keeps full range
- **WHEN** a building has no operational start values
- **THEN** the report filter uses the default shared range (currentYear ±1, months 1-12)

#### Scenario: Invalid selected period is normalized
- **WHEN** user switches building/year and current month/year selection is no longer valid
- **THEN** the UI auto-selects the first available valid year/month option

### Requirement: Operations reports use a consistent aggregate snapshot
The operations report API SHALL derive billing, expense, prepaid, closure, and reserve values from one consistent period snapshot and SHALL preserve current report formulas and DTOs.

#### Scenario: Load an open report
- **WHEN** an authorized user requests an open period report
- **THEN** the report uses a short-lived scope-safe cache and reflects invalidation after relevant mutations

#### Scenario: Load a closed report
- **WHEN** an authorized user requests a closed period report and no write has bumped the reporting data version
- **THEN** the server may reuse the cached report for up to 5 minutes (closed collection figures can still change through payments); a bump or expiry recomputes it

### Requirement: Non-cash settlement visibility
Reports SHALL distinguish fresh invoice cash receipts from deposit/credit allocations and actual refunds without treating deposit refunds as operating expense.

#### Scenario: Invoice paid from deposit
- **WHEN** settlement applies 650000 of held deposit to invoice balances
- **THEN** debt decreases by 650000 and collected cash does not increase, while electricity revenue remains in its invoice period

### Requirement: Other income of a building

An operator can record an independent receipt in an open report month. The receipt belongs to its building and date, including when there is no corresponding billing period. Each active receipt contributes to total collections once. The billing amounts and invoice debt are derived exclusively from invoices and payments.

#### Scenario: Allocate proceeds directly to reserves
- **WHEN** an authorized operator records a receipt without choosing an allocation
- **THEN** the system credits the full receipt to the reserve, linked to the receipt, and excludes it from both profit metrics and the monthly reserve percentage base

#### Scenario: Allocate proceeds to profit
- **WHEN** an operator chooses profit
- **THEN** both report profit metrics include the full receipt and reserve accrual still uses issued invoice revenue less operating expenses

#### Scenario: Correct a receipt
- **WHEN** an authorized operator changes allocation, edits the amount, or voids the receipt in an open report
- **THEN** the report, linked deposit and audit are consistent, including after retries. A stale edit is rejected.

### Requirement: Operations report data scope and finance metrics
The report and its export SHALL accept `data_scope` (default `real`). A building outside the requested scope is never shown silently: a QA building under `real`, or a real building under `qa`, returns 409 `REPORT_DATA_SCOPE_MISMATCH` with an actionable message and no snapshot read. `qa` and `all` are admin-only (`reporting.qa-scope`). The report carries `isQaBuilding` and a `finance` block (D-07) computed from one additive read-only RPC `operations_report_finance_snapshot` (security invoker, service role only). Amounts are for building B and month M; "active payment" means `deleted_at is null` on a non-void invoice of B.

| Block | Field | Formula | Time basis |
|---|---|---|---|
| Revenue | `revenue.issued` | Σ `total_amount` of period invoices (= `metrics.issuedRevenue`) | invoice period |
| | `revenue.otherIncomeProfit` | Σ active other incomes of the period allocated to profit | report period |
| | `revenue.total` | `issued + otherIncomeProfit` | |
| Collection | `collection.cash` | Σ active cash payments on period invoices | invoice period |
| | `collection.depositOffset` | Σ active `deposit` funded payments on period invoices | invoice period |
| | `collection.creditOffset` | Σ active `credit` funded payments on period invoices | invoice period |
| | `collection.outstanding` | Σ `balance_amount` of period invoices | invoice period |
| | `collection.reconciles` | `cash + depositOffset + creditOffset + outstanding = issued` | |
| Cash flow | `cashFlow.invoiceCash` | Σ active cash payments with `paid_at` in M, any invoice period | `paid_at` |
| | `cashFlow.depositReceipts` | Σ deposit `contract_payments` of B | `paid_at` |
| | `cashFlow.otherContractReceipts` | Σ prepaid_rent, rent, other `contract_payments` of B | `paid_at` |
| | `cashFlow.otherIncome` | Σ non-void building other incomes, both allocation targets | `received_date` |
| | `cashFlow.cashIn` | sum of the four above | |
| | `cashFlow.refunds` | Σ checkout refunds (deposit and credit sources) | `paid_at` |
| | `cashFlow.net` | `cashIn − refunds`; operating expenses are not included (R6) | |
| Deposit | `deposit.received` | = `cashFlow.depositReceipts` | `paid_at` |
| | `deposit.appliedToCharges` | Σ active deposit-funded payments of B, by `paid_at` in M, any invoice period (unlike `collection.depositOffset`, which is by invoice period) | `paid_at` |
| | `deposit.refunded` | refunds whose source is a deposit | `paid_at` |
| | `deposit.heldNow` | Σ `greatest(contract_checkout_source_balance, 0)` over deposit sources of B (D-11), as of `heldAsOf` (now, R7) | now |

Each amount counts exactly once: a deposit receipt is cash-in once; applying it to an invoice is non-cash and appears only in `collection.depositOffset` / `deposit.appliedToCharges`; a refund is cash-out once; reserve-allocated other income is cash-in once and stays out of both profit metrics. Payments on void invoices are excluded (R9). Existing `metrics.*` fields keep their formulas and labels; `settlementAllocationTotal` equals `collection.depositOffset + collection.creditOffset`. `totalCollectedCash` is kept as "invoice-period cash + period other income" (R11, D-07 conflict note); the transaction-date view is `cashFlow`.

#### Scenario: Month with deposit, offset, refund, other income and reserve
- **WHEN** a fixture month contains a deposit receipt, a deposit offset, a refund, other income and a reserve allocation
- **THEN** every amount appears in exactly one place per the table and `collection.reconciles` is true

#### Scenario: Payment of an earlier invoice
- **WHEN** cash for a previous month's invoice is received in M
- **THEN** it counts in M's `cashFlow.invoiceCash` but not in M's period `collection.cash`

#### Scenario: Out-of-scope building
- **WHEN** a QA building's report is requested under the default `real` scope
- **THEN** the response is 409 `REPORT_DATA_SCOPE_MISMATCH`

#### Scenario: Finance RPC unavailable
- **WHEN** the finance RPC is missing or fails
- **THEN** the report still renders with `finance: null`, the failure is logged with `console.error`, and the UI shows "Chỉ số dòng tiền đang được cập nhật." instead of a 5xx

### Requirement: Profit sharing between building owners
The operations report SHALL show "Chia lợi nhuận" for a building and month. Shareholders are named people per building (optional link to a user account, unique active name, case-insensitive). A plan holds ratios in basis points (1 to 10000) that total exactly 10000 (100.00 %), has one remainder recipient, applies from its effective month until a later plan, and saving a plan for a month that already has one voids the old row (history kept). Distributable profit follows the accrual basis: `max(profitByRevenue − applied reserve accrual, 0)`, where the accrual is read by the database function from non-voided `monthly_accrual` reserve transactions; the cash net is context only and shown with a warning. An allocation can be locked only for a closed report whose `closed_at` equals the value the server read. The split is `floor(distributable × ratio_bp / 10000)` per shareholder and the whole remainder goes to the remainder recipient. Actual distributions are recorded by hand after money was paid outside the app (amount, paid date, method, reference, note); the sum of active distributions per shareholder and month never exceeds that shareholder's allocated amount, and a distribution is voided with a reason, never deleted. Nothing moves money automatically. Roles: admin and owners assigned to the building read, save plans and ratios, record and void distributions; only admin locks or re-locks an allocation; managers and tenants have no access. Writes are audited `SECURITY DEFINER` functions that re-check role and assignment, serialize on the same advisory lock as report close and reopen, replay idempotently by `operation_id` and append the audit row in the same transaction.

#### Scenario: Remainder goes to one recipient
- **WHEN** distributable is 1,000,001 VND and the lines are A 3334 bp (remainder recipient), B 3333 bp and C 3333 bp
- **THEN** the amounts are A 333,401, B 333,300 and C 333,300, totalling 1,000,001

#### Scenario: Ratios must total 100 %
- **WHEN** a plan whose ratios do not total 10000 bp is saved
- **THEN** it is rejected with `PROFIT_SHARE_RATIO_TOTAL`

#### Scenario: Owner cannot lock
- **WHEN** an owner tries to lock an allocation
- **THEN** it is rejected with `PROFIT_SHARE_FORBIDDEN` and the UI shows no lock button to owners

#### Scenario: Report not closed or changed
- **WHEN** locking or recording while the report is open, or after it was reopened and closed again
- **THEN** the call fails with `PROFIT_SHARE_REPORT_OPEN` or `PROFIT_SHARE_REPORT_CHANGED`; recording also fails when the live applied reserve accrual differs from the locked one

#### Scenario: Over-distribution
- **WHEN** a recorded amount would push a shareholder's active distributions above the allocated amount
- **THEN** it is rejected with 409 `PROFIT_SHARE_OVER_DISTRIBUTED`

#### Scenario: Plan start month defaults to the month after the latest allocation
- **WHEN** an admin or owner opens the plan modal for a month
- **THEN** the effective month defaults to the month after the building's latest allocation (the viewed month when there is none), with a hint explaining the default

#### Scenario: Plan line validation is Vietnamese
- **WHEN** a plan line is empty or invalid
- **THEN** the modal shows a Vietnamese message, never raw schema text

#### Scenario: Re-lock needs a closed report
- **WHEN** the report is open
- **THEN** the re-lock action is hidden and the server rejects it with 409 and "Báo cáo tháng chưa chốt. Chốt báo cáo trước khi chốt số chia."

#### Scenario: Plan changes after allocation
- **WHEN** a plan change would affect a month that already has an active allocation
- **THEN** it is rejected with `PROFIT_SHARE_PERIOD_ALLOCATED`; re-locking over recorded distributions fails with `PROFIT_SHARE_HAS_DISTRIBUTIONS`

#### Scenario: Other stable error codes
- **WHEN** other rules fail
- **THEN** the code is one of `PROFIT_SHARE_NO_PLAN`, `NOT_ALLOCATED`, `ALREADY_ALLOCATED`, `VOIDED`, `NOT_FOUND`, `SHAREHOLDER_NOT_FOUND`, `OPERATION_CONFLICT`, `INVALID` (all prefixed `PROFIT_SHARE_`)
