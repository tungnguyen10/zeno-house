---
type: Implementation Plan
title: "V2 Wave 3 execution plan — reporting data scope, scope-safe dashboard cache and finance metrics"
status: draft
tags: [v2, reporting, dashboard, operations-report, finance, qa-scope, sdd]
---

# V2 Wave 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change).

**Goal:** Business totals stop mixing QA and real buildings, and every money figure has one written formula.
- **P06-1 (R-009, S7 remainder):** the dashboard, the operations report and its Excel export take a data scope `real | qa | all`. The default is `real`, so QA buildings drop out of totals without being hidden.
- **P08-1:** the dashboard cache key carries the resolved building scope, the data scope, the viewer role, the day and a data version. A cached entry is only returned when its stored scope fingerprint equals the caller's, so no user or scope can receive another's totals.
- **P06-2 (D-07):** the operations report gets a separate finance block: revenue (accrual), collection by invoice period, cash flow by transaction date, deposit received / applied / refunded / held. A fixture month proves every amount is counted exactly once.

**Architecture:**
- **Scope resolution (server only).** A new `getReportingScope(event, user, dataScope)` in `server/utils/scope.ts` intersects the existing visibility scope (`getVisibleBuildingIds`: assignment minus hidden) with the QA flag (`buildings.is_qa`). Services pass the resulting id list to the unchanged repositories. The `dashboard_source_snapshot` RPC already accepts `p_building_ids uuid[]`, so the dashboard needs no SQL change.
- **Per-building report.** The operations report and export are per building. The service rejects a building whose QA flag does not match the requested scope (`REPORT_DATA_SCOPE_MISMATCH`, 409) before any snapshot read. The page filters its building picker by scope, so the error only appears on a stale or hand-made request.
- **Data version.** A per-instance counter, `server/utils/reporting-data-version.ts`, is bumped by a Nitro `beforeResponse` hook after every successful non-GET `/api/**` response, and by `invalidateOperationsReport`. The dashboard and operations-report cache keys include it. Cross-instance staleness stays bounded by the TTLs. The closed-report TTL drops from 24 h to 5 min, because invoice payments can still change a closed report's collection figures.
- **Finance metrics.** One additive, read-only SQL function, `public.operations_report_finance_snapshot(uuid, integer, integer)`, returns the raw sums in one round trip, in parallel with the existing `operations_report_snapshot`. It reuses `public.contract_checkout_source_balance` for held deposit, so D-11 is never re-implemented in TypeScript. A pure TypeScript builder composes the DTO and its invariants.

**Tech Stack:** Nuxt 4 + Nitro, TypeScript, Zod, Vitest (happy-dom), Supabase Postgres 17, Supabase Management API for read-only and rollback-only checks.

**Spec:**
- [implementation-plan.md](./implementation-plan.md): S7, P06-1, P06-2, P08-1, decisions D-07 and D-11, and the Wave roadmap row 3.
- [risk-register.md](./risk-register.md): R-009 ("Default exclusion + explicit QA opt-in and export/dashboard parity tests").
- [dashboard-api.md](../../capabilities/dashboard-api.md): "Repeated scoped request" — the cache is reused only for the same resolved scope.
- [operations-report.md](../../capabilities/operations-report.md): "Operations reports use a consistent aggregate snapshot" and "Non-cash settlement visibility".
- [operations-report-export.md](../../capabilities/operations-report-export.md).
- [building-visibility.md](../../capabilities/building-visibility.md): hidden buildings are excluded from lists and aggregates; this wave keeps that rule in every data scope.
- [contract-payments.md](../../capabilities/contract-payments.md): held deposit per D-11.
- [project-standards.md](../../architecture/project-standards.md): production database safety policy.

**Production data at planning time** (read-only, 2026-12-04):

| Item | Value |
|---|---|
| Buildings | 4, all `is_qa = false`, `is_hidden = false`, `active`. No QA building exists today. |
| `contract_payments` | 45 rows, all `payment_type = 'deposit'`, total 123,850,000 |
| `contract_checkout_sources` | 45, all contract-level deposit sources (`payment_id is null`) |
| Statements, refunds, non-cash `invoice_payments` | 0 / 0 / 0 |
| `invoice_payments` | 415 rows, all `funding_source = 'cash'`; 6 soft-deleted |
| `building_other_incomes` (active) | 3 rows, all `allocation_target = 'reserve_fund'`, total 3,280,000 |

Today, `real` scope therefore returns the same totals as before. The behavior change becomes visible only once a QA clone exists. Offsets and refunds are 0 in production, so the finance block can be checked against the existing `collectedCash` / `settlementAllocationTotal` figures.

**Source anchors (verified on `master-implementation-plan@1a692cc2`):**
- `server/services/dashboard/index.ts`: `dashboardCacheKey(buildingIds)` uses the month plus sorted ids, has no version, no role and no data scope, and is never invalidated.
- `server/repositories/dashboard/index.ts`: `getSummary(event, buildingIds)`. `null` means unscoped (includes QA); `[]` returns the empty summary.
- `server/utils/scope.ts`: `getAssignedBuildingIds`, `getVisibleBuildingIds` (event-context cached), `assertBuildingScope`.
- `server/repositories/buildings/visibility.ts`: `findHiddenIds`, `findVisibleIds`.
- `server/services/operations-report/report.ts`: `getReport` (cache key without version) and `assertBuildingReadable`.
- `server/services/operations-report/cache.ts`: open TTL 15 s, closed TTL 86,400,000 ms.
- `server/services/operations-report/export.ts`: `buildWorkbook`.
- `server/repositories/operations-report/report.ts:87-134`: `fetchSnapshot` → `operations_report_snapshot`, defined in `supabase/migrations/20261118100000_operations_other_incomes.sql:260-384`.
- `app/composables/useDashboardSummary.ts` and `app/composables/operations-report/useOperationsReport.ts`.
- `app/pages/dashboard/index.vue` (header actions at lines 158-181) and `app/pages/dashboard/operations-report/index.vue` (metric grids at lines 512-541).
- `app/components/operations-report/OperationsReportFilterBar.vue`.
- `app/utils/building-label.ts`: `buildingOptionLabel` already appends `· QA`.
- The generated `app/types/database.types.ts` already has `buildings.is_qa`.

## Metric formulas (D-07) — the contract every task implements

All amounts are for building **B** and report month **M** = `[make_date(y, m, 1), make_date(y, m, 1) + 1 month)`. "Period invoices" means non-void `invoices` of B's `billing_periods` row for (y, m). "Active payment" means `invoice_payments.deleted_at is null` on a non-void invoice of B (joined through `billing_periods.building_id`).

| Block | Field | Formula | Time basis | Source |
|---|---|---|---|---|
| Revenue (accrual) | `revenue.issued` | Σ `total_amount` of period invoices (= existing `metrics.issuedRevenue`) | invoice period | `operations_report_snapshot` |
| | `revenue.otherIncomeProfit` | Σ active other incomes of (y, m) with `allocation_target = 'profit'` (= existing `otherIncomeProfitTotal`) | report period | same |
| | `revenue.total` | `issued + otherIncomeProfit` (= existing `totalOperatingRevenue`) | | TypeScript |
| Collection (invoice period) | `collection.cash` | Σ active `funding_source = 'cash'` payments on period invoices (= existing `collectedCash`) | invoice period | `operations_report_snapshot` |
| | `collection.depositOffset` | Σ active `funding_source = 'deposit'` payments on period invoices | invoice period | new RPC `period_deposit_offset` |
| | `collection.creditOffset` | Σ active `funding_source = 'credit'` payments on period invoices | invoice period | new RPC `period_credit_offset` |
| | `collection.outstanding` | Σ `balance_amount` of period invoices (= existing `debt`) | invoice period | `operations_report_snapshot` |
| | `collection.reconciles` | `cash + depositOffset + creditOffset + outstanding = issued`, which holds because `balance_amount = total_amount − paid_amount` and `paid_amount` sums every active payment. S3 found 0 inconsistencies | | TypeScript |
| Cash flow (transaction date) | `cashFlow.invoiceCash` | Σ active cash payments of B with `paid_at` in M, any invoice period | `paid_at` | new RPC `cash_invoice_payments` |
| | `cashFlow.depositReceipts` | Σ `contract_payments.amount`, `payment_type = 'deposit'`, `contracts.building_id = B`, `paid_at` in M | `paid_at` | `deposit_receipts` |
| | `cashFlow.otherContractReceipts` | Same with `payment_type in ('prepaid_rent', 'rent', 'other')` | `paid_at` | `other_contract_receipts` |
| | `cashFlow.otherIncome` | Σ non-void `building_other_incomes` of B with `received_date` in M (both allocation targets: reserve-allocated money is still cash received) | `received_date` | `other_income_received` |
| | `cashFlow.cashIn` | `invoiceCash + depositReceipts + otherContractReceipts + otherIncome` | | TypeScript |
| | `cashFlow.refunds` | Σ `contract_checkout_refunds.amount` with `paid_at` in M, checkout of B (deposit and credit sources) | `paid_at` | `refunds_total` |
| | `cashFlow.net` | `cashIn − refunds`. Operating expenses are **not** in this block (ruling R6) | | TypeScript |
| Deposit | `deposit.received` | = `cashFlow.depositReceipts` | `paid_at` | |
| | `deposit.appliedToCharges` | Σ active `funding_source = 'deposit'` payments of B with `paid_at` in M, any invoice period | `paid_at` | `cash_deposit_offsets` |
| | `deposit.refunded` | Refunds of M whose source has `source_type = 'deposit'` | `paid_at` | `deposit_refunds` |
| | `deposit.heldNow` | Σ `greatest(contract_checkout_source_balance(s.id), 0)` over deposit sources (`source_type = 'deposit' and payment_id is null`) of contracts with `building_id = B`. This is D-11: `least(agreed, received chain) − allocations − refunds` | now (`heldAsOf`) | `deposit_held_now`, `as_of` |

**Exactly-once rules:**
- A deposit receipt is cash-in once, in `depositReceipts`.
- Applying it to an invoice is non-cash: it appears in `collection.depositOffset` / `deposit.appliedToCharges` and never in `invoiceCash`.
- A refund is cash-out once.
- Reserve-allocated other income is cash-in once, and stays out of both profit metrics (unchanged).
- Existing `metrics.*` fields keep their current formulas and labels (DTO compatibility). `settlementAllocationTotal` equals `collection.depositOffset + collection.creditOffset`.

## Global Constraints

- **Layering:**
  - Flow: page/component → composable → `server/api/**` → service → repository → Supabase.
  - Services own permissions, scope and the data-scope gate. Repositories only query.
  - Validators live in `app/utils/validators/**` and are shared by client and server. Constants live in `app/utils/constants/**`. DTOs live in `app/types/**`.
  - Never edit `app/types/database.types.ts` by hand. The new RPC is called with `as never` casts, like `operations_report_snapshot`.
  - No browser Supabase table queries.
- **Scope is security:**
  - The data scope only narrows the existing visibility scope. It must never widen it: a manager selecting `qa` or `all` sees only QA buildings they are assigned to.
  - Hidden buildings stay excluded in every data scope.
- **Production database access:**
  - Subagents never connect to it. The controller runs read-only queries and `BEGIN…ROLLBACK` fixtures only.
  - The single migration in this wave (`20261211090000`) is applied only with the owner's approval for that file, one file at a time.
  - Never run `supabase db push`, backfills, data repair or destructive SQL.
- **SQL conventions:**
  - New functions: `language sql stable security invoker set search_path = ''`, `revoke all … from public, anon, authenticated;` and `grant execute … to service_role;`.
  - Migrations start with `begin;` and `set local lock_timeout = '5s';` and end with `commit;`.
  - No `create or replace` of existing functions in this wave.
- **Missing RPC:** a missing finance RPC at runtime (`42883` / `PGRST202` naming `operations_report_finance_snapshot`) returns `finance: null` and logs one warning. The rest of the report still renders. This is a read-only path, so no 503 is needed.
- **UI and copy:**
  - Copy is Vietnamese with full diacritics; if unsure, use English. No unaccented Vietnamese.
  - Icons only through nuxt-svgo components from `app/assets/icons/`; no inline `<svg>`.
  - Follow `.agents/skills/zeno-house/references/ui-polish-workflow.md` (`frontend-design` + Hallmark, focused depth) and reuse `UiSelect`, `UiBadge`, `UiMetric`, `UiMetricGrid`, `UiSection` and `UiAlert`. No new tokens, themes or primitives.
- **Lint (CI gate; ESLint cannot run in this sandbox):**
  - Use exactly one `import … from 'vitest'` line per test file.
  - Keep Vue attribute order: directives (`v-if`/`v-for`) → `key` → `v-model` → other attributes → events.
  - Use the existing import order style.
- **Commits and tests:**
  - One commit per task, committed with `HUSKY=0 git commit`. The message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
  - Run tests with `npx vitest run <paths>`. Ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines.
  - Typecheck with `npx vue-tsc -b --noEmit`. `npm run typecheck` (`nuxt typecheck`) is equivalent if `vue-tsc -b` is unavailable.

## Review Focus

1. **Scope widening (privacy).** A manager assigned to building A and QA building Q asks for `data_scope=all` or `qa`. The result must contain only A and/or Q, never another QA building or a hidden one. Admin `real` with a QA building present must send an explicit id list to the repository, never `null`, because `null` means every building including QA. Pinned in Task 2 `getReportingScope` tests and the Task 4 test "passes exactly the resolved ids".
2. **Cross-user or cross-scope cache leak.** Two callers with different resolved ids, roles or data scopes must never share an entry. Even under a forced hash collision, the entry's stored scope fingerprint must not match, so the service recomputes. Pinned in Task 4 `cache.test.ts` and `cache-collision.test.ts`.
3. **Stale totals after a write.** After a successful POST, PATCH or DELETE (for example a payment), the next dashboard or report read on the same instance must recompute. The version is captured **before** the read, so a read that overlaps a write cannot store fresh-looking stale data under the new version. Pinned in Task 3 plugin tests, Task 4 "version bump" and Task 5 "closed report recomputes after a bump / after 5 minutes".
4. **Double counting in D-07 metrics.** A deposit applied to an invoice must not appear as invoice cash. A refund must not reduce revenue. Reserve other income is cash but not profit. A payment made in M for a February invoice belongs to M's cash flow but not to M's period collection. Pinned in Task 6 fixture checks 1–8 and the Task 7 builder tests.
5. **Real-only export and report.** A QA building cannot be exported or reported under the default `real` scope (409 `REPORT_DATA_SCOPE_MISMATCH`, no snapshot read). A QA export is visibly marked in its title and filename. A real export keeps its accepted filename. Pinned in Task 5 service and export tests.

## Open decisions / rulings (docs are silent; recommended defaults applied in this plan)

| ID | Question | Ruling applied (recommended default) | Alternative |
|---|---|---|---|
| R1 | Is `qa` / `all` admin-only? | **Overridden by owner (D-12): yes, admin-only** (`reporting.qa-scope`, implemented in `0b57b8de`). Original recommendation, superseded: **No.** Every role that can read the dashboard or report may choose it, because the result is always bounded by assignment and visibility. The selector only renders when the caller's visible scope contains at least one QA building (`meta.qaBuildingsAvailable`, or `buildings.some(isQa)`). | Admin-only capability `reporting.qa-scope` in `ADMIN_ONLY_CAPABILITIES`; non-admin `qa`/`all` → 403. |
| R2 | Do hidden buildings appear in `qa` / `all`? | **No.** Visibility applies first in every scope. The S7 interim procedure becomes: unhide the QA building — `real` now excludes it from totals. | `qa` includes hidden QA buildings for admin. |
| R3 | What happens when the data scope excludes the requested building of a per-building report? | 409 `REPORT_DATA_SCOPE_MISMATCH` with an actionable message. The report is never shown silently. | Auto-widen the scope and badge the report. |
| R4 | Export naming | Real buildings keep the accepted filename and title. A QA building export gets the title suffix `— DỮ LIỆU QA` and the filename prefix `bao-cao-van-hanh-qa-`. | Always add a scope row. |
| R5 | Which other cross-building surfaces change? | Only the dashboard, the operations report and its export (R-009 business totals). Contracts, tenants, rooms and invoice lists, tenants export, the billing period list and AI tools keep the visibility scope. QA rows there already carry QA labels. | Follow-up task in Wave 5 to add the scope to the invoice browse and tenants export. |
| R6 | Does cash flow include expenses? | **No.** Operating expenses stay in the profit metrics; fixed costs have no transaction date. The block is named "Dòng tiền thu – hoàn" (tenant and other-income money in, refunds out). | Add direct expenses by `expense_date` as `cashOut.expenses`. |
| R7 | Is held deposit as-of month end or now? | **Now**, labelled with `heldAsOf`. This reuses the D-11 function exactly; an as-of variant would duplicate the chain logic in SQL. | Add `contract_checkout_source_balance_asof(source, date)` later. |
| R8 | Time basis for other income in cash flow | `received_date` (transaction date). The existing period-based `otherIncomeTotal` is unchanged. | Use `period_year` / `period_month`. |
| R9 | Payments on void invoices | Excluded from every block, consistent with the existing snapshot (S1 unissue never voids a paid invoice). | Include them in cash flow. |
| R10 | Dashboard `paidAmount` / `collectionRate` | Unchanged: `Σ invoices.paid_amount`, which includes non-cash offsets. Documented in `dashboard-api.md`. Production has 0 offsets. | Switch to cash-only through a dashboard RPC change (needs a migration, Wave 5). |
| R11 | Existing `totalCollectedCash` (D-07 conflict note) | Kept as is for DTO and export compatibility, and documented as "invoice-period cash + period other income". The D-07 transaction-date view is `cashFlow`. | Rename the label to "Tổng thu của kỳ (hóa đơn + thu khác)". |
| R12 | Cross-instance freshness | The version is per instance. Staleness is bounded by TTL: dashboard 20 s, open report 15 s, closed report 5 min (was 24 h). | Shared version in the database (one extra query per read). |
| R13 | Day boundary of the dashboard key | UTC `toISOString().slice(0, 10)`, matching the repository's `today`. | Vietnam day. |

The controller confirms R1 and R10 with the owner before Task 8 ships. Everything else is implementable as ruled.

---

### Task 1: Shared data-scope contract

**Files:**
- Create: `app/utils/constants/data-scope.ts`, `app/utils/validators/data-scope.ts`, `app/utils/data-scope.ts`
- Modify: `app/utils/validators/operations-report.ts`
- Test: `tests/utils/data-scope.test.ts`

**Interfaces:**
- Consumes: `operationsReportQuerySchema` (unchanged; close and reopen keep using it).
- Produces:
  - `DATA_SCOPES = ['real', 'qa', 'all'] as const`, `type DataScope`, `DATA_SCOPE_LABELS: Record<DataScope, string>`.
  - `dataScopeSchema` (default `'real'`) and `dashboardSummaryQuerySchema` (`{ data_scope }`).
  - `operationsReportViewQuerySchema` and `type OperationsReportViewQuery` (report and export only).
  - `matchesDataScope(isQa, scope)`, `parseDataScope(value)` and `filterByDataScope(items, scope)`.

**Step 1: Write the failing test** — `tests/utils/data-scope.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import { DATA_SCOPE_LABELS } from '~/utils/constants/data-scope'
import { filterByDataScope, matchesDataScope, parseDataScope } from '~/utils/data-scope'
import { dashboardSummaryQuerySchema, dataScopeSchema } from '~/utils/validators/data-scope'
import {
  operationsReportCloseSchema,
  operationsReportViewQuerySchema,
} from '~/utils/validators/operations-report'

const base = { building_id: '00000000-0000-4000-8000-000000000001', period_year: '2026', period_month: '7' }

describe('data scope contract', () => {
  it('defaults every reporting query to real', () => {
    expect(dashboardSummaryQuerySchema.parse({})).toEqual({ data_scope: 'real' })
    expect(operationsReportViewQuerySchema.parse(base).data_scope).toBe('real')
  })

  it('rejects unknown scopes', () => {
    expect(dataScopeSchema.safeParse('test').success).toBe(false)
    expect(dashboardSummaryQuerySchema.safeParse({ data_scope: 'REAL' }).success).toBe(false)
  })

  it('keeps close/reopen inputs free of data scope', () => {
    expect(operationsReportCloseSchema.parse({ ...base, data_scope: 'qa' })).not.toHaveProperty('data_scope')
  })

  it.each([
    [false, 'real', true], [true, 'real', false],
    [false, 'qa', false], [true, 'qa', true],
    [false, 'all', true], [true, 'all', true],
  ] as const)('isQa=%s scope=%s → %s', (isQa, scope, expected) => {
    expect(matchesDataScope(isQa, scope)).toBe(expected)
  })

  it('parses route values safely and filters by flag', () => {
    expect(parseDataScope('qa')).toBe('qa')
    expect(parseDataScope(['all'])).toBe('all')
    expect(parseDataScope('bogus')).toBe('real')
    expect(parseDataScope(undefined)).toBe('real')
    const items = [{ id: 'a', isQa: false }, { id: 'q', isQa: true }]
    expect(filterByDataScope(items, 'real').map(i => i.id)).toEqual(['a'])
    expect(filterByDataScope(items, 'qa').map(i => i.id)).toEqual(['q'])
    expect(filterByDataScope(items, 'all').map(i => i.id)).toEqual(['a', 'q'])
  })

  it('labels every scope in Vietnamese', () => {
    expect(DATA_SCOPE_LABELS).toEqual({ real: 'Dữ liệu thật', qa: 'Dữ liệu QA', all: 'Tất cả' })
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/data-scope.test.ts`. Expected: FAIL (the modules are missing).

**Step 3: Implement**

`app/utils/constants/data-scope.ts`:

```ts
/** Reporting data scope (R-009): real buildings by default, QA copies only on explicit opt-in. */
export const DATA_SCOPES = ['real', 'qa', 'all'] as const
export type DataScope = (typeof DATA_SCOPES)[number]

export const DATA_SCOPE_LABELS: Record<DataScope, string> = {
  real: 'Dữ liệu thật',
  qa: 'Dữ liệu QA',
  all: 'Tất cả',
}
```

`app/utils/validators/data-scope.ts`:

```ts
import { z } from 'zod'
import { DATA_SCOPES } from '~/utils/constants/data-scope'

export const dataScopeSchema = z.enum(DATA_SCOPES).default('real')

export const dashboardSummaryQuerySchema = z.object({
  data_scope: dataScopeSchema,
})

export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>
```

`app/utils/data-scope.ts`:

```ts
import type { DataScope } from '~/utils/constants/data-scope'
import { dataScopeSchema } from '~/utils/validators/data-scope'

export function matchesDataScope(isQa: boolean, scope: DataScope): boolean {
  if (scope === 'all') return true
  return scope === 'qa' ? isQa : !isQa
}

export function parseDataScope(value: unknown): DataScope {
  const raw = Array.isArray(value) ? value[0] : value
  const parsed = dataScopeSchema.safeParse(raw ?? undefined)
  return parsed.success ? parsed.data : 'real'
}

export function filterByDataScope<T extends { isQa?: boolean | null }>(items: T[], scope: DataScope): T[] {
  return items.filter(item => matchesDataScope(item.isQa === true, scope))
}
```

In `app/utils/validators/operations-report.ts`, add after `OperationsReportQuery`:

```ts
import { dataScopeSchema } from '~/utils/validators/data-scope'

/** Report read/export query. Close/reopen stay on `operationsReportQuerySchema` (no data scope). */
export const operationsReportViewQuerySchema = operationsReportQuerySchema.extend({
  data_scope: dataScopeSchema,
})
export type OperationsReportViewQuery = z.infer<typeof operationsReportViewQuerySchema>
```

**Step 4:** Run the test. Expected: PASS. Then run `npx vue-tsc -b --noEmit`.

**Step 5:** Commit:

```bash
git add app/utils/constants/data-scope.ts app/utils/validators/data-scope.ts app/utils/data-scope.ts app/utils/validators/operations-report.ts tests/utils/data-scope.test.ts
HUSKY=0 git commit -m "feat(reporting): shared real/qa/all data scope contract (P06-1)" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: Server reporting scope resolution

**Files:**
- Modify: `server/repositories/buildings/visibility.ts` (add `findQaIds`), `server/utils/scope.ts` (add `getReportingScope`)
- Modify: `server/services/buildings/index.ts:154-155` and `server/services/buildings/qa-clone.ts:37`. Also reset `event.context.__qaBuildingIds = undefined` wherever `__visibleBuildingScope` is reset.
- Test: `tests/server/utils/building-visibility-scope.test.ts` (extend)

**Interfaces:**
- Consumes: `getVisibleBuildingIds(event, user)` and `BuildingVisibilityRepository.findVisibleIds`.
- Produces:
  - `BuildingVisibilityRepository.findQaIds(event): Promise<string[]>`, which runs `select id from buildings where is_qa = true`.
  - `interface ReportingScope { buildingIds: string[] | null; dataScope: DataScope; qaBuildingIds: string[] }`.
  - `getReportingScope(event, user, dataScope): Promise<ReportingScope>`.
    - `buildingIds === null` only when the result covers every building and no QA building has to be excluded.
    - `qaBuildingIds` lists the QA buildings inside the caller's **visible** scope, whatever the selected scope.

**Step 1: Write the failing tests.** Add `findQaIds: vi.fn()` to `visibilityRepoMocks`. In `beforeEach`, set `visibilityRepoMocks.findQaIds.mockResolvedValue([])`. Append:

```ts
describe('getReportingScope', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    visibilityRepoMocks.findHiddenIds.mockResolvedValue([])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue([])
    visibilityRepoMocks.findQaIds.mockResolvedValue([])
  })

  it('keeps admin unscoped for real/all while no QA building exists', async () => {
    const { getReportingScope } = await import('../../../server/utils/scope')
    await expect(getReportingScope(event(), user('admin'), 'real'))
      .resolves.toEqual({ buildingIds: null, dataScope: 'real', qaBuildingIds: [] })
    await expect(getReportingScope(event(), user('admin'), 'all'))
      .resolves.toEqual({ buildingIds: null, dataScope: 'all', qaBuildingIds: [] })
    await expect(getReportingScope(event(), user('admin'), 'qa'))
      .resolves.toEqual({ buildingIds: [], dataScope: 'qa', qaBuildingIds: [] })
    expect(visibilityRepoMocks.findVisibleIds).not.toHaveBeenCalled()
  })

  it('never passes null for admin real scope once a QA building exists', async () => {
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-1'])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue(['a', 'qa-1'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    expect((await getReportingScope(event(), user('admin'), 'real')).buildingIds).toEqual(['a'])
    expect((await getReportingScope(event(), user('admin'), 'qa')).buildingIds).toEqual(['qa-1'])
    expect((await getReportingScope(event(), user('admin'), 'all')).buildingIds).toBeNull()
  })

  it('narrows a manager scope and never widens it', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a', 'qa-1', 'qa-hidden'])
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['qa-hidden'])
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-1', 'qa-hidden', 'qa-other'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    const real = await getReportingScope(event(), user('manager'), 'real')
    const qa = await getReportingScope(event(), user('manager'), 'qa')
    const all = await getReportingScope(event(), user('manager'), 'all')

    expect(real).toEqual({ buildingIds: ['a'], dataScope: 'real', qaBuildingIds: ['qa-1'] })
    expect(qa.buildingIds).toEqual(['qa-1'])
    expect(all.buildingIds).toEqual(['a', 'qa-1'])
    for (const scope of [real, qa, all]) {
      expect(scope.buildingIds).not.toContain('qa-other')
      expect(scope.buildingIds).not.toContain('qa-hidden')
    }
  })

  it('returns an empty QA scope for a manager without QA assignments', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a'])
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-other'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    await expect(getReportingScope(event(), user('manager'), 'qa'))
      .resolves.toEqual({ buildingIds: [], dataScope: 'qa', qaBuildingIds: [] })
  })

  it('loads QA ids once per request', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a'])
    const requestEvent = event()
    const { getReportingScope } = await import('../../../server/utils/scope')
    await getReportingScope(requestEvent, user('owner'), 'real')
    await getReportingScope(requestEvent, user('owner'), 'qa')
    expect(visibilityRepoMocks.findQaIds).toHaveBeenCalledTimes(1)
  })
})
```

**Step 2:** Run `npx vitest run tests/server/utils/building-visibility-scope.test.ts`. Expected: FAIL.

**Step 3: Implement**

`server/repositories/buildings/visibility.ts`: add

```ts
  async findQaIds(event: H3Event): Promise<string[]> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('buildings')
      .select('id')
      .eq('is_qa', true)
    if (error) throwDbError(error, 'buildings.findQaIds')
    return (data ?? []).map((row: { id: string }) => row.id)
  },
```

`server/utils/scope.ts`: add

```ts
import type { DataScope } from '~/utils/constants/data-scope'

async function getQaBuildingIds(event: H3Event): Promise<string[]> {
  if (event.context.__qaBuildingIds !== undefined) return event.context.__qaBuildingIds
  const ids = await BuildingVisibilityRepository.findQaIds(event)
  event.context.__qaBuildingIds = ids
  return ids
}

export interface ReportingScope {
  /** Ids to aggregate; `null` = every building (only when no QA building must be excluded). */
  buildingIds: string[] | null
  dataScope: DataScope
  /** QA buildings inside the caller's visible scope, independent of `dataScope`. */
  qaBuildingIds: string[]
}

/**
 * Reporting scope (R-009): visibility scope narrowed by the QA flag. Never widens
 * `getVisibleBuildingIds`; `null` is returned only where it already meant "all".
 */
export async function getReportingScope(
  event: H3Event,
  user: AuthUser,
  dataScope: DataScope,
): Promise<ReportingScope> {
  const visible = await getVisibleBuildingIds(event, user)
  const qaIds = await getQaBuildingIds(event)
  const qaSet = new Set(qaIds)

  if (visible === null) {
    if (dataScope === 'all') return { buildingIds: null, dataScope, qaBuildingIds: qaIds }
    if (dataScope === 'qa') return { buildingIds: qaIds, dataScope, qaBuildingIds: qaIds }
    if (qaIds.length === 0) return { buildingIds: null, dataScope, qaBuildingIds: [] }
    const all = await BuildingVisibilityRepository.findVisibleIds(event)
    return { buildingIds: all.filter(id => !qaSet.has(id)), dataScope, qaBuildingIds: qaIds }
  }

  const qaInScope = visible.filter(id => qaSet.has(id))
  const buildingIds = dataScope === 'all'
    ? visible
    : dataScope === 'qa'
      ? qaInScope
      : visible.filter(id => !qaSet.has(id))
  return { buildingIds, dataScope, qaBuildingIds: qaInScope }
}
```

Then reset `event.context.__qaBuildingIds = undefined` next to the two existing `__visibleBuildingScope = undefined` resets.

**Step 4:** Run the test. Expected: PASS. Also run `npx vitest run tests/server/utils/scope.test.ts` (no regression) and `npx vue-tsc -b --noEmit`.

**Step 5:** Commit `feat(reporting): resolve real/qa/all reporting scope on the server (P06-1)` with the trailer.

---

### Task 3: Reporting data version (P08-1 base)

**Files:**
- Create: `server/utils/reporting-data-version.ts`, `server/plugins/reporting-data-version.ts`
- Modify: `server/services/operations-report/cache.ts`, so that `invalidateOperationsReport` also calls `bumpReportingDataVersion()`. This covers mutations outside HTTP, such as Nitro tasks.
- Test: `tests/server/utils/reporting-data-version.test.ts`

**Interfaces:**
- Produces:
  - `getReportingDataVersion(): number`.
  - `bumpReportingDataVersion(): number`.
  - `isDataMutationResponse(method: string, path: string, status: number): boolean`.
  - A Nitro plugin that bumps the version in `beforeResponse` for successful non-GET, non-HEAD, non-OPTIONS `/api/**` responses.
- Note: over-bumping is safe (it only causes a cache miss). Under-bumping is what the tests guard against.

**Step 1: Write the failing test**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bumpReportingDataVersion,
  getReportingDataVersion,
  isDataMutationResponse,
} from '../../../server/utils/reporting-data-version'

describe('reporting data version', () => {
  it('bumps monotonically', () => {
    const before = getReportingDataVersion()
    expect(bumpReportingDataVersion()).toBe(before + 1)
    expect(getReportingDataVersion()).toBe(before + 1)
  })

  it.each([
    ['POST', '/api/billing/payments', 200, true],
    ['PATCH', '/api/contracts/abc', 204, true],
    ['DELETE', '/api/building-expenses/abc', 200, true],
    ['PUT', '/api/buildings/abc/visibility', 201, true],
    ['GET', '/api/dashboard/summary', 200, false],
    ['HEAD', '/api/dashboard/summary', 200, false],
    ['OPTIONS', '/api/billing/payments', 204, false],
    ['POST', '/api/billing/payments', 409, false],
    ['POST', '/api/billing/payments', 500, false],
    ['POST', '/_nuxt/entry.js', 200, false],
    ['post', '/api/x', 200, true],
  ] as const)('%s %s %s → %s', (method, path, status, expected) => {
    expect(isDataMutationResponse(method, path, status)).toBe(expected)
  })
})

describe('reporting data version plugin', () => {
  let hook: ((event: unknown) => void) | undefined

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (fn: (app: unknown) => void) => fn)
    const plugin = (await import('../../../server/plugins/reporting-data-version')).default as unknown as (app: unknown) => void
    plugin({ hooks: { hook: (name: string, fn: (event: unknown) => void) => { if (name === 'beforeResponse') hook = fn } } })
  })

  it('bumps after a successful mutation and not after a read or failure', async () => {
    const { getReportingDataVersion: version } = await import('../../../server/utils/reporting-data-version')
    const start = version()
    hook!({ method: 'GET', path: '/api/dashboard/summary', node: { res: { statusCode: 200 } } })
    hook!({ method: 'POST', path: '/api/billing/payments', node: { res: { statusCode: 422 } } })
    expect(version()).toBe(start)
    hook!({ method: 'POST', path: '/api/billing/payments', node: { res: { statusCode: 200 } } })
    expect(version()).toBe(start + 1)
  })
})
```

**Step 2:** Run it. Expected: FAIL.

**Step 3: Implement**

`server/utils/reporting-data-version.ts`:

```ts
/**
 * Per-instance data version for reporting caches (P08-1). Bumped after every successful
 * API mutation, so the next read on this instance recomputes. Other instances rely on
 * their short TTLs. Callers must read the version BEFORE loading data.
 */
let version = 0

export function getReportingDataVersion(): number {
  return version
}

export function bumpReportingDataVersion(): number {
  version += 1
  return version
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function isDataMutationResponse(method: string, path: string, status: number): boolean {
  return path.startsWith('/api/') && !SAFE_METHODS.has(method.toUpperCase()) && status < 400
}
```

`server/plugins/reporting-data-version.ts`:

```ts
import { bumpReportingDataVersion, isDataMutationResponse } from '../utils/reporting-data-version'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', (event) => {
    if (isDataMutationResponse(event.method, event.path, event.node.res.statusCode)) {
      bumpReportingDataVersion()
    }
  })
})
```

In `cache.ts`, add `bumpReportingDataVersion()` as the last line of `invalidateOperationsReport`, imported from `../../utils/reporting-data-version`.

**Step 4:** Run the test. Expected: PASS. Run `npx vitest run tests/server/operations-report` (no regression). Run the typecheck.

**Step 5:** Commit `feat(reporting): per-instance data version bumped after API mutations (P08-1)`.

---

### Task 4: Dashboard data scope and scope-safe versioned cache (P06-1 + P08-1)

**Files:**
- Modify: `server/services/dashboard/index.ts`, `server/api/dashboard/summary.get.ts`, `app/types/dashboard.ts`
- Test:
  - `tests/server/dashboard/cache.test.ts` (rewrite onto `getReportingScope`);
  - create `tests/server/dashboard/cache-collision.test.ts`;
  - update `tests/server/dashboard/permissions.test.ts` and `envelope.test.ts`, wherever they call `getSummary(event, user)` or mock `getVisibleBuildingIds`, to pass `{ data_scope: 'real' }` and mock `getReportingScope`.

**Interfaces:**
- Consumes:
  - `getReportingScope` (Task 2), `getReportingDataVersion` (Task 3) and `dashboardSummaryQuerySchema` (Task 1);
  - `roleOf(user)` from `server/utils/roles.ts`;
  - `DashboardRepository.getSummary(event, buildingIds)`, unchanged.
- Produces:
  - `DashboardService.getSummary(event, user, query: DashboardSummaryQuery)`.
  - `GET /api/dashboard/summary?data_scope=real|qa|all`.
  - `BuildingBreakdownEntry.isQa: boolean`.
  - `DashboardSummaryMeta` gains `dataScope: DataScope` and `qaBuildingsAvailable: boolean`.
  - Exported `dashboardCacheKey(input)` and `dashboardScopeFingerprint(ids)` for tests.

**Step 1: Write the failing tests**

`tests/server/dashboard/cache.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSummary = vi.fn()
const getReportingScope = vi.fn()
const versionState = vi.hoisted(() => ({ value: 1 }))

vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: { getSummary } }))
vi.mock('../../../server/utils/scope', () => ({ getReportingScope }))
vi.mock('../../../server/utils/reporting-data-version', () => ({
  getReportingDataVersion: () => versionState.value,
}))

const admin = { id: 'admin', app_metadata: { role: 'admin' } } as never
const owner = { id: 'owner', app_metadata: { role: 'owner' } } as never
const manager = { id: 'manager', app_metadata: { role: 'manager' } } as never
const real = { data_scope: 'real' as const }

function scope(buildingIds: string[] | null, dataScope = 'real', qaBuildingIds: string[] = []) {
  return { buildingIds, dataScope, qaBuildingIds }
}

describe('DashboardService scope-safe cache', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    versionState.value = 1
    vi.stubGlobal('can', vi.fn(() => true))
    const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    clearDashboardSummaryCache()
    getSummary.mockImplementation(async (_event, ids) => ({
      summary: { scope: ids, buildingBreakdown: (ids ?? ['x']).map((id: string) => ({ id, slug: id, name: id, rooms: {} })) },
      generatedAt: '2026-12-04T00:00:00Z',
    }))
  })

  it('reuses a permuted identical scope and isolates a different one', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope
      .mockResolvedValueOnce(scope(['b', 'a']))
      .mockResolvedValueOnce(scope(['a', 'b']))
      .mockResolvedValueOnce(scope(['c']))
    await DashboardService.getSummary({} as never, owner, real)
    await DashboardService.getSummary({} as never, owner, real)
    const third = await DashboardService.getSummary({} as never, owner, real)
    expect(getSummary).toHaveBeenCalledTimes(2)
    expect((third.data as unknown as { scope: string[] }).scope).toEqual(['c'])
  })

  it('passes exactly the resolved ids to the repository', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValueOnce(scope(['a']))
    await DashboardService.getSummary({} as never, admin, real)
    expect(getSummary).toHaveBeenCalledWith(expect.anything(), ['a'])
  })

  it('isolates data scopes, roles and null vs empty scopes', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope
      .mockResolvedValueOnce(scope(null, 'real'))
      .mockResolvedValueOnce(scope(null, 'all'))
      .mockResolvedValueOnce(scope(['a']))
      .mockResolvedValueOnce(scope(['a']))
      .mockResolvedValueOnce(scope([], 'qa'))
    await DashboardService.getSummary({} as never, admin, real)
    await DashboardService.getSummary({} as never, admin, { data_scope: 'all' })
    await DashboardService.getSummary({} as never, owner, real)
    await DashboardService.getSummary({} as never, manager, real)
    await DashboardService.getSummary({} as never, admin, { data_scope: 'qa' })
    expect(getSummary).toHaveBeenCalledTimes(5)
  })

  it('recomputes after a data version bump', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValue(scope(['a']))
    await DashboardService.getSummary({} as never, owner, real)
    versionState.value = 2
    await DashboardService.getSummary({} as never, owner, real)
    expect(getSummary).toHaveBeenCalledTimes(2)
  })

  it('marks QA buildings and reports scope metadata without mutating the cache', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValue(scope(['a', 'q'], 'all', ['q']))
    const first = await DashboardService.getSummary({} as never, owner, { data_scope: 'all' })
    expect(first.data.buildingBreakdown.map(b => [b.id, b.isQa])).toEqual([['a', false], ['q', true]])
    expect(first.meta).toMatchObject({ dataScope: 'all', qaBuildingsAvailable: true })
    getReportingScope.mockResolvedValue(scope(['a', 'q'], 'all', []))
    const second = await DashboardService.getSummary({} as never, owner, { data_scope: 'all' })
    expect(second.data.buildingBreakdown.every(b => b.isQa === false)).toBe(true)
  })

  it('builds keys that differ by day, version, role, scope and ids', async () => {
    const { dashboardCacheKey } = await import('../../../server/services/dashboard')
    const now = new Date('2026-12-04T10:00:00Z')
    const base = { buildingIds: ['a'], dataScope: 'real' as const, role: 'owner', version: 1, now }
    const key = dashboardCacheKey(base)
    for (const variant of [
      { ...base, now: new Date('2026-12-05T00:00:00Z') },
      { ...base, version: 2 },
      { ...base, role: 'manager' },
      { ...base, dataScope: 'all' as const },
      { ...base, buildingIds: ['b'] },
      { ...base, buildingIds: null },
      { ...base, buildingIds: [] },
    ]) expect(dashboardCacheKey(variant)).not.toBe(key)
  })
})
```

`tests/server/dashboard/cache-collision.test.ts`. This test proves the fingerprint guard even when two scopes hash to the same key:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSummary = vi.fn()
const getReportingScope = vi.fn()

vi.mock('node:crypto', () => ({
  createHash: () => ({ update: () => ({ digest: () => 'collision' }) }),
}))
vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: { getSummary } }))
vi.mock('../../../server/utils/scope', () => ({ getReportingScope }))
vi.mock('../../../server/utils/reporting-data-version', () => ({ getReportingDataVersion: () => 1 }))

describe('DashboardService cache under a forced key collision', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', vi.fn(() => true))
    getSummary.mockImplementation(async (_event, ids) => ({
      summary: { scope: ids, buildingBreakdown: [] }, generatedAt: '2026-12-04T00:00:00Z',
    }))
  })

  it('never returns another scope’s totals', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    const owner = { id: 'o', app_metadata: { role: 'owner' } } as never
    getReportingScope
      .mockResolvedValueOnce({ buildingIds: ['tenant-a-building'], dataScope: 'real', qaBuildingIds: [] })
      .mockResolvedValueOnce({ buildingIds: ['tenant-b-building'], dataScope: 'real', qaBuildingIds: [] })
    await DashboardService.getSummary({} as never, owner, { data_scope: 'real' })
    const second = await DashboardService.getSummary({} as never, owner, { data_scope: 'real' })
    expect((second.data as unknown as { scope: string[] }).scope).toEqual(['tenant-b-building'])
    expect(getSummary).toHaveBeenCalledTimes(2)
  })
})
```

**Step 2:** Run `npx vitest run tests/server/dashboard`. Expected: FAIL.

**Step 3: Implement** `server/services/dashboard/index.ts`:

```ts
import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { DashboardSummary, DashboardSummaryMeta } from '~/types/dashboard'
import type { DataScope } from '~/utils/constants/data-scope'
import type { DashboardSummaryQuery } from '~/utils/validators/data-scope'
import { DashboardRepository } from '../../repositories/dashboard'
import { getReportingDataVersion } from '../../utils/reporting-data-version'
import { getReportingScope } from '../../utils/scope'
import { TtlCache } from '../../utils/ttl-cache'

type DashboardResult = Awaited<ReturnType<typeof DashboardRepository.getSummary>>
interface DashboardCacheEntry {
  /** Exact resolved scope the result was computed for; checked on every hit. */
  scopeFingerprint: string
  result: DashboardResult
}
const dashboardCache = new TtlCache<DashboardCacheEntry>(250)
const DASHBOARD_CACHE_TTL_MS = 20_000

export function dashboardScopeFingerprint(buildingIds: string[] | null): string {
  return buildingIds === null ? '*' : `[${[...buildingIds].sort().join(',')}]`
}

export function dashboardCacheKey(input: {
  buildingIds: string[] | null
  dataScope: DataScope
  role: string
  version: number
  now?: Date
}): string {
  // Same UTC day the repository uses for `today` / expiring windows.
  const day = (input.now ?? new Date()).toISOString().slice(0, 10)
  const scope = createHash('sha256').update(dashboardScopeFingerprint(input.buildingIds)).digest('hex')
  return ['dashboard', 'v2', day, input.dataScope, input.role, `v${input.version}`, scope].join(':')
}

export const DashboardService = {
  async getSummary(
    event: H3Event,
    user: AuthUser,
    query: DashboardSummaryQuery,
  ): Promise<{ data: DashboardSummary; meta: DashboardSummaryMeta }> {
    if (!can(user, 'dashboard.read')) throwForbidden('Không có quyền xem dashboard')
    // Read the version before loading so an overlapping write can only invalidate, never be masked.
    const version = getReportingDataVersion()
    const scope = await getReportingScope(event, user, query.data_scope)
    const fingerprint = dashboardScopeFingerprint(scope.buildingIds)
    const key = dashboardCacheKey({
      buildingIds: scope.buildingIds,
      dataScope: query.data_scope,
      role: roleOf(user) ?? 'none',
      version,
    })
    let entry = dashboardCache.get(key)
    if (!entry || entry.scopeFingerprint !== fingerprint) {
      entry = { scopeFingerprint: fingerprint, result: await DashboardRepository.getSummary(event, scope.buildingIds) }
      dashboardCache.set(key, entry, DASHBOARD_CACHE_TTL_MS)
    }
    const qaSet = new Set(scope.qaBuildingIds)
    const { summary, generatedAt } = entry.result
    return {
      data: {
        ...summary,
        buildingBreakdown: summary.buildingBreakdown.map(b => ({ ...b, isQa: qaSet.has(b.id) })),
      },
      meta: { generatedAt, dataScope: query.data_scope, qaBuildingsAvailable: scope.qaBuildingIds.length > 0 },
    }
  },
}
```

`clearDashboardSummaryCache` is unchanged. `roleOf` is auto-imported from `server/utils/roles.ts`; if the typecheck does not resolve it, import it explicitly.

`server/api/dashboard/summary.get.ts`:

```ts
import { DashboardService } from '../../services/dashboard'
import { dashboardSummaryQuerySchema } from '~/utils/validators/data-scope'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = parseQuery(event, dashboardSummaryQuerySchema, 'Tham số không hợp lệ')
  return DashboardService.getSummary(event, user, query)
})
```

`app/types/dashboard.ts`:
- `BuildingBreakdownEntry` gains `isQa: boolean`.
- `DashboardSummaryMeta` gains `dataScope: DataScope` and `qaBuildingsAvailable: boolean` (import type from `~/utils/constants/data-scope`).
- Update `tests/utils/dashboard-summary-shape.test.ts` fixtures if they type-check these shapes.

**Step 4:** Run `npx vitest run tests/server/dashboard tests/utils/dashboard-summary-shape.test.ts`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(dashboard): real/qa/all scope and scope-safe versioned cache (P06-1, P08-1)`.

---

### Task 5: Operations report and export — data-scope gate, versioned cache, QA marking (P06-1)

**Files:**
- Modify:
  - `server/services/operations-report/report.ts`: `getReport` signature and gate; `assertBuildingReadable` returns the building.
  - `server/services/operations-report/cache.ts`: version in the key; closed TTL 5 min.
  - `server/services/operations-report/export.ts`.
  - `server/api/operations-report/index.get.ts` and `export.get.ts`: use `operationsReportViewQuerySchema`.
  - `app/types/operations-report.ts`: `OperationsReport.isQaBuilding: boolean`.
- Test: `tests/server/operations-report/report-service.test.ts`, `tests/server/operations-report/export-service.test.ts` (extend), and `tests/server/operations-report/permissions.test.ts` (update the call shapes).

**Interfaces:**
- Consumes: `matchesDataScope` (Task 1) and `getReportingDataVersion` (Task 3).
- Produces:
  - `OperationsReportService.getReport(event, user, query: OperationsReportViewQuery)`.
  - Error `throwConflict(msg, { reason: 'REPORT_DATA_SCOPE_MISMATCH' })`, raised after the permission and building-scope checks and before any snapshot read.
  - `operationsReportCacheKey(buildingId, year, month, includeReserveFund, version)`.
  - Closed TTL `CLOSED_REPORT_TTL_MS = 300_000`.
  - Export: title suffix and filename prefix for QA buildings.

**Step 1: Write the failing tests**

Add to `report-service.test.ts` (reusing its mocks):

```ts
const reportingVersion = vi.hoisted(() => ({ value: 1 }))
vi.mock('../../../server/utils/reporting-data-version', () => ({
  getReportingDataVersion: () => reportingVersion.value,
  bumpReportingDataVersion: () => ++reportingVersion.value,
}))

const view = (overrides: Record<string, unknown> = {}) => ({
  building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'real' as const, ...overrides,
})

describe('OperationsReportService data scope', () => {
  // Reuses the outer beforeEach fixtures; fetchSnapshot returns the `billing` fixture.
  it('rejects a QA building under the default real scope before reading the snapshot', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'QA copy', isQa: true })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, admin, view()))
      .rejects.toMatchObject({ data: { error: { details: { reason: 'REPORT_DATA_SCOPE_MISMATCH' } } } })
    expect(fetchSnapshot).not.toHaveBeenCalled()
  })

  it('rejects a real building under the qa scope', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Real', isQa: false })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, admin, view({ data_scope: 'qa' })))
      .rejects.toMatchObject({ data: { error: { details: { reason: 'REPORT_DATA_SCOPE_MISMATCH' } } } })
  })

  it.each([
    [true, 'qa'], [true, 'all'], [false, 'real'], [false, 'all'],
  ] as const)('serves isQa=%s under %s and reports the flag', async (isQa, dataScope) => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    const report = await OperationsReportService.getReport({} as never, admin, view({ data_scope: dataScope }))
    expect(report.isQaBuilding).toBe(isQa)
  })

  it('still enforces building scope before the data-scope gate', async () => {
    assertBuildingScope.mockRejectedValueOnce(Object.assign(new Error('Không tìm thấy'), { statusCode: 404 }))
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'QA', isQa: true })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, manager, view())).rejects.toMatchObject({ statusCode: 404 })
  })

  it('recomputes a cached closed report after a data version bump', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa: false })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await OperationsReportService.getReport({} as never, admin, view())
    await OperationsReportService.getReport({} as never, admin, view())
    expect(fetchSnapshot).toHaveBeenCalledTimes(1)
    reportingVersion.value += 1
    await OperationsReportService.getReport({} as never, admin, view())
    expect(fetchSnapshot).toHaveBeenCalledTimes(2)
  })

  it('expires a closed report after five minutes', async () => {
    vi.useFakeTimers()
    try {
      findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa: false })
      const { OperationsReportService } = await import('../../../server/services/operations-report/report')
      await OperationsReportService.getReport({} as never, admin, view())
      vi.advanceTimersByTime(300_001)
      await OperationsReportService.getReport({} as never, admin, view())
      expect(fetchSnapshot).toHaveBeenCalledTimes(2)
    }
    finally {
      vi.useRealTimers()
    }
  })
})
```

The snapshot fixture in this file must return `closure.status = 'closed'` for the two cache tests. Copy the closure object already used by `findOrOpenClosure` into the `fetchSnapshot` mock. Use the exact error shape that `throwConflict` produces in `server/utils/errors.ts`: assert on `statusCode: 409` plus the `reason` path the existing conflict tests use (grep `reason:` in `tests/server/contracts/deposit-reconciliation*.test.ts`).

Add to `export-service.test.ts`:

```ts
it('passes the data scope through and keeps real-building naming', async () => {
  canMock.mockReturnValue(true)
  findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Tòa A', isQa: false })
  getReport.mockResolvedValue({ ...report, isQaBuilding: false })
  const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
  const query = { building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'real' as const }
  const { fileName, buffer } = await OperationsReportExportService.buildWorkbook({} as never, admin, query)
  expect(getReport).toHaveBeenCalledWith(expect.anything(), admin, query)
  expect(fileName).toBe('bao-cao-van-hanh-toa-a-2026-06.xlsx')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  expect(String(wb.worksheets[0]!.getCell('A1').value)).toBe('BÁO CÁO VẬN HÀNH 06/2026')
})

it('marks a QA building export in the title and filename', async () => {
  canMock.mockReturnValue(true)
  findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Tòa A QA', isQa: true })
  getReport.mockResolvedValue({ ...report, isQaBuilding: true })
  const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
  const { fileName, buffer } = await OperationsReportExportService.buildWorkbook({} as never, admin, {
    building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'qa',
  })
  expect(fileName).toBe('bao-cao-van-hanh-qa-toa-a-qa-2026-06.xlsx')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  expect(String(wb.worksheets[0]!.getCell('A1').value)).toBe('BÁO CÁO VẬN HÀNH 06/2026 — DỮ LIỆU QA')
})
```

Adapt the stubbing of `can` to how the file already stubs it (`canMock`). Add `isQaBuilding: false` and `finance: null` to the shared `report` fixture; `finance` is added in Task 7, so add it there.

**Step 2:** Run `npx vitest run tests/server/operations-report`. Expected: FAIL.

**Step 3: Implement**

`cache.ts`:

```ts
const OPEN_REPORT_TTL_MS = 15_000
/** Invoice payments can still change a closed report's collection figures (R12). */
export const CLOSED_REPORT_TTL_MS = 300_000

export function operationsReportCacheKey(
  buildingId: string,
  periodYear: number,
  periodMonth: number,
  includeReserveFund: boolean,
  version: number,
): string {
  return `${buildingId}:${periodYear}:${periodMonth}:reserve-${includeReserveFund ? 'yes' : 'no'}:data-v${version}`
}
```

Replace `86_400_000` with `CLOSED_REPORT_TTL_MS` and `15_000` with `OPEN_REPORT_TTL_MS`. Invalidation still matches by the `${buildingId}:` prefix.

`report.ts`:

```ts
import { matchesDataScope } from '~/utils/data-scope'
import type { OperationsReportViewQuery } from '~/utils/validators/operations-report'
import { getReportingDataVersion } from '../../utils/reporting-data-version'

async function assertBuildingReadable(event, user, buildingId, mode) {
  const building = await BuildingRepository.findById(event, buildingId)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  await assertBuildingScope(event, user, buildingId, mode)
  return building
}

function assertDataScope(isQa: boolean, dataScope: OperationsReportViewQuery['data_scope']) {
  if (matchesDataScope(isQa, dataScope)) return
  throwConflict(
    isQa
      ? 'Tòa nhà này là tòa QA. Chọn phạm vi “Dữ liệu QA” hoặc “Tất cả” để xem báo cáo.'
      : 'Tòa nhà này chứa dữ liệu thật. Chọn phạm vi “Dữ liệu thật” hoặc “Tất cả” để xem báo cáo.',
    { reason: 'REPORT_DATA_SCOPE_MISMATCH' },
  )
}

// getReport(event, user, query: OperationsReportViewQuery):
//   permission check (unchanged)
//   const building = await assertBuildingReadable(event, user, query.building_id, 'read')
//   assertDataScope(building.isQa === true, query.data_scope)
//   const version = getReportingDataVersion()          // before any read
//   const cacheKey = operationsReportCacheKey(..., includeReserveFund, version)
//   ...unchanged computation...
//   report.isQaBuilding = building.isQa === true
```

The close, closeSystem, reopen and refresh paths keep `OperationsReportCloseInput` and are not gated by the data scope.

`export.ts`:
- `buildWorkbook(event, user, query: OperationsReportViewQuery)` passes `query` to `getReport` unchanged.
- Build `qaSuffix = report.isQaBuilding ? ' — DỮ LIỆU QA' : ''` and use the title `` `BÁO CÁO VẬN HÀNH ${periodTitle(query)}${qaSuffix}` ``.
- Filename: `` `bao-cao-van-hanh-${report.isQaBuilding ? 'qa-' : ''}${slugifyName(building.name) || 'building'}-${periodSlug(query)}.xlsx` ``.

In both handlers, swap the schema to `operationsReportViewQuerySchema`.

**Step 4:** Run `npx vitest run tests/server/operations-report`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(operations-report): data-scope gate, versioned cache and QA export marking (P06-1, P08-1)`.

---

### Task 6: Database — read-only finance snapshot RPC (P06-2)

**Files:**
- Create: `supabase/migrations/20261211090000_operations_report_finance_snapshot.sql`
- Create: `supabase/tests/p06-2-finance-metrics.sql`
- Create: `tests/server/operations-report/finance-snapshot-migration.test.ts`

**Interfaces:**
- Consumes: `public.contract_checkout_source_balance(uuid)` (D-11, live since `20261210090000`) and the existing tables.
- Produces `public.operations_report_finance_snapshot(p_building_id uuid, p_period_year integer, p_period_month integer) returns jsonb`.
  - Keys: `period_deposit_offset`, `period_credit_offset`, `cash_invoice_payments`, `cash_deposit_offsets`, `deposit_receipts`, `other_contract_receipts`, `other_income_received`, `refunds_total`, `deposit_refunds`, `deposit_held_now`, `as_of`.
  - Execute rights: revoked from `public, anon, authenticated`; granted to `service_role`.
  - The function is read-only and changes no data or existing functions.

**Step 1: Write the failing structure test** (modeled on `tests/server/contracts/deposit-reconcile-migration.test.ts`):

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const file = '20261211090000_operations_report_finance_snapshot.sql'
const raw = readFileSync(resolve(__dirname, `../../../supabase/migrations/${file}`), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-2-finance-metrics.sql'), 'utf8').toLowerCase()

describe('operations report finance snapshot migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('begin;')).toBe(true)
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds one hardened, read-only, service-role-only function', () => {
    expect(raw).toContain(
      'create or replace function public.operations_report_finance_snapshot(p_building_id uuid, p_period_year integer, p_period_month integer)',
    )
    expect(raw).toContain('language sql')
    expect(raw).toContain('stable')
    expect(raw).toContain('security invoker')
    expect(raw).toContain("set search_path = ''")
    expect(raw).toContain('revoke all on function public.operations_report_finance_snapshot(uuid, integer, integer) from public, anon, authenticated;')
    expect(raw).toContain('grant execute on function public.operations_report_finance_snapshot(uuid, integer, integer) to service_role;')
    expect(raw.match(/create or replace function/g)).toHaveLength(1)
  })

  it('reuses the D-11 balance and returns every documented key', () => {
    expect(raw).toContain('public.contract_checkout_source_balance(s.id)')
    expect(raw).toContain("s.source_type = 'deposit' and s.payment_id is null")
    for (const key of [
      'period_deposit_offset', 'period_credit_offset', 'cash_invoice_payments', 'cash_deposit_offsets',
      'deposit_receipts', 'other_contract_receipts', 'other_income_received', 'refunds_total',
      'deposit_refunds', 'deposit_held_now', 'as_of',
    ]) expect(raw).toContain(`'${key}'`)
    expect(raw).toContain('p.deleted_at is null')
    expect(raw).toContain("i.status <> 'void'")
    expect(raw).toContain('o.voided_at is null')
  })

  it('changes no data', () => {
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop ', 'alter table']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture', () => {
    expect(fixture.trimStart().startsWith('--')).toBe(true)
    expect(fixture).toContain('begin;')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toMatch(/\bcommit\s*;/)
    for (let i = 1; i <= 8; i++) expect(fixture).toContain(`check ${i} ok`)
  })
})
```

**Step 2:** Run `npx vitest run tests/server/operations-report/finance-snapshot-migration.test.ts`. Expected: FAIL.

**Step 3: Write the migration**

```sql
-- P06-2 (D-07): read-only finance sums for one building/month. Additive; no data change.
-- Held deposit reuses public.contract_checkout_source_balance (D-11) instead of re-deriving it.
begin;
set local lock_timeout = '5s';

create or replace function public.operations_report_finance_snapshot(p_building_id uuid, p_period_year integer, p_period_month integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select make_date(p_period_year, p_period_month, 1) as month_start,
           (make_date(p_period_year, p_period_month, 1) + interval '1 month')::date as month_end
  ), building_payments as (
    select p.amount, p.paid_at, p.funding_source, bp.period_year, bp.period_month
      from public.invoice_payments p
      join public.invoices i on i.id = p.invoice_id
      join public.billing_periods bp on bp.id = i.billing_period_id
     where bp.building_id = p_building_id
       and p.deleted_at is null
       and i.status <> 'void'
  ), building_refunds as (
    select r.amount, r.paid_at, s.source_type
      from public.contract_checkout_refunds r
      join public.contract_checkout_sources s on s.id = r.source_id
      join public.contract_checkout_statements st on st.id = r.statement_id
      join public.contract_checkouts h on h.id = st.checkout_id
     where h.building_id = p_building_id
  ), contract_receipts as (
    select cp.amount, cp.paid_at, cp.payment_type
      from public.contract_payments cp
      join public.contracts c on c.id = cp.contract_id
     where c.building_id = p_building_id
  )
  select jsonb_build_object(
    'period_deposit_offset', coalesce((select sum(amount) from building_payments
      where funding_source = 'deposit' and period_year = p_period_year and period_month = p_period_month), 0),
    'period_credit_offset', coalesce((select sum(amount) from building_payments
      where funding_source = 'credit' and period_year = p_period_year and period_month = p_period_month), 0),
    'cash_invoice_payments', coalesce((select sum(bpay.amount) from building_payments bpay, bounds b
      where bpay.funding_source = 'cash' and bpay.paid_at >= b.month_start and bpay.paid_at < b.month_end), 0),
    'cash_deposit_offsets', coalesce((select sum(bpay.amount) from building_payments bpay, bounds b
      where bpay.funding_source = 'deposit' and bpay.paid_at >= b.month_start and bpay.paid_at < b.month_end), 0),
    'deposit_receipts', coalesce((select sum(cr.amount) from contract_receipts cr, bounds b
      where cr.payment_type = 'deposit' and cr.paid_at >= b.month_start and cr.paid_at < b.month_end), 0),
    'other_contract_receipts', coalesce((select sum(cr.amount) from contract_receipts cr, bounds b
      where cr.payment_type in ('prepaid_rent', 'rent', 'other') and cr.paid_at >= b.month_start and cr.paid_at < b.month_end), 0),
    'other_income_received', coalesce((select sum(o.amount) from public.building_other_incomes o, bounds b
      where o.building_id = p_building_id and o.voided_at is null
        and o.received_date >= b.month_start and o.received_date < b.month_end), 0),
    'refunds_total', coalesce((select sum(br.amount) from building_refunds br, bounds b
      where br.paid_at >= b.month_start and br.paid_at < b.month_end), 0),
    'deposit_refunds', coalesce((select sum(br.amount) from building_refunds br, bounds b
      where br.source_type = 'deposit' and br.paid_at >= b.month_start and br.paid_at < b.month_end), 0),
    'deposit_held_now', coalesce((select sum(greatest(public.contract_checkout_source_balance(s.id), 0))
      from public.contract_checkout_sources s
      join public.contracts c on c.id = s.contract_id
     where c.building_id = p_building_id and s.source_type = 'deposit' and s.payment_id is null), 0),
    'as_of', now()
  );
$$;

revoke all on function public.operations_report_finance_snapshot(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.operations_report_finance_snapshot(uuid, integer, integer) to service_role;

commit;
```

**Step 4: Write the rollback-only fixture** `supabase/tests/p06-2-finance-metrics.sql`.

Frame:
- header comment;
- `begin;` / `set local statement_timeout = '30s';` / `set local lock_timeout = '5s';`;
- one `do $$ … $$;` block;
- `rollback;`.

The header states:
- Run it in ONE transaction after the migration body (without its `begin`/`commit`).
- Every row is fictional and created inside the transaction.
- **Negative control:** run it once WITHOUT the migration body first. It must fail with `function public.operations_report_finance_snapshot(uuid, integer, integer) does not exist`, which proves the checks exercise the new function and not a leftover.

Set up building/room/tenant/contract and the checkout statement by copying `supabase/tests/p05-4-deposit-held-received.sql` lines 44-108 (building b, room, tenant, contract c with deposit 5,000,000, deposit source `src` through the contract trigger, minimal `contract_checkouts` + `contract_checkout_statements`). Copy billing-period and invoice inserts from `supabase/tests/p05-3-same-month-turnover.sql` lines 63-70. Add a second fictional building `b2` with the same activity (scope control).

Order matters, because a deposit receipt is rejected once a statement exists. Data:

1. `contract_payments` deposit 5,000,000 `paid_at '2099-01-03'` on c. Insert it **before** the statement.
2. Billing period (b, 2099, 1): invoice `inv1`, total 3,000,000, balance 3,000,000. Billing period (b, 2099, 2): invoice `inv2`, total 800,000, balance 800,000.
3. Cash payment 1,000,000 on `inv1`, `paid_at '2099-01-10'`. Cash payment 800,000 on `inv2`, `paid_at '2099-01-28'` (paid early, in January). Cash payment 400,000 on `inv1`, `paid_at '2099-01-11'`, then soft-delete it (`deleted_at = now()`).
4. Insert the statement. Then add a deposit offset `invoice_payments(funding_source 'deposit', checkout_source_id src, checkout_statement_id statement)` of 1,500,000 on `inv1`, `paid_at '2099-01-31'`. Keep `invoices.paid_amount` / `balance_amount` consistent with an `update` mirroring `contract_checkout_confirm` (the live body), so `inv1` ends at paid 2,500,000 and balance 500,000. If a guard rejects the direct insert, follow the guard's required shape exactly as the p05-4 fixture does for refunds.
5. Refund 2,000,000 from `src`, `paid_at '2099-01-31'`, then `set constraints all immediate`.
6. Other incomes on b, all `received_date` in January 2099: profit 300,000; reserve 200,000; and one of 999,000 that is then voided.
7. The same deposit receipt and invoice cash on `b2`.

Checks. Each one raises `CHECK n FAILED: …` on mismatch and `raise notice 'CHECK n ok'` on success. Let `j := public.operations_report_finance_snapshot(b, 2099, 1)`.

| # | Assertion |
|---|---|
| 1 | `cash_invoice_payments = 1,800,000`: the January cash, including the February invoice paid in January; the soft-deleted 400,000 is excluded |
| 2 | `period_deposit_offset = 1,500,000`, `period_credit_offset = 0` |
| 3 | `cash_deposit_offsets = 1,500,000`, and it is **not** included in `cash_invoice_payments` (exactly once) |
| 4 | `deposit_receipts = 5,000,000`, `other_contract_receipts = 0` |
| 5 | `other_income_received = 500,000`: profit + reserve; the voided row is excluded |
| 6 | `refunds_total = 2,000,000`, `deposit_refunds = 2,000,000` |
| 7 | `deposit_held_now = 1,500,000` (= least(5,000,000, 5,000,000) − 1,500,000 − 2,000,000) and equals `public.contract_checkout_source_balance(src)` |
| 8 | Scope and period isolation: `(b, 2099, 2)` has `cash_invoice_payments = 0`. Collection invariant for `inv1`'s period: `sum(cash on period-1 invoices) + period_deposit_offset + period_credit_offset + sum(balance_amount of period-1 invoices) = sum(total_amount of period-1 invoices)`, i.e. 1,000,000 + 1,500,000 + 0 + 500,000 = 3,000,000. b2's activity never appears in b's numbers (b's `deposit_receipts` is still 5,000,000) |

End the file with `rollback;`.

**Step 5:** The structure test passes. Commit `feat(operations-report): read-only finance snapshot RPC and rollback fixture (P06-2)`.

---

### Task 7: Finance metrics — repository, builder, report DTO and export section (P06-2)

**Files:**
- Modify: `server/repositories/operations-report/report.ts` (`fetchFinanceSnapshot`), `server/services/operations-report/report.ts`, `server/services/operations-report/export.ts`, `app/types/operations-report.ts`
- Create: `server/services/operations-report/finance-metrics.ts`
- Test:
  - create `tests/server/operations-report/finance-metrics.test.ts`;
  - extend `report-service.test.ts`, `export-service.test.ts` and `snapshot-performance.test.ts`, which must keep asserting that `fetchSnapshot` is one RPC; add a separate test for `fetchFinanceSnapshot`.

**Interfaces:**
- Consumes: the Task 6 RPC and the Task 5 `getReport`.
- Produces:

```ts
// app/types/operations-report.ts
export interface OperationsFinanceMetrics {
  revenue: { issued: number, otherIncomeProfit: number, total: number }
  collection: { cash: number, depositOffset: number, creditOffset: number, outstanding: number, reconciles: boolean }
  cashFlow: {
    invoiceCash: number, depositReceipts: number, otherContractReceipts: number, otherIncome: number,
    cashIn: number, refunds: number, net: number
  }
  deposit: { received: number, appliedToCharges: number, refunded: number, heldNow: number, heldAsOf: string }
}
// OperationsReport gains: isQaBuilding: boolean (Task 5); finance: OperationsFinanceMetrics | null
```

```ts
// server/repositories/operations-report/report.ts
export interface OperationsReportFinanceSnapshot {
  periodDepositOffset: number
  periodCreditOffset: number
  cashInvoicePayments: number
  cashDepositOffsets: number
  depositReceipts: number
  otherContractReceipts: number
  otherIncomeReceived: number
  refundsTotal: number
  depositRefunds: number
  depositHeldNow: number
  asOf: string
}
// OperationsReportRepository.fetchFinanceSnapshot(event, buildingId, year, month): Promise<OperationsReportFinanceSnapshot | null>
```

- `buildFinanceMetrics(base: { issuedRevenue, otherIncomeProfitTotal, collectedCash, debt }, raw): OperationsFinanceMetrics`.

**Step 1: Write the failing tests**

`tests/server/operations-report/finance-metrics.test.ts`. It uses the same month as the Task 6 fixture, so the TypeScript and SQL halves are pinned to the same numbers:

```ts
import { describe, expect, it } from 'vitest'
import { buildFinanceMetrics } from '../../../server/services/operations-report/finance-metrics'

const raw = {
  periodDepositOffset: 1_500_000, periodCreditOffset: 0,
  cashInvoicePayments: 1_800_000, cashDepositOffsets: 1_500_000,
  depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncomeReceived: 500_000,
  refundsTotal: 2_000_000, depositRefunds: 2_000_000, depositHeldNow: 1_500_000,
  asOf: '2099-02-01T00:00:00.000Z',
}
const base = { issuedRevenue: 3_000_000, otherIncomeProfitTotal: 300_000, collectedCash: 1_000_000, debt: 500_000 }

describe('buildFinanceMetrics (D-07)', () => {
  it('separates revenue, collection, cash flow and deposit', () => {
    expect(buildFinanceMetrics(base, raw)).toEqual({
      revenue: { issued: 3_000_000, otherIncomeProfit: 300_000, total: 3_300_000 },
      collection: { cash: 1_000_000, depositOffset: 1_500_000, creditOffset: 0, outstanding: 500_000, reconciles: true },
      cashFlow: {
        invoiceCash: 1_800_000, depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncome: 500_000,
        cashIn: 7_300_000, refunds: 2_000_000, net: 5_300_000,
      },
      deposit: { received: 5_000_000, appliedToCharges: 1_500_000, refunded: 2_000_000, heldNow: 1_500_000, heldAsOf: raw.asOf },
    })
  })

  it('never counts a deposit offset as cash in', () => {
    const withOffset = buildFinanceMetrics(base, raw)
    const withoutOffset = buildFinanceMetrics(base, { ...raw, cashDepositOffsets: 0 })
    expect(withOffset.cashFlow).toEqual(withoutOffset.cashFlow)
    expect(withOffset.deposit.appliedToCharges).toBe(1_500_000)
  })

  it('flags invoice totals that do not reconcile', () => {
    expect(buildFinanceMetrics({ ...base, debt: 400_000 }, raw).collection.reconciles).toBe(false)
  })

  it('handles an empty month', () => {
    const zero = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'number' ? 0 : v])) as typeof raw
    const m = buildFinanceMetrics({ issuedRevenue: 0, otherIncomeProfitTotal: 0, collectedCash: 0, debt: 0 }, zero)
    expect(m.cashFlow.net).toBe(0)
    expect(m.collection.reconciles).toBe(true)
  })
})
```

Repository test, added to `snapshot-performance.test.ts` or a new `finance-snapshot-repository.test.ts`:

```ts
it('maps the finance RPC and degrades to null when it is not deployed', async () => {
  const { OperationsReportRepository } = await import('../../../server/repositories/operations-report/report')
  const event = { method: 'GET', context: {} } as never
  rpc.mockResolvedValueOnce({ data: { deposit_held_now: '1500000', cash_invoice_payments: 1800000, as_of: '2099-02-01T00:00:00Z' }, error: null })
  const mapped = await OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)
  expect(rpc).toHaveBeenCalledWith('operations_report_finance_snapshot', { p_building_id: 'b', p_period_year: 2099, p_period_month: 1 })
  expect(mapped).toMatchObject({ depositHeldNow: 1_500_000, cashInvoicePayments: 1_800_000, refundsTotal: 0 })

  rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.operations_report_finance_snapshot' } })
  await expect(OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)).resolves.toBeNull()

  rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'permission denied' } })
  await expect(OperationsReportRepository.fetchFinanceSnapshot(event, 'b', 2099, 1)).rejects.toBeTruthy()
})
```

Service test, added to `report-service.test.ts`. Mock `fetchFinanceSnapshot` next to `fetchSnapshot`, returning `raw` from above, or `null`:

```ts
it('adds the finance block and keeps legacy metrics unchanged', async () => {
  fetchFinanceSnapshot.mockResolvedValue({ ...raw, periodDepositOffset: 0, cashDepositOffsets: 0, refundsTotal: 0, depositRefunds: 0 })
  const report = await OperationsReportService.getReport({} as never, admin, view())
  expect(report.finance?.collection.cash).toBe(report.metrics.collectedCash)
  expect(report.finance?.revenue.total).toBe(report.metrics.totalOperatingRevenue)
  expect(report.finance!.collection.depositOffset + report.finance!.collection.creditOffset)
    .toBe(report.metrics.settlementAllocationTotal)
})

it('returns finance null when the RPC is not deployed', async () => {
  fetchFinanceSnapshot.mockResolvedValue(null)
  const report = await OperationsReportService.getReport({} as never, admin, view())
  expect(report.finance).toBeNull()
  expect(report.metrics.issuedRevenue).toBeGreaterThan(0)
})
```

`settlementAllocationTotal` comes from the old snapshot (`billing.settlementAllocationTotal`). In the test, mock both to the same value; in production they are equal by construction (both sum non-cash active payments on period invoices).

Export test: the workbook contains a section titled `Thu tiền, dòng tiền và tiền cọc` with the rows `Dòng tiền ròng` and `Cọc đang giữ`. When `finance` is null, the section shows one row: `Chưa có số liệu dòng tiền (cơ sở dữ liệu chưa cập nhật)`.

**Step 2:** Run `npx vitest run tests/server/operations-report`. Expected: FAIL.

**Step 3: Implement**

`server/services/operations-report/finance-metrics.ts`:

```ts
import type { OperationsFinanceMetrics } from '~/types/operations-report'
import type { OperationsReportFinanceSnapshot } from '../../repositories/operations-report/report'

export interface FinanceBase {
  issuedRevenue: number
  otherIncomeProfitTotal: number
  collectedCash: number
  debt: number
}

/** D-07 formulas; see docs/changes/zeno-house-v2-optimization/wave-3-plan.md "Metric formulas". */
export function buildFinanceMetrics(base: FinanceBase, raw: OperationsReportFinanceSnapshot): OperationsFinanceMetrics {
  const cashIn = raw.cashInvoicePayments + raw.depositReceipts + raw.otherContractReceipts + raw.otherIncomeReceived
  const settled = base.collectedCash + raw.periodDepositOffset + raw.periodCreditOffset + base.debt
  return {
    revenue: {
      issued: base.issuedRevenue,
      otherIncomeProfit: base.otherIncomeProfitTotal,
      total: base.issuedRevenue + base.otherIncomeProfitTotal,
    },
    collection: {
      cash: base.collectedCash,
      depositOffset: raw.periodDepositOffset,
      creditOffset: raw.periodCreditOffset,
      outstanding: base.debt,
      reconciles: settled === base.issuedRevenue,
    },
    cashFlow: {
      invoiceCash: raw.cashInvoicePayments,
      depositReceipts: raw.depositReceipts,
      otherContractReceipts: raw.otherContractReceipts,
      otherIncome: raw.otherIncomeReceived,
      cashIn,
      refunds: raw.refundsTotal,
      net: cashIn - raw.refundsTotal,
    },
    deposit: {
      received: raw.depositReceipts,
      appliedToCharges: raw.cashDepositOffsets,
      refunded: raw.depositRefunds,
      heldNow: raw.depositHeldNow,
      heldAsOf: raw.asOf,
    },
  }
}
```

Repository `fetchFinanceSnapshot`:

```ts
const FINANCE_RPC = 'operations_report_finance_snapshot'

  async fetchFinanceSnapshot(event, buildingId, periodYear, periodMonth): Promise<OperationsReportFinanceSnapshot | null> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc(FINANCE_RPC as never, {
      p_building_id: buildingId, p_period_year: periodYear, p_period_month: periodMonth,
    } as never)
    if (error) {
      const message = String(error.message ?? '')
      if ((error.code === 'PGRST202' || error.code === '42883') && message.includes(FINANCE_RPC)) {
        console.warn('[operations-report] finance snapshot RPC is not deployed yet')
        return null
      }
      throwDbError(error, 'operationsReport.report.fetchFinanceSnapshot')
    }
    const row = (data ?? {}) as Record<string, number | string | null | undefined>
    const n = (key: string) => Number(row[key] ?? 0)
    return {
      periodDepositOffset: n('period_deposit_offset'),
      periodCreditOffset: n('period_credit_offset'),
      cashInvoicePayments: n('cash_invoice_payments'),
      cashDepositOffsets: n('cash_deposit_offsets'),
      depositReceipts: n('deposit_receipts'),
      otherContractReceipts: n('other_contract_receipts'),
      otherIncomeReceived: n('other_income_received'),
      refundsTotal: n('refunds_total'),
      depositRefunds: n('deposit_refunds'),
      depositHeldNow: n('deposit_held_now'),
      asOf: String(row.as_of ?? new Date().toISOString()),
    }
  },
```

Service: after the cache check, load both snapshots in parallel. The finance call never blocks the main report:

```ts
const [snapshot, financeRaw] = await Promise.all([
  OperationsReportRepository.fetchSnapshot(event, query.building_id, query.period_year, query.period_month),
  OperationsReportRepository.fetchFinanceSnapshot(event, query.building_id, query.period_year, query.period_month),
])
// ... existing computation ...
finance: financeRaw
  ? buildFinanceMetrics({ issuedRevenue, otherIncomeProfitTotal, collectedCash, debt }, financeRaw)
  : null,
```

Export: after the "Tổng quan" section, add the section `Thu tiền, dòng tiền và tiền cọc` using `addMoneyRow(sheet, label, amount, note)`, with the notes shown below. Treat this as copy that the UI also uses (Task 9), so it stays consistent.

| Label | Value | Note |
|---|---|---|
| Thu tiền hóa đơn của kỳ | `collection.cash` | Tiền khách trả cho hóa đơn kỳ này |
| Cấn trừ từ tiền cọc | `collection.depositOffset` | Không phải khoản thu mới |
| Cấn trừ tiền có sẵn khác | `collection.creditOffset` | Không phải khoản thu mới |
| Còn nợ | `collection.outstanding` | |
| Thu hóa đơn trong tháng | `cashFlow.invoiceCash` | Theo ngày thu, mọi kỳ hóa đơn |
| Thu tiền cọc trong tháng | `cashFlow.depositReceipts` | |
| Thu khác theo hợp đồng | `cashFlow.otherContractReceipts` | Trả trước, khoản khác |
| Thu khác của tòa nhà | `cashFlow.otherIncome` | Gồm khoản vào quỹ dự phòng |
| Đã hoàn tiền | `cashFlow.refunds` | |
| Dòng tiền ròng | `cashFlow.net` | Tổng thu trừ hoàn tiền; chưa trừ chi phí |
| Cọc nhận trong tháng | `deposit.received` | |
| Cọc cấn trừ vào hóa đơn | `deposit.appliedToCharges` | |
| Cọc đã hoàn | `deposit.refunded` | |
| Cọc đang giữ | `deposit.heldNow` | `Tại thời điểm xuất ${viExportDate()}`; reuse the existing helper or a time formatter from `server/utils/excel` |

**Step 4:** Run `npx vitest run tests/server/operations-report`. Expected: PASS. Run the typecheck. Fix any fixture objects typed as `OperationsReport` in `tests/**` by adding `isQaBuilding: false, finance: null`.

**Step 5:** Commit `feat(operations-report): D-07 finance metrics block in report and export (P06-2)`.

---

### Task 8: UI — dashboard data-scope selector

**Files:**
- Modify: `app/composables/useDashboardSummary.ts`, `app/pages/dashboard/index.vue`
- Test: create `tests/composables/dashboard-summary-scope.test.ts`

**Interfaces:**
- Consumes: `GET /api/dashboard/summary?data_scope=` (Task 4) and `parseDataScope` / `DATA_SCOPE_LABELS` (Task 1).
- Produces:
  - `useDashboardSummary(dataScope?: MaybeRefOrGetter<DataScope>)`. It sends `query: { data_scope }`, and the fetch key includes the scope.
  - The page keeps the scope in the route query `data_scope`; `real` removes the parameter.

**Behavior:**
- **Selector:** in the header actions, before the relative time, add `UiSelect` with `density="compact"`, `aria-label="Phạm vi dữ liệu"`, and options from `DATA_SCOPE_LABELS` in the order Dữ liệu thật / Dữ liệu QA / Tất cả. It renders only when `meta.qaBuildingsAvailable || dataScope !== 'real'` (ruling R1), so the four-building production dashboard looks exactly as today.
- **Badge:** when the scope is not `real`, a `UiBadge variant="warning"` next to the description reads `Chỉ dữ liệu QA` (for `qa`) or `Gồm dữ liệu QA` (for `all`), so the totals cannot be mistaken for business figures.
- **Building filter:** it already uses `buildingOptionLabel(b)`; now that `isQa` is present, QA buildings read `… · QA` with no extra work.
- **States:**
  - Loading keeps the existing skeleton or loading behavior.
  - When `qa` is selected and there is no data, the existing empty states render (zero counts).
  - Errors keep the existing alert.
  - Mobile: the selector sits in the actions row and must not wrap the title. Hide the relative-time label below `sm` if needed.

**Step 1: Write the failing test**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDashboardSummary } from '~/composables/useDashboardSummary'

const useFetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  useFetchMock.mockReturnValue({ data: ref(null), status: ref('idle'), error: ref(null), refresh: vi.fn() })
  vi.stubGlobal('useFetch', useFetchMock)
})

describe('useDashboardSummary data scope', () => {
  it('defaults to real and follows the selected scope', () => {
    const scope = ref<'real' | 'qa' | 'all'>('real')
    useDashboardSummary(scope)
    const [, options] = useFetchMock.mock.calls[0]!
    expect(toValue(options.query)).toEqual({ data_scope: 'real' })
    scope.value = 'qa'
    expect(toValue(options.query)).toEqual({ data_scope: 'qa' })
    expect(toValue(options.key)).toBe('dashboard-summary:qa')
  })

  it('keeps the legacy call working without a scope', () => {
    useDashboardSummary()
    const [, options] = useFetchMock.mock.calls[0]!
    expect(toValue(options.query)).toEqual({ data_scope: 'real' })
  })
})
```

If `toValue` and `ref` are not globals in `tests/setup.ts`, import them from `vue`.

**Step 2:** Run it. Expected: FAIL.

**Step 3: Implement** the composable:

```ts
import type { MaybeRefOrGetter } from 'vue'
import type { DataScope } from '~/utils/constants/data-scope'

export function useDashboardSummary(dataScope: MaybeRefOrGetter<DataScope> = 'real') {
  const scope = computed(() => toValue(dataScope))
  const { data, status, error, refresh } = useFetch<DashboardSummaryResponse>('/api/dashboard/summary', {
    key: computed(() => `dashboard-summary:${scope.value}`),
    query: computed(() => ({ data_scope: scope.value })),
  })
  // ...unchanged
}
```

Nuxt 4 supports reactive `key`. If the installed Nuxt version rejects it at typecheck, keep the static key `'dashboard-summary'` and rely on the reactive `query` (remove the key assertion from the test).

Page:

```ts
const route = useRoute()
const router = useRouter()
const dataScope = computed<DataScope>({
  get: () => parseDataScope(route.query.data_scope),
  set: value => router.replace({ query: { ...route.query, data_scope: value === 'real' ? undefined : value } }),
})
const { summary, meta, isLoading, error, errorCode, refresh } = useDashboardSummary(dataScope)
const showScopeSelect = computed(() => meta.value?.qaBuildingsAvailable === true || dataScope.value !== 'real')
const scopeOptions = DATA_SCOPES.map(value => ({ value, label: DATA_SCOPE_LABELS[value] }))
```

Template, inside `#actions` before the relative label:

```vue
<UiSelect
  v-if="showScopeSelect"
  v-model="dataScope"
  :options="scopeOptions"
  density="compact"
  aria-label="Phạm vi dữ liệu"
/>
```

Add the badge in the default slot under the description (match the operations-report header pattern at `operations-report/index.vue:419-427`). Apply the UI polish workflow (focused depth): check light/dark, focus ring, 375 px width and no layout shift when the selector appears.

**Step 4:** Run the test and `npx vitest run tests/layouts/dashboard-theme.spec.ts tests/utils/dashboard-summary-shape.test.ts`. Run the typecheck.

**Step 5:** Commit `feat(dashboard): data scope selector with QA badge (P06-1)`.

---

### Task 9: UI — operations report scope filter and finance metric section

**Files:**
- Modify: `app/composables/operations-report/useOperationsReport.ts`, `app/components/operations-report/OperationsReportFilterBar.vue`, `app/pages/dashboard/operations-report/index.vue` (replace the conditional grid at lines 538-541)
- Create: `app/components/operations-report/OperationsFinanceSection.vue`
- Test:
  - create `tests/components/operations-report/OperationsFinanceSection.spec.ts`;
  - create `tests/utils/operations-report-scope.test.ts`, which tests a pure helper `nextBuildingForScope` added to `app/utils/data-scope.ts`.

**Interfaces:**
- Consumes: `OperationsReport.finance` / `isQaBuilding` (Tasks 5, 7) and `filterByDataScope` / `DATA_SCOPE_LABELS` (Task 1).
- Produces:
  - `useOperationsReport()` additionally returns `dataScope: Ref<DataScope>`, `scopedBuildings` and `hasQaBuildings`. `query` and `exportXlsx` include `data_scope`.
  - The filter bar gains the props `scopeValue`, `scopeOptions` and `showScope`, and the emit `update:scopeValue`.
  - `nextBuildingForScope(currentId: string | null, scoped: { id: string }[]): string | null` keeps the current building if it is still in scope, otherwise returns the first in scope, or null.

**Behavior:**
- **Filter bar:** when `hasQaBuildings`, a `Phạm vi dữ liệu` select appears first in the filter popover. The building options become `scopedBuildings`. Changing the scope re-selects with `nextBuildingForScope`. `activeFilterCount` adds 1 when the scope is not `real`, and `resetFilters` restores `real`.
- **Header:** when `report.isQaBuilding`, show `UiBadge variant="warning"` `Dữ liệu QA` next to the closed/open badge (desktop and mobile variants).
- **Error:** a `REPORT_DATA_SCOPE_MISMATCH` error shows the server message in the existing `UiAlert` (already rendered from `errorMessage`).
- **Finance section:**
  - `OperationsFinanceSection` renders under the headline grid, replacing the old "Cấn trừ tiền có sẵn / Đã hoàn tiền" block. It is a `UiSection` titled `Thu tiền, dòng tiền và tiền cọc` with three sub-groups. Each sub-group has a small muted label and a `UiMetricGrid`; every `UiMetric` has its formula as `hint`.
  - **Group "Thu theo kỳ hóa đơn" (`:cols="4"`):**
    - `Đã thu tiền` = `collection.cash`, tone accent;
    - `Cấn trừ từ cọc`;
    - `Cấn trừ tiền có sẵn khác`;
    - `Còn nợ` (tone warning when > 0).
  - **Group "Dòng tiền trong tháng" (`:cols="3"`), caption `Theo ngày giao dịch, chưa trừ chi phí`:**
    - `Thu hóa đơn`, `Thu tiền cọc`, `Thu khác` (= `otherContractReceipts + otherIncome`; the hint lists both parts);
    - `Đã hoàn tiền`;
    - `Dòng tiền ròng` (tone success when ≥ 0, danger otherwise).
  - **Group "Tiền cọc" (`:cols="4"`):**
    - `Cọc nhận trong tháng`, `Cọc cấn trừ vào hóa đơn`, `Cọc đã hoàn`;
    - `Cọc đang giữ` with caption `Tính đến {HH:mm dd/MM}` from `heldAsOf`, using the existing `formatTimeHHmm` and a date formatter from `app/utils/format/**`.
  - When `collection.reconciles === false`, show a `UiAlert severity="warning"` above the groups: `Tổng đã thu, cấn trừ và còn nợ chưa khớp doanh thu phát hành của kỳ. Kiểm tra lại thanh toán hóa đơn.`
  - When `finance === null`, show a single `UiAlert severity="info"`: `Chỉ số dòng tiền chưa sẵn sàng vì cơ sở dữ liệu chưa được cập nhật.`
  - Mobile: grids collapse through the existing `UiMetricGrid` responsive rules. Long labels must not truncate the values.
  - Respect the existing `formatCurrency` and tabular numbers.

**Step 1: Write the failing tests**

`tests/utils/operations-report-scope.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { nextBuildingForScope } from '~/utils/data-scope'

describe('nextBuildingForScope', () => {
  const scoped = [{ id: 'a' }, { id: 'b' }]
  it('keeps the current building while it is in scope', () => expect(nextBuildingForScope('b', scoped)).toBe('b'))
  it('moves to the first in-scope building', () => expect(nextBuildingForScope('q', scoped)).toBe('a'))
  it('clears the selection when nothing is in scope', () => expect(nextBuildingForScope('a', [])).toBeNull())
})
```

`tests/components/operations-report/OperationsFinanceSection.spec.ts`:

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OperationsFinanceSection from '~/components/operations-report/OperationsFinanceSection.vue'
import UiMetric from '~/components/ui/UiMetric.vue'
import UiMetricGrid from '~/components/ui/UiMetricGrid.vue'
import UiSection from '~/components/ui/UiSection.vue'
import type { OperationsFinanceMetrics } from '~/types/operations-report'

const finance: OperationsFinanceMetrics = {
  revenue: { issued: 3_000_000, otherIncomeProfit: 300_000, total: 3_300_000 },
  collection: { cash: 1_000_000, depositOffset: 1_500_000, creditOffset: 0, outstanding: 500_000, reconciles: true },
  cashFlow: { invoiceCash: 1_800_000, depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncome: 500_000, cashIn: 7_300_000, refunds: 2_000_000, net: 5_300_000 },
  deposit: { received: 5_000_000, appliedToCharges: 1_500_000, refunded: 2_000_000, heldNow: 1_500_000, heldAsOf: '2099-02-01T03:00:00.000Z' },
}

function section(value: OperationsFinanceMetrics | null) {
  return mount(OperationsFinanceSection, {
    props: { finance: value },
    global: {
      components: { UiMetric, UiMetricGrid, UiSection },
      stubs: { UiAlert: { template: '<div role="alert"><slot/></div>' }, UiSkeleton: true },
    },
  })
}

describe('OperationsFinanceSection', () => {
  it('renders the three D-07 groups with every metric', () => {
    const text = section(finance).text()
    for (const label of ['Thu theo kỳ hóa đơn', 'Dòng tiền trong tháng', 'Tiền cọc', 'Đã thu tiền', 'Cấn trừ từ cọc',
      'Còn nợ', 'Thu tiền cọc', 'Đã hoàn tiền', 'Dòng tiền ròng', 'Cọc đang giữ']) expect(text).toContain(label)
    expect(text).toContain('5.300.000')
    expect(section(finance).find('[role="alert"]').exists()).toBe(false)
  })

  it('warns when invoice totals do not reconcile', () => {
    const wrapper = section({ ...finance, collection: { ...finance.collection, reconciles: false } })
    expect(wrapper.find('[role="alert"]').text()).toContain('chưa khớp doanh thu phát hành')
  })

  it('explains a missing finance snapshot instead of showing zeros', () => {
    const wrapper = section(null)
    expect(wrapper.text()).toContain('Chỉ số dòng tiền chưa sẵn sàng')
    expect(wrapper.text()).not.toContain('Dòng tiền ròng')
  })
})
```

Match the money string to the output of `formatCurrency`; if it renders `5.300.000 ₫`, keep `toContain('5.300.000')`.

**Step 2:** Run `npx vitest run tests/utils/operations-report-scope.test.ts tests/components/operations-report/OperationsFinanceSection.spec.ts`. Expected: FAIL.

**Step 3: Implement**

- **Helper** in `app/utils/data-scope.ts`:

  ```ts
  export function nextBuildingForScope(currentId: string | null, scoped: { id: string }[]): string | null {
    if (currentId && scoped.some(b => b.id === currentId)) return currentId
    return scoped[0]?.id ?? null
  }
  ```

- **Composable:**
  - `const dataScope = ref<DataScope>('real')`.
  - `const scopedBuildings = computed(() => filterByDataScope(buildings.value, dataScope.value))`.
  - `const hasQaBuildings = computed(() => buildings.value.some(b => b.isQa))`.
  - Replace the default-building watcher with `watch([scopedBuildings], ([list]) => { buildingId.value = nextBuildingForScope(buildingId.value, list) }, { immediate: true })`.
  - Add `data_scope: dataScope.value` to `query`, and add `data_scope` to the export `URLSearchParams`.
  - Return the new refs.
- **Filter bar:** add the scope `UiSelect` block, guarded by `v-if="showScope"`, before "Tòa nhà", with the same label markup.
- **Page:**
  - Wire `scopeValue`, `scopeOptions` and `showScope`. `buildingOptions` maps over `scopedBuildings`. Include the scope in `activeFilterCount` and `resetFilters`.
  - Add the QA badge.
  - Replace lines 538-541 with `<OperationsFinanceSection :finance="report.finance" class="mt-4" />`.
- **Polish:** apply the UI polish workflow (focused depth: an existing page with new states). Verify loading, null finance, reconciles=false, a QA building and 375 px / 1280 px in light and dark. Use no new icons; if one is wanted for the alert, use `IconInfoCircle` (`app/assets/icons/info-circle.svg`).

**Step 4:** Run the two new tests plus `npx vitest run tests/components/operations-report`. Run the typecheck.

**Step 5:** Commit `feat(operations-report): data scope filter and D-07 finance section (P06-1, P06-2)`.

---

### Task 10: Docs, verification and checklist

**Files:**
- Modify: `docs/capabilities/dashboard-api.md`, `docs/capabilities/dashboard-ui.md`, `docs/capabilities/operations-report.md`, `docs/capabilities/operations-report-export.md`, `docs/capabilities/building-visibility.md` (one scenario: hidden stays excluded in every data scope), `docs/capabilities/api-performance.md` (finance RPC = second parallel round trip; cache version)
- Modify: `docs/changes/zeno-house-v2-optimization/verification.md` (new section "Wave 3 — reporting data scope, scope-safe cache and finance metrics"), `docs/changes/zeno-house-v2-optimization/implementation-plan.md`, `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-009 status line)

**Steps:**
1. **Capabilities.** Write the capability requirements and scenarios only for behavior that is implemented and verified:
   - **Dashboard data scope:** `data_scope` with default `real`; `isQa`; meta fields; the cache key composition and fingerprint guard; R10 formula text for `paidAmount`.
   - **Operations report data-scope gate:** `REPORT_DATA_SCOPE_MISMATCH`; the finance block with the formula table from this plan; `finance: null` degradation; closed-report TTL 5 min.
   - **Export:** QA marking and the finance section.
   - **D-07 conflict note:** record that `totalCollectedCash` is kept (R11).
2. **Verification.** Record:
   - the exact vitest command and its pass count;
   - the typecheck result;
   - the knowledge check;
   - the controller SQL evidence (below);
   - "CI pending" until remote CI runs.
3. **Checklist.** In `implementation-plan.md`, tick P06-1, P06-2 and P08-1 only after the controller steps pass. Annotate each with "(source; migration `20261211090000` applied <date>; browser check <done/pending>; CI pending)". Update S7: "QA exclusion done by P06-1; stale cron item remains separate". Add this plan's link in the Wave roadmap row 3.
4. Run `npm run knowledge:check` and `git diff --check`.
5. Commit `docs(v2): record wave 3 reporting scope and finance metrics`.

### Controller-only steps (not for subagents)

1. **Rollback rehearsal.**
   - On production, in one `BEGIN…ROLLBACK`, run the Task 6 migration body (without `begin`/`commit`) followed by `supabase/tests/p06-2-finance-metrics.sql`. Expect `CHECK 1 ok` … `CHECK 8 ok`.
   - Run the negative control: the fixture alone, without the migration body, must fail with "function … does not exist".
   - Run once more with `set local role service_role`.
2. **Owner approval.** Ask the owner to approve applying `20261211090000_operations_report_finance_snapshot.sql`. Apply only that file. Then:
   - verify `pg_proc` / grants: `has_function_privilege('anon', …) = false`, `service_role = true`;
   - re-run the fixture in `BEGIN…ROLLBACK`;
   - insert the migration history row by the agreed mechanism (D-02 style).
   - Never `db push`.
3. **Read-only parity check** on each of the 4 real buildings for the current month, comparing the new function with the existing `operations_report_snapshot`:
   - `period_deposit_offset + period_credit_offset = settlementAllocationTotal`;
   - `deposit_held_now = Σ contract_checkout_source_balance` of that building's deposit sources;
   - `deposit_receipts` for each month equals Σ `contract_payments` deposit by `paid_at`.

   Record the results; nothing is repaired.
4. **Browser check on `https://localhost:3000`:**
   - The dashboard looks unchanged (no QA building → no selector).
   - The operations report shows the finance section with plausible numbers, and the Excel export includes the new section.
   - If the owner creates a QA clone later, repeat: `real` totals exclude it, `qa`/`all` include it, and the QA export filename carries `qa-`.
5. Confirm rulings R1 and R10 with the owner and record them in the decision register (as D-12 if accepted as written).
