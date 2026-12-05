---
type: Implementation Plan
title: "V2 Wave 5 execution plan — deep links, scoped search and profit sharing"
status: draft
tags: [v2, routing, search, operations-report, profit-sharing, building-setup, sdd]
---

# V2 Wave 5 Implementation Plan

> **Status (2026-12-05):** executed. Source is complete on `master-implementation-plan`, the three migrations are applied, evidence is in [verification.md](./verification.md) ("Wave 5") and decisions are in D-14. Browser checks are partial; CI is pending. The body below is the plan as written and is not rewritten.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change).

**Goal:** An operator lands on the right building and month from any link, finds any core record in two keystrokes without seeing anything outside their scope, and the owners of a building can see — and record — how a closed month's profit is split between them.
- **P08-2:** one shared route helper owns every dashboard query string. Links that carry a building, period or data scope use the same canonical keys, the operations report and the billing period list restore those keys from the URL, and the broken `?building=<slug>` links on the building page are fixed.
- **P08-3 (D-10):** a header search (`Ctrl/⌘ K`) finds buildings, rooms, tenants, contracts and invoices accent-insensitively (`nguyen` finds `Nguyễn`, owner ruling R5) through one read-only PostgreSQL function built on the installed `unaccent` extension. The service resolves the caller's capabilities, visible building ids and tenant access level first and passes them explicitly, so results never leave the caller's scope or show more tenant data than their access level allows. No new search engine.
- **P06-3 (D-08):** per building, effective-dated owner ratios (basis points, total exactly 100.00 %), a locked distributable amount per closed month, and recorded actual distributions with void history. Nothing moves money automatically.
- **Deferred from Wave 4:** building setup readiness also checks the building-level fields that the contract DOCX template declares (`building.address`, non-blank invoice bank fields), so "ready to create a contract" and "ready to issue the DOCX" stop disagreeing.

**Architecture:**
- **Route context (client only).** `app/utils/routes/context.ts` defines the canonical query keys (`building_id`, `period_year`, `period_month`, `data_scope`), reads them (with the legacy aliases `building` and `year` as read-only fallbacks), merges them into an existing query and builds every query-bearing dashboard path. `useRouteContextSync` mirrors page state into the URL with `router.replace`. A guard test fails when a raw `'/dashboard/…?'` literal appears outside `app/utils/routes/**`.
- **Search (one scoped RPC).** `GET /api/search` → `GlobalSearchService.search` keeps only entity types whose capability the caller has, resolves `getVisibleBuildingIds` (the admin's unscoped `null` becomes the explicit visible id list) and, for tenants, `TenantService.searchScope` (the same tenant set and access levels `TenantService.list` uses), then calls `public.search_core_entities` (migration `20261212080000_global_search_unaccent.sql`, `security invoker`, service-role execute only). The function folds both sides with `public.unaccent('public.unaccent'::regdictionary, …)`, matches with `position` (no LIKE wildcards), returns at most `limit + 1` rows per type and treats a null/empty id array as "nothing", so it can only narrow scope. Email and ID number are matched only for full-access tenant ids; tenant results carry name and code only. A pure mapper turns rows into `{ type, id, title, subtitle, href }`.
- **Profit sharing (additive schema + audited RPCs).** Two of the wave's three migrations: `20261212090000_profit_sharing_schema.sql` (six tables, RLS on, service-role read only, audit entity types) and `20261212100000_profit_sharing_rpcs.sql` (`profit_share_split`, `save_profit_share_plan`, `lock_profit_allocation`, `mutate_profit_distribution`). All writes run inside `SECURITY DEFINER` RPCs that re-check the actor's role and assignment, serialize on advisory locks shared with report close/reopen, replay idempotently by `operation_id`, and append the audit row in the same transaction. The profit basis is the existing operations report (`OperationsReportService.getReport`, which already composes `operations_report_snapshot` and the Wave 3 `operations_report_finance_snapshot`); the RPC reads the applied reserve accrual itself and stores the basis snapshot.
- **Readiness.** `computeBuildingReadiness` takes the invoice profile object instead of a boolean and evaluates the building-scoped rules declared by `CONTRACT_TEMPLATES['hop-dong-thue-phong'].requiredFields`. A coverage test keeps the two in sync.

**Tech Stack:** Nuxt 4 + Nitro, Vue 3, TypeScript, Zod, Vitest (happy-dom, `@vue/test-utils`), Supabase Postgres 17 (PL/pgSQL), Supabase Management API for read-only and rollback-only checks.

**Spec:**
- [implementation-plan.md](./implementation-plan.md): P08-2, P08-3, P06-3, decisions D-08 and D-10, Wave roadmap row 5.
- [wave-4-plan.md](./wave-4-plan.md) ruling R12 (DOCX fix links deferred to the P08-2 helper) and the Done screen destinations.
- [project-standards.md](../../architecture/project-standards.md): ZS-04 (preserve building/period context), ZS-05 (scope, PII), ZS-06 ("profit distribution require[s] atomicity, stable replay handling, audit and concurrency protection"), production database safety policy, search debounce 250–300 ms.
- [operations-report.md](../../capabilities/operations-report.md) ("Operations report period closure"), [reserve-fund.md](../../capabilities/reserve-fund.md), [building-visibility.md](../../capabilities/building-visibility.md), [manager-building-scope.md](../../capabilities/manager-building-scope.md), [owner-scoped-access.md](../../capabilities/owner-scoped-access.md), [tenants-api.md](../../capabilities/tenants-api.md) (basic vs full access), [operational-url-identifiers.md](../../capabilities/operational-url-identifiers.md), [entity-audit-log.md](../../capabilities/entity-audit-log.md), [database-change-control.md](../../capabilities/database-change-control.md).
- [risk-register.md](./risk-register.md): R-004 (service role; scope enforced in services), R-013 (no backups: additive migrations only, one file at a time).

**Production data at planning time** (read-only, 2026-12-04):

| Item | Value |
|---|---|
| Buildings / rooms / tenants / contracts / invoices | 4 / 43 / 64 / 46 / 440 |
| Closed operations reports | 22 |
| Users by role | admin 1; owner 5 (4 assignments, exactly one owner per building); tenant 4 |
| Profit-sharing tables | none (`%profit%`, `%owner%` absent) — D-08 needs new schema |
| `audit_events` | 940 rows, 1.3 MB; `audit_events_entity_type_check` is an allowlist (must be extended) |
| Extensions | `unaccent 1.1` installed in `public`; no `pg_trgm` |
| Report lock key | `close_operations_report_with_audit` / `reopen_…` lock `format('operations-report:%s:%s:%s', building, year, month)` |
| Latest applied migration | `20261211090000` |

Because each building has a single assigned owner account today, co-owners are modeled as **named shareholders** with an optional link to a user, not as user accounts.

**Source anchors (verified on `master-implementation-plan@8566506b`):**
- Raw query literals (the complete list outside `app/utils/routes/**`): `app/components/buildings/BuildingDetailHero.vue:41` and `app/pages/dashboard/buildings/[id]/index.vue:293,303` (`?building=<slug>` — **broken**: `useRoomList` / `useContractList` read only `building_id`), `app/pages/dashboard/buildings/[id]/index.vue:205`, `app/pages/dashboard/buildings/[id]/settings.vue:124`, `app/components/rooms/RoomDetailHero.vue:59`, `app/pages/dashboard/rooms/[code]/index.vue:358`, `app/components/contracts/ContractDetailHero.vue:187`, `app/composables/rooms/useRoomBatchCreate.ts:52`, `app/utils/contracts/move-in-items.ts:78-79` (Wave 4 Done screen `?q=` / `?provision=`).
- Query readers: `useRoomList`, `useContractList`, `useTenantList`, `useInvoiceList` (`building_id`, `period_year`, `period_month`) via `app/composables/useRouteListQuerySync.ts`; `app/pages/dashboard/billing/index.vue:38-40` reads `building`, `year`, `status` and never writes back; `app/composables/operations-report/useOperationsReport.ts:26-29` ignores the URL entirely; `app/composables/useDashboardDataScope.ts` (`data_scope`, admin + home only); `app/pages/dashboard/settings/tenant-accounts.vue:271-279` (`q`, `provision`); `app/pages/dashboard/contracts/create.vue:29,493` (`building_id`, `room_id`); `app/pages/dashboard/contracts/deposit-reconciliation.vue:18,44` (`building_id`).
- Existing route helpers: `app/utils/routes/operational.ts` (paths only, no query support except `billingWorkspaceInvoicePath` / `invoicePrintPath`), tests `tests/utils/operational-routes.test.ts`.
- List services and search filters: `server/services/buildings/index.ts:36` (`q` → name/address/code), `server/services/rooms/index.ts:25` (`q` → room_number/code/description), `server/services/tenants/index.ts:116-171` (`q` → name/phone/code; email/id_number only for full-access ids; `basicTenant` strips to id/code/name/phone/status), `server/services/contracts/index.ts:83` (`q` → contract code, tenant name, room number), `server/services/billing/invoice-query.ts:40` + `server/repositories/invoices.ts:148-200` (`tenant_search` only; no invoice-code search). All use `getVisibleBuildingIds` (`server/utils/scope.ts:57`).
- UI primitives: `app/components/ui/UiModal.vue` (focus trap, `data-autofocus`, Escape), `UiSearchInput.vue` (single root `div`, so `data-autofocus` and combobox ARIA cannot reach its `input`), `app/components/app/AppHeader.vue` (`data-global-actions`), `app/utils/contracts/latest-guard.ts` (`createLatestGuard`), icons `IconSearch`, `IconBuilding`, `IconDoor`, `IconUser`, `IconDocumentText`, `IconReceipt`.
- Operations report: `server/services/operations-report/report.ts:150-330` (`getReport`; `metrics.profitByRevenue = revenue.total − totalExpense`; `reserveFund.monthlyAccrual` is the applied accrual only when the report is closed; `finance.cashFlow.net`), `server/utils/billing/accrual-formula.ts:59` (`calculateAccrualAmount`), `server/repositories/operations-report/other-incomes.ts` (typed local `SupabaseClient<…Database>` for tables/RPCs missing from generated types, `throwMutationError` code map), `supabase/migrations/20261118100000_operations_other_incomes.sql` (template: RLS on, revoke all, service-role select, audited `SECURITY DEFINER` RPC, audit allowlist extension), `app/pages/dashboard/operations-report/index.vue:570` (`<OperationsFinanceSection>` placement).
- Readiness: `server/services/buildings/readiness.ts` (`computeBuildingReadiness(building, contractProfile, hasInvoiceProfile: boolean)`), `server/services/buildings/contract-profile.ts:119-128`, `app/types/building-contract-profile.ts:27-36` (`ReadinessCode`), `app/utils/constants/readiness.ts`, `app/utils/building-setup-steps.ts:70-75` (`stepForCode`), `server/assets/contract-templates/manifest.ts` (`DOC_REQUIRED_FIELDS`, `requiredFields`), `server/services/contract-documents/missing.ts` (`RULES`), tests `tests/server/buildings/readiness.test.ts`, `tests/utils/building-setup-steps.test.ts`.
- Capabilities: `app/utils/constants/permissions.ts` (`OWNER_CAPABILITIES`, `ADMIN_ONLY_CAPABILITIES`, manager list); audit constants `app/utils/constants/audit.ts:92-94,162`.

## Route context contract (P08-2)

| Key | Value | Written by | Read by | Legacy alias (read-only) |
|---|---|---|---|---|
| `building_id` | building uuid (servers also accept a slug) | every builder | rooms, contracts, tenants, invoices, billing periods, operations report, contract create, deposit reconciliation | `building` |
| `period_year` | 2000–2100 | invoices, billing periods, operations report | same | `year` |
| `period_month` | 1–12, only together with `period_year` | invoices, operations report | same | — |
| `data_scope` | `qa` / `all` (`real` is omitted) | operations report, dashboard | same; ignored unless the viewer has `reporting.qa-scope` | — |
| list filters | `status`, `q`, `room_id`, `provision`, … | the page that owns them | the page that owns them | — |

Rules: builders omit empty values; `period_month` is never written without `period_year`; merging a context removes the legacy aliases; URL sync uses `router.replace` (no history entry per filter change) and keeps the hash.

## Profit sharing model (D-08) — what every task implements

| Concept | Storage | Rule |
|---|---|---|
| Shareholder | `building_profit_shareholders` (building, `display_name`, optional `user_id`, `archived_at`) | Unique active name per building (case-insensitive). Created inline while saving a plan. |
| Plan (ratios) | `building_profit_share_plans` + `…_plan_lines` (`ratio_bp` 1–10000, one `is_remainder_recipient`, `position`) | Effective from a month, applies to that month and later until a later plan. Σ `ratio_bp` = **10000** (100.00 %). Saving a plan for a month that already has one voids the old row (history kept). Rejected when an active allocation exists for that month or later. |
| Profit basis | Operations report of the month | `profit_basis = metrics.profitByRevenue` (= `revenue.total − totalExpense`). |
| Reserve accrual | `reserve_fund_transactions` (`source = 'monthly_accrual'`, not voided) | Read by the RPC, not trusted from the client. |
| Distributable | `building_profit_allocations` (one active row per building/month, superseded rows kept) | `distributable = max(profit_basis − reserve_accrual, 0)`. Only for a **closed** report whose `closed_at` equals the one the server read. |
| Split | `building_profit_allocation_lines` | `amount_i = floor(distributable × ratio_bp_i / 10000)`; the whole remainder `distributable − Σ amount_i` (always `< number of lines` VND) goes to the remainder recipient. |
| Actual distribution | `building_profit_distributions` (amount, `paid_date`, method, reference, note, void fields) | Recorded by hand after money was paid outside the app. Σ active distributions per shareholder/month ≤ that shareholder's allocated amount. Void with a reason; never deleted. |

Worked example used by both the unit test and the SQL fixture: distributable **1,000,001** VND, lines A 3334 bp (remainder recipient), B 3333 bp, C 3333 bp → A 333,401, B 333,300, C 333,300 (Σ = 1,000,001).

## Global Constraints

- **Layering:**
  - Flow: page/component → composable → `server/api/**` → service → repository → Supabase. Client business data only through `server/api/**`; no browser Supabase table queries.
  - Services own capabilities, building scope, tenant access level and derivation. Repositories only query or call RPCs.
  - Zod validators in `app/utils/validators/**` (shared by client and server); row → DTO mappers in `app/utils/mappers/**`; DTOs in `app/types/**`; constants in `app/utils/constants/**`; pure helpers in `app/utils/**`.
  - Never hand-edit `app/types/database.types.ts`. New tables and RPCs are called through a typed local `SupabaseClient<…Database>` (pattern: `server/repositories/operations-report/other-incomes.ts`) or the existing `as never` cast.
- **Scope is security:**
  - Every service call checks the capability first, then `assertBuildingScope` / `getVisibleBuildingIds`, before any other read. Search computes capabilities, explicit visible building ids and the tenant scope/access level in the service and passes them to the read-only RPC; the RPC returns nothing for a null or empty id array and never widens what it receives.
  - Search never returns tenant phone, email or ID number (phone may still match), never matches email/ID for basic-access tenants, and never logs the search term.
  - Profit sharing (owner ruling R9): read, save plans/ratios, record and void distributions = admin + owner (assigned buildings only); lock / re-lock a month's allocation = **admin only**. Managers and tenants have no access. The RPCs re-check role and assignment.
- **Production database access:**
  - One shared production Supabase database (Free plan, **no backups**, R-013). Subagents never connect to it.
  - The controller runs read-only queries and `BEGIN … ROLLBACK` fixtures only, through the Management API read-only endpoint or the rollback-only procedure.
  - The three migrations in this wave are applied **only by the controller, only after the owner approves that specific file, one file at a time**, in this order: `20261212080000_global_search_unaccent.sql` (Task 3), `20261212090000_profit_sharing_schema.sql` (Task 6), `20261212100000_profit_sharing_rpcs.sql` (Task 7). The search migration is independent of the other two.
  - Never run `supabase db push`, backfills, data repair, destructive SQL, or a `create or replace` of an existing function.
- **SQL conventions:**
  - Migrations start with `begin;` and `set local lock_timeout = '5s';` and end with `commit;`.
  - New tables: RLS enabled, `revoke all … from public, anon, authenticated, service_role;`, `grant select … to service_role;`. Writes only through the RPCs.
  - New functions: `set search_path = ''`, `revoke all on function … from public, anon, authenticated;`, `grant execute on function … to service_role;`. Read helpers are `security invoker`; mutating RPCs are `security definer` and raise stable `PROFIT_SHARE_*` codes.
  - Each migration ships a rollback-only fixture in `supabase/tests/` that ends with `rollback;`, uses only fictional rows created inside the transaction, contains inline expected-failure assertions, and documents a negative-control run (pattern: `supabase/tests/p06-2-finance-metrics.sql`).
- **Behavior compatibility:**
  - Existing paths from `app/utils/routes/operational.ts` keep their exact output; `tests/utils/operational-routes.test.ts` and `tests/utils/contract-move-in-items.test.ts` stay green unchanged.
  - List APIs keep their current query contracts. List APIs, list services and their `ilike` filters are unchanged; search uses its own RPC. `TenantService.list` is refactored only to share `resolveTenantScope` with search — its repository calls stay identical (pinned in Task 3a).
  - The operations report DTO, export, close/reopen and reserve accrual are unchanged.
  - Existing readiness codes keep their strings and labels; new codes are additive.
- **UI and copy:**
  - Vietnamese with full diacritics; if unsure, use English. Never unaccented Vietnamese.
  - Icons only through nuxt-svgo components from `app/assets/icons/`; no inline `<svg>`.
  - Follow `.agents/skills/zeno-house/references/ui-polish-workflow.md`: `frontend-design` + Hallmark at focused depth for Tasks 4, 10 and 11. Reuse `UiModal`, `UiButton`, `UiBadge`, `UiAlert`, `UiSkeleton`, `UiSurfacePanel`, `UiSection`, `UiSelect`, `UiInput`, `UiDatePicker`, `UiConfirmModal`, `UiEmptyState`. No new tokens, themes or reusable primitives.
- **Lint (CI gate; ESLint cannot run in this sandbox):**
  - At most one `import … from 'vitest'` line per test file; no unused imports or variables.
  - Vue attribute order: `v-if`/`v-for` → `key` → `v-model` → other attributes → events.
  - Keep the existing import order style.
- **Commits and tests:**
  - One commit per task with `HUSKY=0 git commit`; the message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
  - Run tests with `npx vitest run <paths>`. Ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines.
  - Typecheck with `npm run typecheck`.

## Review Focus

1. **Search leaking outside scope or above access level.** A manager or owner must never receive a building, room, contract or invoice of an unassigned or hidden building, and a basic-access tenant match must not reveal phone/email/ID or match on email/ID text. A capability the caller lacks must skip that type, and an unscoped admin must still pass an explicit id list (never `null`). Accent folding must not turn `%`/`_` into wildcards. Pinned in Task 3 fixture CHECKs 3–6 (foreign ids, null scope, basic-access email/ID, unrequested types, wildcards), Task 3a (`passes the resolved scope …`, `turns the unscoped admin null …`, `skips types without the capability …`, `drops any tenant row outside the resolved tenant scope`, the `search-scope` tests) and the controller's two-account browser check.
2. **Deep link restoring state the viewer may not see.** A stale `?building_id=<other building>` or `?data_scope=qa` link from an admin, opened by an owner, must fall back to an in-scope building and `real` — never request or show the foreign building. Pinned in Task 2 (`falls back when the linked building is out of scope`, `ignores data_scope without reporting.qa-scope`).
3. **Profit split not summing to the distributable amount, or drifting between TypeScript and SQL.** Every split must total exactly `distributable`, the remainder must go to one recipient, and the TS preview must equal the SQL result for the same input. Pinned in Task 8 (`splitDistributable` property test over many amounts) and Task 7 fixture CHECK 5 (same worked example).
4. **Locking or paying against figures that changed.** A report reopened (or reopened and re-closed) between the server read and the RPC must be rejected (`PROFIT_SHARE_REPORT_CHANGED`/`…_REPORT_OPEN`); a plan change after an allocation must be rejected; superseding an allocation with active distributions must be rejected; a retried request must not double-record. Pinned in Task 7 fixture CHECKs 4, 6, 7, 9, 10 and Task 9 service tests.
5. **Over-distribution and double submit.** Two quick "Ghi nhận đã chi" clicks or a lost response must create one distribution (same `operation_id`), and a total above the allocated share must be refused. Pinned in Task 7 fixture CHECK 8, Task 9 (`lets owners save plans and record, but not lock (R9)` asserts identical retry calls) and Task 11 (`keeps one operation id per open modal across retries`, panel `locks with one operation id …`).

## Open decisions / rulings (docs are silent; recommended defaults applied in this plan)

| ID | Question | Ruling applied (recommended default) | Alternative |
|---|---|---|---|
| R1 | Canonical query keys | `building_id` (uuid), `period_year`, `period_month`, `data_scope`; `building` and `year` are read-only legacy aliases, removed on the next URL write. | Switch everything to `building=<slug>`. |
| R2 | URL sync style | `router.replace`, keep hash; never `push` per filter change. | `push` so Back steps through filters. |
| R3 | New cross-links | Only fix and centralize existing links; no new link surfaces in this wave. Wave 4 R12 (per-field DOCX fix links) stays deferred to Wave 6 P08-4. | Add DOCX fix links now (needs tenant/occupant identifiers in the check response). |
| R4 | Searchable entities | Buildings, rooms, tenants, contracts, invoices (by invoice code only). Hidden buildings excluded; QA buildings included with the existing `· QA` label (same as lists, Wave 3 R5). | Add meter readings, support requests. |
| R5 **(owner-confirmed 2026-12-04)** | Accent sensitivity | **Accent-insensitive** via the installed `unaccent` extension: one additive read-only RPC (`20261212080000`), so `nguyen` finds `Nguyễn` and `dong` finds `Đông`. Scope is resolved in the service and passed explicitly. | (Original recommendation, superseded: reuse the accent-sensitive `ilike` filters.) |
| R6 | Search UI entry | Icon button in the header global actions + `Ctrl/⌘ K`, opening a modal combobox grouped by type; min 2 characters, 250 ms debounce, 5 results per group, "Xem tất cả" link to the filtered list. | Dedicated search page; sidebar field. |
| R7 | Tenant result fields | Name + tenant code only, even for full-access callers. Phone matches still find the tenant. | Show masked phone. |
| R8 | Readiness coverage | Add `building.address` and the three invoice bank fields to the **contract** readiness group only; billing readiness unchanged. | Also block billing readiness on blank bank fields. |
| R9 **(owner-confirmed 2026-12-04)** | Who manages profit sharing | Read, save plans/ratios, record/void distributions: admin + owner (assigned). Lock / re-lock a month: admin only (same as report close). Managers: none. Capabilities: `profit-sharing.read`, `.manage` (plans), `.record` for owners and admins; `profit-sharing.lock` admin only. | (Original recommendation, superseded: plans admin-only.) |
| R10 **(owner-confirmed 2026-12-04)** | Profit basis | Accrual: `metrics.profitByRevenue` minus the applied reserve accrual; cash net (`finance.cashFlow.net`) shown as context with a warning when it is lower than the distributable amount. | Cash basis `profitByCash`. |
| R11 | Losses | `distributable = max(…, 0)`; a loss month allocates 0 and is not carried forward. | Carry losses into the next months. |
| R12 | Rounding remainder | Floor every share; the whole remainder goes to the plan's remainder recipient (UI default: largest ratio, ties → first line). | Largest-remainder method. |
| R13 | When can a month be allocated | Only when its operations report is closed; superseding needs a reason and no active distributions. | Allow on open reports as an estimate. |
| R14 | Over-distribution | Rejected (`PROFIT_SHARE_OVER_DISTRIBUTED`). | Allow with confirmation. |
| R15 | Shareholder identity | Named parties per building, optional user link (not exposed in the UI this wave). | Only owner user accounts. |
| R16 | QA buildings | Profit sharing works on QA buildings for admins (report read with `data_scope = 'qa'`); owners cannot read QA reporting (D-12), so they get 403. | Hide the section on QA buildings. |

**R5, R9 and R10 were confirmed by the owner on 2026-12-04** (R5 and R9 changed from the original recommendation; R10 as recommended). Everything else is implementable as ruled; the controller records R1–R16 in the verification record.

---

### Task 1: One shared route helper and every query-bearing link uses it (P08-2)

**Files:**
- Create: `app/utils/routes/context.ts`
- Modify: `app/components/buildings/BuildingDetailHero.vue:41`, `app/pages/dashboard/buildings/[id]/index.vue:205,293,303`, `app/pages/dashboard/buildings/[id]/settings.vue:121-126`, `app/components/rooms/RoomDetailHero.vue:59`, `app/pages/dashboard/rooms/[code]/index.vue:358`, `app/components/contracts/ContractDetailHero.vue:187`, `app/composables/rooms/useRoomBatchCreate.ts:52`, `app/utils/contracts/move-in-items.ts:76-80`
- Test: `tests/utils/route-context.test.ts` (new), `tests/utils/route-literals-guard.test.ts` (new); unchanged and still green: `tests/utils/operational-routes.test.ts`, `tests/utils/contract-move-in-items.test.ts`, `tests/components/contracts/ContractMoveInChecklist.spec.ts`

**Interfaces:**
- Consumes: `parseDataScope` (`app/utils/data-scope.ts`), `DataScope` (`app/utils/constants/data-scope.ts`), `LocationQuery` (`vue-router`).
- Produces (all exported from `~/utils/routes/context`):
  - `ROUTE_CONTEXT_KEYS = { buildingId: 'building_id', periodYear: 'period_year', periodMonth: 'period_month', dataScope: 'data_scope' } as const`
  - `interface RouteContext { buildingId?: string | null; periodYear?: number | null; periodMonth?: number | null; dataScope?: DataScope | null }`
  - `type RouteQueryInput = Record<string, string | number | null | undefined | readonly string[]>`
  - `readRouteContext(query: LocationQuery): RouteContext`
  - `contextQuery(context: RouteContext): Record<string, string | undefined>`
  - `mergeContextQuery(current: LocationQuery, context: RouteContext, extra?: Record<string, string | readonly string[] | undefined>): Record<string, string | string[]>`
  - `isSameQuery(a: Record<string, unknown>, b: Record<string, unknown>): boolean`
  - `withQuery(path: string, query: RouteQueryInput, hash?: string): string`
  - Builders: `roomsListPath`, `contractsListPath`, `tenantsListPath`, `invoicesListPath`, `billingPeriodsPath`, `operationsReportPath`, `contractCreatePath`, `depositReconciliationPath`, `tenantAccountsPath` (signatures in the code below).

**Step 1: Write the failing tests.** `tests/utils/route-context.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  billingPeriodsPath,
  contextQuery,
  contractCreatePath,
  contractsListPath,
  depositReconciliationPath,
  invoicesListPath,
  isSameQuery,
  mergeContextQuery,
  operationsReportPath,
  readRouteContext,
  roomsListPath,
  tenantAccountsPath,
  tenantsListPath,
  withQuery,
} from '../../app/utils/routes/context'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'

describe('route context', () => {
  it('reads canonical keys and ignores malformed values', () => {
    expect(readRouteContext({ building_id: B, period_year: '2026', period_month: '11', data_scope: 'qa' }))
      .toEqual({ buildingId: B, periodYear: 2026, periodMonth: 11, dataScope: 'qa' })
    expect(readRouteContext({ period_year: '26', period_month: '13', data_scope: 'nope' }))
      .toEqual({ buildingId: undefined, periodYear: undefined, periodMonth: undefined, dataScope: 'real' })
    expect(readRouteContext({ period_month: '5' }).periodMonth).toBeUndefined()
  })

  it('falls back to the legacy building and year aliases', () => {
    expect(readRouteContext({ building: 'toa-a', year: '2025' })).toMatchObject({ buildingId: 'toa-a', periodYear: 2025 })
    expect(readRouteContext({ building: 'toa-a', building_id: B }).buildingId).toBe(B)
    expect(readRouteContext({ building_id: [B, 'other'] }).buildingId).toBe(B)
  })

  it('omits empty values, real scope and a month without a year', () => {
    expect(contextQuery({ buildingId: B, periodYear: 2026, periodMonth: 3, dataScope: 'real' }))
      .toEqual({ building_id: B, period_year: '2026', period_month: '3', data_scope: undefined })
    expect(contextQuery({ periodMonth: 3 })).toEqual({ building_id: undefined, period_year: undefined, period_month: undefined, data_scope: undefined })
  })

  it('merges a context into the current query, dropping legacy aliases and keeping other keys', () => {
    expect(mergeContextQuery({ building: 'toa-a', year: '2025', q: 'abc', tab: ['x', 'y'] }, { buildingId: B, periodYear: 2026 }, { status: 'issued' }))
      .toEqual({ q: 'abc', tab: ['x', 'y'], building_id: B, period_year: '2026', status: 'issued' })
    expect(mergeContextQuery({ building_id: B, period_month: '2' }, { buildingId: null })).toEqual({})
  })

  it('compares queries independent of key order', () => {
    expect(isSameQuery({ a: '1', b: ['x'] }, { b: ['x'], a: '1' })).toBe(true)
    expect(isSameQuery({ a: '1' }, { a: '1', b: undefined })).toBe(true)
    expect(isSameQuery({ a: '1' }, { a: '2' })).toBe(false)
  })

  it('builds encoded paths with optional hash', () => {
    expect(withQuery('/dashboard/x', { a: 'b c&d', empty: '', none: undefined, list: ['1', '2'] }, 'top'))
      .toBe('/dashboard/x?a=b+c%26d&list=1&list=2#top')
    expect(withQuery('/dashboard/x', {})).toBe('/dashboard/x')
  })

  it('builds every list and action path from one contract', () => {
    expect(roomsListPath({ buildingId: B })).toBe(`/dashboard/rooms?building_id=${B}`)
    expect(roomsListPath()).toBe('/dashboard/rooms')
    expect(contractsListPath({ buildingId: B, status: ['active'] })).toBe(`/dashboard/contracts?building_id=${B}&status=active`)
    expect(tenantsListPath({ buildingId: B })).toBe(`/dashboard/tenants?building_id=${B}`)
    expect(invoicesListPath({ buildingId: B, periodYear: 2026, periodMonth: 11 }))
      .toBe(`/dashboard/invoices?building_id=${B}&period_year=2026&period_month=11`)
    expect(billingPeriodsPath({ buildingId: B, periodYear: 2026, status: 'issued' }))
      .toBe(`/dashboard/billing?building_id=${B}&period_year=2026&status=issued`)
    expect(operationsReportPath({ buildingId: B, periodYear: 2026, periodMonth: 11, dataScope: 'qa' }))
      .toBe(`/dashboard/operations-report?building_id=${B}&period_year=2026&period_month=11&data_scope=qa`)
    expect(contractCreatePath({ buildingId: B, roomId: 'toa-a101' })).toBe(`/dashboard/contracts/create?building_id=${B}&room_id=toa-a101`)
    expect(contractCreatePath({ roomId: 'toa-a101' })).toBe('/dashboard/contracts/create?room_id=toa-a101')
    expect(depositReconciliationPath({ buildingId: B })).toBe(`/dashboard/contracts/deposit-reconciliation?building_id=${B}`)
    expect(tenantAccountsPath({ provision: 'nva-2026-0001' })).toBe('/dashboard/settings/tenant-accounts?provision=nva-2026-0001')
    expect(tenantAccountsPath({ q: 'nva-2026-0001' })).toBe('/dashboard/settings/tenant-accounts?q=nva-2026-0001')
  })
})
```

`tests/utils/route-literals-guard.test.ts`:

```ts
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../app')
const allowed = resolve(root, 'utils/routes')
// A quoted or template literal that starts a dashboard path and carries a query string.
const RAW_QUERY = /['"`]\/dashboard\/[^'"`\s]*\?/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path === allowed ? [] : sourceFiles(path)
    return /\.(?:vue|ts)$/.test(name) ? [path] : []
  })
}

describe('dashboard query strings', () => {
  it('are only built by app/utils/routes', () => {
    const offenders = sourceFiles(root).flatMap(file => readFileSync(file, 'utf8')
      .split('\n')
      .map((line, index) => (RAW_QUERY.test(line) ? `${relative(root, file)}:${index + 1}` : null))
      .filter((hit): hit is string => hit !== null))
    expect(offenders).toEqual([])
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/route-context.test.ts tests/utils/route-literals-guard.test.ts`. Expected: FAIL (module missing; the guard lists the 11 literals from the source anchors).

**Step 3: Implement `app/utils/routes/context.ts`:**

```ts
import type { LocationQuery } from 'vue-router'
import type { DataScope } from '~/utils/constants/data-scope'
import { parseDataScope } from '~/utils/data-scope'

export const ROUTE_CONTEXT_KEYS = {
  buildingId: 'building_id',
  periodYear: 'period_year',
  periodMonth: 'period_month',
  dataScope: 'data_scope',
} as const

// Old links still in bookmarks and chat history. Read as a fallback, never written.
const LEGACY_KEYS = ['building', 'year'] as const

export interface RouteContext {
  buildingId?: string | null
  periodYear?: number | null
  periodMonth?: number | null
  dataScope?: DataScope | null
}

export type RouteQueryInput = Record<string, string | number | null | undefined | readonly string[]>

function first(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined
}

function boundedInt(value: unknown, min: number, max: number): number | undefined {
  const raw = first(value)
  if (!raw || !/^\d+$/.test(raw)) return undefined
  const parsed = Number(raw)
  return parsed >= min && parsed <= max ? parsed : undefined
}

export function readRouteContext(query: LocationQuery): RouteContext {
  const periodYear = boundedInt(query.period_year ?? query.year, 2000, 2100)
  return {
    buildingId: first(query.building_id) ?? first(query.building),
    periodYear,
    periodMonth: periodYear === undefined ? undefined : boundedInt(query.period_month, 1, 12),
    dataScope: parseDataScope(first(query.data_scope)),
  }
}

export function contextQuery(context: RouteContext): Record<string, string | undefined> {
  const year = context.periodYear ?? undefined
  return {
    building_id: context.buildingId || undefined,
    period_year: year ? String(year) : undefined,
    period_month: year && context.periodMonth ? String(context.periodMonth) : undefined,
    data_scope: context.dataScope && context.dataScope !== 'real' ? context.dataScope : undefined,
  }
}

export function mergeContextQuery(
  current: LocationQuery,
  context: RouteContext,
  extra: Record<string, string | readonly string[] | undefined> = {},
): Record<string, string | string[]> {
  const next: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(current)) {
    if ((LEGACY_KEYS as readonly string[]).includes(key) || value == null) continue
    if (Array.isArray(value)) {
      const items = value.filter((item): item is string => typeof item === 'string')
      if (items.length) next[key] = items
    }
    else next[key] = value
  }
  for (const [key, value] of Object.entries({ ...contextQuery(context), ...extra })) {
    if (value === undefined || (Array.isArray(value) && value.length === 0)) delete next[key]
    else next[key] = Array.isArray(value) ? [...value] : value as string
  }
  return next
}

function normalize(query: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(query).filter(key => query[key] !== undefined).sort().map(key => [key, query[key]]))
}

export function isSameQuery(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return normalize(a) === normalize(b)
}

export function withQuery(path: string, query: RouteQueryInput, hash?: string): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach(item => item && params.append(key, item))
    else params.append(key, String(value))
  }
  const search = params.toString()
  return `${path}${search ? `?${search}` : ''}${hash ? `#${hash}` : ''}`
}

export function roomsListPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/rooms', { building_id: filters.buildingId })
}

export function contractsListPath(filters: { buildingId?: string | null, status?: readonly string[] } = {}): string {
  return withQuery('/dashboard/contracts', { building_id: filters.buildingId, status: filters.status })
}

export function tenantsListPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/tenants', { building_id: filters.buildingId })
}

export function invoicesListPath(filters: RouteContext & { status?: readonly string[] } = {}): string {
  return withQuery('/dashboard/invoices', { ...contextQuery({ ...filters, dataScope: null }), status: filters.status })
}

export function billingPeriodsPath(filters: { buildingId?: string | null, periodYear?: number | null, status?: string | null } = {}): string {
  return withQuery('/dashboard/billing', { building_id: filters.buildingId, period_year: filters.periodYear, status: filters.status })
}

export function operationsReportPath(context: RouteContext = {}): string {
  return withQuery('/dashboard/operations-report', contextQuery(context))
}

/** `roomId` accepts the room code or id, like the create page's `room_id` reader. */
export function contractCreatePath(input: { buildingId?: string | null, roomId?: string | null } = {}): string {
  return withQuery('/dashboard/contracts/create', { building_id: input.buildingId, room_id: input.roomId })
}

export function depositReconciliationPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/contracts/deposit-reconciliation', { building_id: filters.buildingId })
}

export function tenantAccountsPath(input: { provision: string } | { q: string }): string {
  return withQuery('/dashboard/settings/tenant-accounts', input)
}
```

`parseDataScope(undefined)` returns `'real'` (see `app/utils/data-scope.ts:9`); if it does not, keep the test and return `'real'` explicitly.

**Step 4: Migrate the call sites** (behavior-preserving except the two broken `?building=` links, which now filter correctly):

| File | Before | After |
|---|---|---|
| `BuildingDetailHero.vue:41` | `` `/dashboard/rooms?building=${building.slug}` `` | `roomsListPath({ buildingId: building.id })` |
| `buildings/[id]/index.vue:293` | `` `/dashboard/rooms?building=${building.slug}` `` | `roomsListPath({ buildingId: building.id })` |
| `buildings/[id]/index.vue:303` | `` `/dashboard/contracts?building=${building.slug}` `` | `contractsListPath({ buildingId: building.id })` |
| `buildings/[id]/index.vue:205` | `` `/dashboard/contracts/create?building_id=${building.id}` `` | `contractCreatePath({ buildingId: building.id })` |
| `buildings/[id]/settings.vue:121-126` | `base` + `&room_id=` concatenation | `contractCreatePath({ buildingId: building.value.id, roomId: vacant.length === 1 ? vacant[0] : null })` |
| `RoomDetailHero.vue:59`, `rooms/[code]/index.vue:358` | `` `/dashboard/contracts/create?room_id=${room.code}` `` | `contractCreatePath({ roomId: room.code })` |
| `ContractDetailHero.vue:187` | `` `…/deposit-reconciliation?building_id=${contract.buildingId}` `` | `depositReconciliationPath({ buildingId: contract.buildingId })` |
| `useRoomBatchCreate.ts:52` | `` `/dashboard/rooms?building_id=${id}` `` | `roomsListPath({ buildingId: id })` |
| `move-in-items.ts:78-79` | `` `/dashboard/settings/tenant-accounts?q=${code}` `` / `?provision=` | `tenantAccountsPath({ q: status.tenantCode })` / `tenantAccountsPath({ provision: status.tenantCode })`; delete the now-unused `const code = encodeURIComponent(…)` |

Import the builders explicitly in `<script setup>` / modules (`import { roomsListPath } from '~/utils/routes/context'`), as the files already do for `operational.ts`. Templates call the imported function directly.

**Step 5:** Run `npx vitest run tests/utils/route-context.test.ts tests/utils/route-literals-guard.test.ts tests/utils/operational-routes.test.ts tests/utils/contract-move-in-items.test.ts tests/components/contracts/ContractMoveInChecklist.spec.ts tests/composables/rooms.test.ts tests/pages`. Expected: PASS. Then `npm run typecheck`.

**Step 6:** Commit `feat(routes): one shared route context helper for dashboard links (P08-2)` with the trailer.

---

### Task 2: Operations report and billing periods restore building/period/scope from the URL (P08-2)

**Files:**
- Create: `app/composables/useRouteContextSync.ts`
- Modify: `app/composables/operations-report/useOperationsReport.ts:22-46`, `app/pages/dashboard/operations-report/index.vue:33-48`, `app/pages/dashboard/billing/index.vue:33-50`
- Test: `tests/composables/route-context-sync.test.ts` (new), `tests/composables/operations-report-deep-link.test.ts` (new); unchanged and green: `tests/composables/operations-report-scope.test.ts`

**Interfaces:**
- Consumes (Task 1): `readRouteContext`, `mergeContextQuery`, `isSameQuery`, `RouteContext`.
- Produces:
  - `useRouteContextSync(refs: { buildingId: Ref<string | null | undefined>, periodYear?: Ref<number | null | undefined>, periodMonth?: Ref<number | null | undefined>, dataScope?: Ref<DataScope>, extra?: () => Record<string, string | undefined> }): void` — client-only; writes with `router.replace({ query, hash })` only when the merged query differs.
  - `useOperationsReport(initial: RouteContext = {})` — seeds `buildingId`, `periodYear`, `periodMonth` and (only with `reporting.qa-scope`) `dataScope` from `initial`. An out-of-scope building still falls back through the existing `nextBuildingForScope` watcher.

**Step 1: Write the failing tests.**

`tests/composables/route-context-sync.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'

const replace = vi.fn()
const route = { query: {} as Record<string, unknown>, hash: '#finance' }

beforeEach(() => {
  vi.resetModules()
  replace.mockReset()
  route.query = { building: 'toa-a', q: 'abc' }
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('useRouter', () => ({ replace }))
})

describe('useRouteContextSync', () => {
  it('writes canonical keys with replace, keeps other keys and the hash, drops legacy aliases', async () => {
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const buildingId = ref<string | null>(null)
    const periodYear = ref(2026)
    const periodMonth = ref(11)
    useRouteContextSync({ buildingId, periodYear, periodMonth })
    buildingId.value = 'b-1'
    await nextTick()
    expect(replace).toHaveBeenCalledWith({
      query: { q: 'abc', building_id: 'b-1', period_year: '2026', period_month: '11' },
      hash: '#finance',
    })
  })

  it('does nothing when the URL already matches', async () => {
    route.query = { building_id: 'b-1', period_year: '2026', period_month: '11' }
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const buildingId = ref<string | null>('b-0')
    useRouteContextSync({ buildingId, periodYear: ref(2026), periodMonth: ref(11) })
    buildingId.value = 'b-1'
    await nextTick()
    expect(replace).not.toHaveBeenCalled()
  })

  it('merges extra page filters', async () => {
    const { useRouteContextSync } = await import('../../app/composables/useRouteContextSync')
    const status = ref<string | undefined>()
    const buildingId = ref<string | null>('b-1')
    useRouteContextSync({ buildingId, extra: () => ({ status: status.value }) })
    status.value = 'issued'
    await nextTick()
    expect(replace.mock.calls.at(-1)?.[0].query).toEqual({ q: 'abc', building_id: 'b-1', status: 'issued' })
  })
})
```

`tests/composables/operations-report-deep-link.test.ts` (same stubbing style as `operations-report-scope.test.ts`):

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { hasCapability } from '../../app/utils/constants/permissions'

const buildingsData = ref<{ data: unknown[] } | null>(null)
const role = ref<'admin' | 'owner'>('owner')

beforeEach(() => {
  vi.resetModules()
  role.value = 'owner'
  buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }, { id: 'b-2', name: 'B', isQa: false }] }
})

async function setup(initial: Record<string, unknown>) {
  const vue = await import('vue')
  vi.stubGlobal('ref', vue.ref)
  vi.stubGlobal('computed', vue.computed)
  vi.stubGlobal('watch', vue.watch)
  vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
  vi.stubGlobal('useFetch', (url: string) => url === '/api/buildings'
    ? { data: buildingsData }
    : { data: ref(null), status: ref('idle'), error: ref(null), refresh: vi.fn() })
  const { useOperationsReport } = await import('../../app/composables/operations-report/useOperationsReport')
  return useOperationsReport(initial)
}

describe('useOperationsReport deep link', () => {
  it('opens the linked building and period', async () => {
    const state = await setup({ buildingId: 'b-2', periodYear: 2026, periodMonth: 3 })
    expect(state.buildingId.value).toBe('b-2')
    expect(state.periodYear.value).toBe(2026)
    expect(state.periodMonth.value).toBe(3)
  })

  it('falls back when the linked building is out of scope', async () => {
    const state = await setup({ buildingId: 'not-mine' })
    expect(state.buildingId.value).toBe('b-1')
  })

  it('ignores data_scope without reporting.qa-scope', async () => {
    const state = await setup({ dataScope: 'qa' })
    expect(state.dataScope.value).toBe('real')
    role.value = 'admin'
    const admin = await setup({ dataScope: 'all' })
    expect(admin.dataScope.value).toBe('all')
  })
})
```

**Step 2:** Run `npx vitest run tests/composables/route-context-sync.test.ts tests/composables/operations-report-deep-link.test.ts`. Expected: FAIL.

**Step 3: Implement.**

`app/composables/useRouteContextSync.ts`:

```ts
import type { Ref } from 'vue'
import type { DataScope } from '~/utils/constants/data-scope'
import { isSameQuery, mergeContextQuery } from '~/utils/routes/context'

interface RouteContextRefs {
  buildingId: Ref<string | null | undefined>
  periodYear?: Ref<number | null | undefined>
  periodMonth?: Ref<number | null | undefined>
  dataScope?: Ref<DataScope>
  extra?: () => Record<string, string | undefined>
}

/** Mirrors page context into the URL so reload, Back and shared links reopen the same view. */
export function useRouteContextSync(refs: RouteContextRefs): void {
  const route = useRoute()
  const router = useRouter()
  watch(
    () => [refs.buildingId.value, refs.periodYear?.value, refs.periodMonth?.value, refs.dataScope?.value, refs.extra?.()],
    () => {
      if (import.meta.server) return
      const next = mergeContextQuery(route.query, {
        buildingId: refs.buildingId.value,
        periodYear: refs.periodYear?.value,
        periodMonth: refs.periodMonth?.value,
        dataScope: refs.dataScope?.value,
      }, refs.extra?.() ?? {})
      if (isSameQuery(next, route.query as Record<string, unknown>)) return
      void router.replace({ query: next, hash: route.hash })
    },
    { deep: true },
  )
}
```

`useOperationsReport(initial: RouteContext = {})`: move `const authStore = useAuthStore()` above the refs, then

```ts
const buildingId = ref<string | null>(initial.buildingId ?? null)
const periodYear = ref(initial.periodYear ?? now.year)
const periodMonth = ref(initial.periodYear && initial.periodMonth ? initial.periodMonth : now.month)
// A shared admin link must not make a non-admin request a scope the server rejects (D-12).
const dataScope = ref<DataScope>(authStore.can('reporting.qa-scope') ? (initial.dataScope ?? 'real') : 'real')
```

Operations report page: `const route = useRoute()`, call `useOperationsReport(readRouteContext(route.query))`, then after the destructuring `useRouteContextSync({ buildingId, periodYear, periodMonth, dataScope })`. `normalizeSelection` keeps clamping a linked month earlier than the building start.

Billing periods page: replace lines 38-40 with

```ts
const initialContext = readRouteContext(route.query)
const initialStatus = typeof route.query.status === 'string' ? route.query.status : undefined
```

pass `building_id: initialContext.buildingId ?? undefined`, `period_year: initialContext.periodYear ?? initialYear`, and after `useBillingPeriodList`:

```ts
useRouteContextSync({
  buildingId: toRef(filters, 'building_id'),
  periodYear: toRef(filters, 'period_year'),
  extra: () => ({ status: filters.status ?? undefined }),
})
```

**Step 4:** Run `npx vitest run tests/composables/route-context-sync.test.ts tests/composables/operations-report-deep-link.test.ts tests/composables/operations-report-scope.test.ts tests/utils/route-context.test.ts`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `feat(routes): operations report and billing periods restore context from the URL (P08-2)` with the trailer.

---

### Task 3: Database — accent-insensitive scoped search RPC (P08-3, D-10, R5; migration 1 of 3)

**Files:**
- Create: `supabase/migrations/20261212080000_global_search_unaccent.sql`
- Create: `supabase/tests/p08-3-global-search.sql`
- Create: `tests/server/search/search-migration.test.ts`

**Interfaces:**
- Consumes: the `unaccent` extension (installed in schema `public`, verified 2026-12-04), `public.buildings`, `public.rooms`, `public.tenants`, and the existing `security_invoker` views `public.contract_browse_rows` and `public.invoice_browse_rows` (the same sources the contract and invoice lists read).
- Produces (both `language sql stable security invoker set search_path = ''`; `revoke all … from public, anon, authenticated`; `grant execute … to service_role`):
  - `public.search_fold(p_value text) returns text` — `lower(public.unaccent('public.unaccent'::regdictionary, coalesce(p_value, '')))`. The two-argument form names the dictionary; the one-argument form looks it up through `search_path`, which is empty here and would fail.
  - `public.search_core_entities(p_term text, p_types text[], p_building_ids uuid[], p_tenant_ids uuid[], p_full_tenant_ids uuid[], p_limit integer) returns jsonb` — keys `building`, `room`, `tenant`, `contract`, `invoice`, each an array (possibly empty) of at most `p_limit` (clamped 1–11) rows:
    - `building`: `id, slug, name, address, is_qa` — `id = any(p_building_ids)`; matches name, address, code.
    - `room`: `id, code, room_number, floor, building_id, building_name` — `building_id = any(p_building_ids)`, `status <> 'archived'`; matches room number, code.
    - `tenant`: `id, code, full_name` only — `id = any(p_tenant_ids)`, `status <> 'archived'`; matches name, code, phone; email and ID number **only** when `id = any(p_full_tenant_ids)`.
    - `contract`: `id, contract_code, tenant_name, room_number, building_name` from `contract_browse_rows` — `building_id = any(p_building_ids)`; matches contract code, tenant name, room number.
    - `invoice`: `id, invoice_code, period_year, period_month, room_number, tenant_name` from `invoice_browse_rows` — `building_id = any(p_building_ids)`; matches invoice code only.
  - Scope rules: a type not in `p_types`, a `null` or empty id array, or a folded term shorter than 2 characters yields `[]` for that key. Matching uses `position(term in public.search_fold(column)) > 0`, so `%`, `_` and `\` in the term are literal. The function never widens: it can only narrow the ids the service passes.

**Step 1: Write the failing structure test** `tests/server/search/search-migration.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212080000_global_search_unaccent.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p08-3-global-search.sql'), 'utf8').toLowerCase()

describe('global search migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds two read-only, hardened, service-role-only functions', () => {
    expect(raw.match(/create function public\./g)).toHaveLength(2)
    expect(raw).not.toContain('create or replace')
    expect(raw.match(/language sql stable security invoker set search_path = ''/g)).toHaveLength(2)
    for (const signature of ['public.search_fold(text)', 'public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer)']) {
      expect(raw).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
      expect(raw).toContain(`grant execute on function ${signature} to service_role;`)
    }
  })

  it('folds with the schema-qualified dictionary and never uses like patterns', () => {
    expect(raw).toContain("public.unaccent('public.unaccent'::regdictionary, coalesce(p_value, ''))")
    expect(raw).not.toMatch(/\bi?like\b/)
  })

  it('scopes every entity by the ids it receives and gates email/id by full access', () => {
    expect(raw).toContain('b.id = any(p_building_ids)')
    expect(raw.match(/building_id = any\(p_building_ids\)/g)?.length).toBeGreaterThanOrEqual(3)
    expect(raw).toContain('t.id = any(p_tenant_ids)')
    expect(raw).toContain('t.id = any(p_full_tenant_ids)')
    expect(raw).toContain('public.contract_browse_rows')
    expect(raw).toContain('public.invoice_browse_rows')
  })

  it('changes no data or existing object', () => {
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop ', 'alter table', 'create extension']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with a negative control', () => {
    expect(fixture).toContain('negative control')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
```

**Step 2:** Run `npx vitest run tests/server/search/search-migration.test.ts`. Expected: FAIL.

**Step 3: Write the migration** `supabase/migrations/20261212080000_global_search_unaccent.sql`:

```sql
-- P08-3 (D-10, owner ruling R5): accent-insensitive scoped search for the header search box.
-- Additive: two new read-only functions; no table, index, policy, extension or data change.
-- The service resolves capability, visible building scope and tenant access level first and passes
-- explicit id arrays. A null or empty array returns nothing for that entity, so scope can only narrow.
begin;
set local lock_timeout = '5s';

create function public.search_fold(p_value text) returns text
language sql stable security invoker set search_path = ''
as $$
  -- Two-argument form: the one-argument form resolves the dictionary through search_path (empty here).
  select lower(public.unaccent('public.unaccent'::regdictionary, coalesce(p_value, '')))
$$;

create function public.search_core_entities(
  p_term text,
  p_types text[],
  p_building_ids uuid[],
  p_tenant_ids uuid[],
  p_full_tenant_ids uuid[],
  p_limit integer
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select public.search_fold(btrim(p_term)) as term, least(greatest(coalesce(p_limit, 6), 1), 11) as lim
  ),
  ok as (select term, lim from q where length(term) >= 2)
  select jsonb_build_object(
    'building', (select coalesce(jsonb_agg(to_jsonb(r) order by r.name), '[]'::jsonb) from (
      select b.id, b.slug, b.name, b.address, b.is_qa
      from public.buildings b, ok
      where 'building' = any(p_types) and b.id = any(p_building_ids)
        and (position(ok.term in public.search_fold(b.name)) > 0
          or position(ok.term in public.search_fold(b.address)) > 0
          or position(ok.term in public.search_fold(b.code)) > 0)
      order by b.name
      limit (select lim from ok)) r),
    'room', (select coalesce(jsonb_agg(to_jsonb(r) order by r.building_name, r.room_number), '[]'::jsonb) from (
      select rm.id, rm.code, rm.room_number, rm.floor, rm.building_id, b.name as building_name
      from public.rooms rm
      join public.buildings b on b.id = rm.building_id, ok
      where 'room' = any(p_types) and rm.building_id = any(p_building_ids) and rm.status <> 'archived'
        and (position(ok.term in public.search_fold(rm.room_number)) > 0
          or position(ok.term in public.search_fold(rm.code)) > 0)
      order by b.name, rm.room_number
      limit (select lim from ok)) r),
    'tenant', (select coalesce(jsonb_agg(to_jsonb(r) order by r.full_name), '[]'::jsonb) from (
      select t.id, t.code, t.full_name
      from public.tenants t, ok
      where 'tenant' = any(p_types) and t.id = any(p_tenant_ids) and t.status <> 'archived'
        and (position(ok.term in public.search_fold(t.full_name)) > 0
          or position(ok.term in public.search_fold(t.code)) > 0
          or position(ok.term in public.search_fold(t.phone)) > 0
          or (t.id = any(p_full_tenant_ids)
            and (position(ok.term in public.search_fold(t.email)) > 0
              or position(ok.term in public.search_fold(t.id_number)) > 0)))
      order by t.full_name
      limit (select lim from ok)) r),
    'contract', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from (
      select c.id, c.contract_code, c.tenant_name, c.room_number, c.building_name, c.created_at
      from public.contract_browse_rows c, ok
      where 'contract' = any(p_types) and c.building_id = any(p_building_ids)
        and (position(ok.term in public.search_fold(c.contract_code)) > 0
          or position(ok.term in public.search_fold(c.tenant_name)) > 0
          or position(ok.term in public.search_fold(c.room_number)) > 0)
      order by c.created_at desc
      limit (select lim from ok)) r),
    'invoice', (select coalesce(jsonb_agg(to_jsonb(r) order by r.period_year desc, r.period_month desc, r.invoice_code), '[]'::jsonb) from (
      select i.id, i.invoice_code, i.period_year, i.period_month, i.room_number, i.tenant_name
      from public.invoice_browse_rows i, ok
      where 'invoice' = any(p_types) and i.building_id = any(p_building_ids)
        and position(ok.term in public.search_fold(i.invoice_code)) > 0
      order by i.period_year desc, i.period_month desc, i.invoice_code
      limit (select lim from ok)) r)
  )
$$;

revoke all on function public.search_fold(text) from public, anon, authenticated;
grant execute on function public.search_fold(text) to service_role;
revoke all on function public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer) from public, anon, authenticated;
grant execute on function public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer) to service_role;

commit;
```

Performance (ZS-08): sequential scans over 4 buildings, 43 rooms, 64 tenants, 46 contracts and 440 invoices; no index in this wave. The controller records `explain analyze` timing for one query in the verification record; an expression index is a follow-up only if P95 exceeds 500 ms.

**Step 4: Write the fixture** `supabase/tests/p08-3-global-search.sql`:

```sql
-- P08-3 search fixture (D-10, R5). Run in ONE transaction after the body of
-- 20261212080000_global_search_unaccent.sql (without its begin/commit); this file ends with ROLLBACK.
-- All rows are fictional and created here; no existing row is read or modified.
-- Negative control: run this file once WITHOUT the migration body. It must fail at CHECK 1 with
-- `function public.search_fold(text) does not exist`. CHECKs 3, 4, 5 and 6 contain inline
-- expected-empty assertions that would fail if scope or access gating were widened.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  t2 uuid := gen_random_uuid();
  all_types text[] := array['building', 'room', 'tenant', 'contract', 'invoice'];
  j jsonb;
begin
  -- CHECK 1: folding removes Vietnamese diacritics, including đ/Đ, and lowercases.
  if public.search_fold('Nguyễn Văn Đông') <> 'nguyen van dong' then
    raise exception 'CHECK 1 FAILED: %', public.search_fold('Nguyễn Văn Đông');
  end if;
  raise notice 'CHECK 1 ok';

  insert into public.buildings(id, name, address, code, slug) values
    (b, 'Tòa Ánh Dương P083', 'Số 1 Đường Giả Lập', 'p083-' || b::text, 'p083-' || b::text),
    (b2, 'Tòa Ánh Dương P083 khác', 'Fixture', 'p083-' || b2::text, 'p083-' || b2::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values (r, b, 'P083-101', 'p083-' || r::text, 'p083-' || r::text);
  insert into public.tenants(id, full_name, phone, code, email, id_number) values
    (t, 'Nguyễn Thị Hằng P083', '0999083001', 'p083-' || t::text, 'hang.p083@example.test', 'P083ID0001'),
    (t2, 'Nguyễn Thị Hằng P083 khác', '0999083002', 'p083-' || t2::text, null, null);

  -- CHECK 2: accent-less input finds accented rows in scope.
  j := public.search_core_entities('anh duong p083', all_types, array[b], array[t], array[]::uuid[], 6);
  if jsonb_array_length(j->'building') <> 1 or j->'building'->0->>'id' <> b::text then raise exception 'CHECK 2 FAILED: %', j->'building'; end if;
  j := public.search_core_entities('nguyen thi hang p083', all_types, array[b], array[t], array[]::uuid[], 6);
  if jsonb_array_length(j->'tenant') <> 1 or (j->'tenant'->0) ?| array['phone', 'email', 'id_number'] then
    raise exception 'CHECK 2 FAILED: %', j->'tenant';
  end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3 (negative): rows outside the passed ids never appear; null/empty arrays return nothing.
  j := public.search_core_entities('anh duong p083', all_types, array[b], array[t], array[]::uuid[], 6);
  if j->'building' @> jsonb_build_array(jsonb_build_object('id', b2)) then raise exception 'CHECK 3 FAILED: foreign building returned'; end if;
  j := public.search_core_entities('nguyen thi hang p083', all_types, array[b], array[t], array[]::uuid[], 6);
  if j->'tenant' @> jsonb_build_array(jsonb_build_object('id', t2)) then raise exception 'CHECK 3 FAILED: foreign tenant returned'; end if;
  j := public.search_core_entities('p083', all_types, null, null, null, 6);
  if j <> jsonb_build_object('building', '[]'::jsonb, 'room', '[]'::jsonb, 'tenant', '[]'::jsonb, 'contract', '[]'::jsonb, 'invoice', '[]'::jsonb) then
    raise exception 'CHECK 3 FAILED: null scope returned rows: %', j;
  end if;
  raise notice 'CHECK 3 ok';

  -- CHECK 4 (negative): email and ID number match only for full-access tenants; phone always matches.
  j := public.search_core_entities('hang.p083@example', all_types, array[b], array[t], array[]::uuid[], 6);
  if jsonb_array_length(j->'tenant') <> 0 then raise exception 'CHECK 4 FAILED: email matched for basic access'; end if;
  j := public.search_core_entities('p083id0001', all_types, array[b], array[t], array[t], 6);
  if jsonb_array_length(j->'tenant') <> 1 then raise exception 'CHECK 4 FAILED: ID number not matched for full access'; end if;
  j := public.search_core_entities('0999083001', all_types, array[b], array[t], array[]::uuid[], 6);
  if jsonb_array_length(j->'tenant') <> 1 then raise exception 'CHECK 4 FAILED: phone not matched'; end if;
  raise notice 'CHECK 4 ok';

  -- CHECK 5 (negative): a type not requested stays empty even when it would match.
  j := public.search_core_entities('p083-101', array['building'], array[b], array[t], array[]::uuid[], 6);
  if jsonb_array_length(j->'room') <> 0 then raise exception 'CHECK 5 FAILED: unrequested rooms returned'; end if;
  raise notice 'CHECK 5 ok';

  -- CHECK 6 (negative): wildcards are literal, short terms return nothing, the limit is clamped to 11.
  j := public.search_core_entities('%%', all_types, array[b, b2], array[t, t2], array[t, t2], 6);
  if jsonb_array_length(j->'building') + jsonb_array_length(j->'tenant') <> 0 then raise exception 'CHECK 6 FAILED: wildcard matched'; end if;
  j := public.search_core_entities('ồ', all_types, array[b, b2], array[t, t2], array[]::uuid[], 6);
  if jsonb_array_length(j->'building') <> 0 then raise exception 'CHECK 6 FAILED: one-character term matched'; end if;
  j := public.search_core_entities('anh duong p083', all_types, array[b, b2], array[]::uuid[], array[]::uuid[], 1);
  if jsonb_array_length(j->'building') <> 1 then raise exception 'CHECK 6 FAILED: limit ignored'; end if;
  raise notice 'CHECK 6 ok';
end $$;
rollback;
```

If an insert needs another non-null column, add a fictional value; never change a CHECK expectation.

**Step 5:** Run `npx vitest run tests/server/search/search-migration.test.ts`. Expected: PASS.

**Step 6:** Commit `feat(db): accent-insensitive scoped search RPC and rollback fixture (P08-3)` with the trailer. **Do not apply** — the controller applies it after owner approval (Controller-only steps).

---

### Task 3a: Scoped search API over the search RPC (P08-3, D-10)

**Files:**
- Create: `app/utils/constants/search.ts`, `app/utils/validators/search.ts`, `app/types/search.ts`, `app/utils/mappers/search.ts`, `server/repositories/search.ts`, `server/services/search/index.ts`, `server/api/search/index.get.ts`
- Modify: `app/utils/routes/context.ts` (add `searchMorePath` — **only after Task 1 has landed**; append, do not touch Task 1's exports), `server/repositories/tenants/index.ts` (extract `resolveScopedTenantIds` from `findAll` lines 372-387 and add `findAllActiveIds`), `server/services/tenants/index.ts` (extract the list scope into `resolveTenantScope`, used by `list` and the new `searchScope`)
- Test: `tests/server/search/service.test.ts`, `tests/server/search/repository.test.ts`, `tests/server/tenants/search-scope.test.ts`, `tests/utils/search-mappers.test.ts`; unchanged and green: `tests/server/tenants/**`, `tests/server/tenants.api.test.ts`

**Interfaces:**
- Consumes: Task 3 RPC; `getVisibleBuildingIds`, `BuildingVisibilityRepository.findVisibleIds` (`server/repositories/buildings/visibility.ts`, already used by `server/utils/scope.ts` for the unscoped-admin case), `TenantAuthorizationService.resolveAccessMany`, route builders from Task 1 and `operational.ts`.
- Produces:
  - Constants/validator/types exactly as before: `SEARCH_ENTITY_TYPES`, `SearchEntityType`, `SEARCH_GROUP_LABELS`, `SEARCH_CAPABILITY`, `SEARCH_MIN_LENGTH = 2`, `globalSearchQuerySchema` (`q` 2–100, `limit` 1–10 default 5), `GlobalSearchItem`, `GlobalSearchGroup` (`type, label, items, hasMore, moreHref`), `GlobalSearchResponse` (`query, groups, partial`).
  - Row types `SearchBuildingRow`, `SearchRoomRow`, `SearchTenantRow`, `SearchContractRow`, `SearchInvoiceRow`, `SearchRpcResult` (in `app/utils/mappers/search.ts`) and mappers `buildingSearchItem`, `roomSearchItem`, `tenantSearchItem`, `contractSearchItem`, `invoiceSearchItem` taking those rows.
  - `SearchRepository.searchCoreEntities(event, args: { term: string, types: SearchEntityType[], buildingIds: string[], tenantIds: string[], fullTenantIds: string[], limit: number }): Promise<SearchRpcResult>` — calls `search_core_entities` through a typed local client; DB errors → `throwDbError`.
  - `TenantService.searchScope(event, user): Promise<{ tenantIds: string[], fullTenantIds: string[] }>` — the exact tenant set `TenantService.list` would show without a building filter (same include rules, same owner `active_scope_only`), minus `level === 'none'`; `fullTenantIds` = ids whose access level is `full` (admin: all).
  - `GlobalSearchService.search(event, user, input): Promise<GlobalSearchResponse>`, `normalizeSearchTerm(raw)` (collapses whitespace, trims; wildcards no longer need stripping because the RPC uses `position`, but `,()` stay stripped for log-safety), `GET /api/search`.
  - `searchMorePath(type, term): string | null` in `app/utils/routes/context.ts`.

**Step 1: Write the failing tests.**

`tests/server/search/service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { can } from '../../../server/utils/permissions'

const m = vi.hoisted(() => ({ visible: vi.fn(), allVisible: vi.fn(), tenantScope: vi.fn(), rpc: vi.fn() }))
vi.mock('../../../server/utils/scope', () => ({ getVisibleBuildingIds: m.visible }))
vi.mock('../../../server/repositories/buildings/visibility', () => ({ BuildingVisibilityRepository: { findVisibleIds: m.allVisible } }))
vi.mock('../../../server/services/tenants', () => ({ TenantService: { searchScope: m.tenantScope } }))
vi.mock('../../../server/repositories/search', () => ({ SearchRepository: { searchCoreEntities: m.rpc } }))

const event = { context: {} } as never
const admin = { id: 'a-1', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const tenantUser = { id: 't-1', app_metadata: { role: 'tenant' } } as AuthUser
const empty = { building: [], room: [], tenant: [], contract: [], invoice: [] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', can)
  m.visible.mockResolvedValue(['b-1'])
  m.allVisible.mockResolvedValue(['b-1', 'b-2'])
  m.tenantScope.mockResolvedValue({ tenantIds: ['tn-1'], fullTenantIds: [] })
  m.rpc.mockResolvedValue({
    ...empty,
    room: [{ id: 'r-1', code: 'toa-a101', room_number: '101', floor: 1, building_id: 'b-1', building_name: 'Tòa A' }],
    tenant: [{ id: 'tn-1', code: 'nva-2026-0001', full_name: 'Nguyễn Văn A' }],
  })
})

const load = async () => (await import('../../../server/services/search')).GlobalSearchService

describe('GlobalSearchService', () => {
  it('passes the resolved scope, the capability-filtered types and limit + 1 to the RPC', async () => {
    const service = await load()
    await service.search(event, owner, { q: '  nguyen  van ', limit: 5 })
    expect(m.rpc).toHaveBeenCalledWith(event, {
      term: 'nguyen van', types: ['building', 'room', 'tenant', 'contract', 'invoice'],
      buildingIds: ['b-1'], tenantIds: ['tn-1'], fullTenantIds: [], limit: 6,
    })
  })

  it('turns the unscoped admin null into the explicit visible id list, never null', async () => {
    m.visible.mockResolvedValue(null)
    const service = await load()
    await service.search(event, admin, { q: 'toa', limit: 5 })
    expect(m.rpc.mock.calls[0]![1].buildingIds).toEqual(['b-1', 'b-2'])
  })

  it('skips types without the capability and never resolves the tenant scope for them', async () => {
    vi.stubGlobal('can', (user: AuthUser, capability: string) => capability !== 'tenants.read' && can(user, capability))
    const service = await load()
    await service.search(event, owner, { q: 'toa', limit: 5 })
    expect(m.tenantScope).not.toHaveBeenCalled()
    expect(m.rpc.mock.calls[0]![1]).toMatchObject({ types: ['building', 'room', 'contract', 'invoice'], tenantIds: [], fullTenantIds: [] })
  })

  it('maps groups in a fixed order, tenant items carry name and code only', async () => {
    const service = await load()
    const result = await service.search(event, owner, { q: 'nguyen', limit: 5 })
    expect(result.groups.map(g => g.type)).toEqual(['room', 'tenant'])
    expect(result.groups[1]!.items).toEqual([{ type: 'tenant', id: 'tn-1', title: 'Nguyễn Văn A', subtitle: 'nva-2026-0001', href: '/dashboard/tenants/nva-2026-0001' }])
  })

  it('drops any tenant row outside the resolved tenant scope (defense in depth)', async () => {
    m.rpc.mockResolvedValue({ ...empty, tenant: [{ id: 'tn-9', code: 'x', full_name: 'Ngoài phạm vi' }] })
    const service = await load()
    expect((await service.search(event, owner, { q: 'ngoai', limit: 5 })).groups).toEqual([])
  })

  it('reports hasMore from the extra row and links to the filtered list', async () => {
    m.rpc.mockResolvedValue({ ...empty, room: Array.from({ length: 3 }, (_, i) => ({ id: `r-${i}`, code: `c-${i}`, room_number: `10${i}`, floor: 1, building_id: 'b-1', building_name: 'Tòa A' })) })
    const service = await load()
    const room = (await service.search(event, owner, { q: '10', limit: 2 })).groups[0]!
    expect(room.items).toHaveLength(2)
    expect(room).toMatchObject({ hasMore: true, moreHref: '/dashboard/rooms?q=10' })
  })

  it('rejects callers without dashboard access before any read', async () => {
    const service = await load()
    await expect(service.search(event, tenantUser, { q: 'toa', limit: 5 })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.visible).not.toHaveBeenCalled()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('returns nothing without a building or for a term that is too short', async () => {
    m.visible.mockResolvedValue([])
    const service = await load()
    expect((await service.search(event, owner, { q: 'toa', limit: 5 })).groups).toEqual([])
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
```

`tests/server/search/repository.test.ts` — mock `../../../server/utils/db` with `rpc`; assert `searchCoreEntities` calls `rpc('search_core_entities', { p_term, p_types, p_building_ids, p_tenant_ids, p_full_tenant_ids, p_limit })` with the exact args, returns `data`, and maps `{ error }` to a 500 without echoing the error text.

`tests/server/tenants/search-scope.test.ts` — with the tenant repository and `TenantAuthorizationService.resolveAccessMany` mocked:
- owner: `tenantIds` equals the ids `TenantService.list` would pass to the repository (building tenants ∪ created-never-contracted, filtered by active scope) minus `level: 'none'`; `fullTenantIds` only the `full` ones;
- admin with `getVisibleBuildingIds` → `null`: `tenantIds` = `TenantRepository.findAllActiveIds` and `fullTenantIds` the same list;
- a scoped user with no buildings: both empty, and `resolveAccessMany` is not called;
- `TenantService.list` still calls the repository with the same `building_id`, `buildingIds`, `include_ids`, `sensitive_search_ids` and `active_scope_only` as before the refactor (pin one owner and one admin case).

`tests/utils/search-mappers.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { buildingSearchItem, contractSearchItem, invoiceSearchItem, roomSearchItem } from '../../app/utils/mappers/search'
import { searchMorePath } from '../../app/utils/routes/context'

describe('search mappers', () => {
  it('labels QA buildings and links by slug', () => {
    expect(buildingSearchItem({ id: 'b-1', slug: 'toa-qa', name: 'Tòa B', address: '', is_qa: true }))
      .toEqual({ type: 'building', id: 'b-1', title: 'Tòa B · QA', subtitle: null, href: '/dashboard/buildings/toa-qa' })
  })

  it('describes rooms, contracts and invoices', () => {
    expect(roomSearchItem({ id: 'r-1', code: 'toa-a101', room_number: '101', floor: 1, building_id: 'b-1', building_name: 'Tòa A' }))
      .toEqual({ type: 'room', id: 'r-1', title: 'Phòng 101', subtitle: 'Tòa A · Tầng 1', href: '/dashboard/rooms/toa-a101' })
    expect(contractSearchItem({ id: 'c-1', contract_code: 'hd-zh-2026-0001', tenant_name: 'Khách Giả Lập', room_number: '101', building_name: 'Tòa A' }))
      .toEqual({ type: 'contract', id: 'c-1', title: 'hd-zh-2026-0001', subtitle: 'Khách Giả Lập · Phòng 101 · Tòa A', href: '/dashboard/contracts/hd-zh-2026-0001' })
    expect(invoiceSearchItem({ id: 'i-1', invoice_code: 'hd-zh-2026-11-0001', period_year: 2026, period_month: 11, room_number: '101', tenant_name: 'Khách Giả Lập' }))
      .toEqual({ type: 'invoice', id: 'i-1', title: 'hd-zh-2026-11-0001', subtitle: 'Tháng 11/2026 · Phòng 101 · Khách Giả Lập', href: '/dashboard/billing/invoices/hd-zh-2026-11-0001' })
  })

  it('links "see all" to the filtered list, except invoices', () => {
    expect(searchMorePath('room', 'a 1')).toBe('/dashboard/rooms?q=a+1')
    expect(searchMorePath('invoice', 'x')).toBeNull()
  })
})
```

**Step 2:** Run `npx vitest run tests/server/search tests/server/tenants/search-scope.test.ts tests/utils/search-mappers.test.ts`. Expected: FAIL (the migration test from Task 3 passes).

**Step 3: Implement.**

- `app/utils/constants/search.ts`, `app/utils/validators/search.ts`, `app/types/search.ts`: as listed in **Interfaces** (labels: "Tòa nhà", "Phòng", "Khách thuê", "Hợp đồng", "Hóa đơn"; capabilities `buildings.read`, `rooms.read`, `tenants.read`, `contracts.read`, `billing.read`; messages "Nhập ít nhất 2 ký tự", "Từ khóa tối đa 100 ký tự").
- `app/utils/mappers/search.ts`: row interfaces mirroring the Task 3 keys; mappers as in the test (`buildingOptionLabel({ name, isQa: is_qa })`, `buildingPath({ id, slug })`, `roomPath({ id, code })`, `tenantPath({ code })`, `contractPath({ id, contractCode })`, `invoicePath({ id, invoiceCode })`; subtitles joined with ` · `, empty → `null`). Tenant mapper takes `{ id, code, full_name }` only — the type itself has no phone/email/ID fields.
- `searchMorePath` (append to `context.ts` after Task 1 lands): building `/dashboard/buildings`, room `/dashboard/rooms`, tenant `/dashboard/tenants`, contract `/dashboard/contracts`, built with `withQuery(path, { q: term })`; invoice → `null`.
- `server/repositories/search.ts`: typed local client (`Functions: { search_core_entities: { Args: { p_term: string, p_types: string[], p_building_ids: string[], p_tenant_ids: string[], p_full_tenant_ids: string[], p_limit: number }, Returns: SearchRpcResult } }`), `if (error) throwDbError(error, 'search.coreEntities')`.
- Tenant scope refactor: move the block at `server/repositories/tenants/index.ts:372-387` into `export async function resolveScopedTenantIds(event, { buildingIds, includeIds, activeScopeOnly }): Promise<string[]>` and call it from `findAll` (behavior identical). Add `TenantRepository.findAllActiveIds(event)` (`select('id').neq('status', 'archived')`). In `TenantService`, extract the `buildingIds` / `includeIds` / `active_scope_only` computation of `list` into `resolveTenantScope(event, user)` and use it in both `list` and:

```ts
async searchScope(event: H3Event, user: AuthUser): Promise<{ tenantIds: string[], fullTenantIds: string[] }> {
  requireCapability(user, 'tenants.read', 'Không có quyền xem danh sách khách thuê')
  const scope = await resolveTenantScope(event, user)
  const candidates = scope.buildingIds === null
    ? await TenantRepository.findAllActiveIds(event)
    : await TenantRepository.resolveScopedTenantIds(event, { buildingIds: scope.buildingIds, includeIds: scope.includeIds, activeScopeOnly: scope.activeScopeOnly })
  if (candidates.length === 0) return { tenantIds: [], fullTenantIds: [] }
  if (user.app_metadata.role === 'admin') return { tenantIds: candidates, fullTenantIds: candidates }
  const contexts = await TenantAuthorizationService.resolveAccessMany(event, user, candidates)
  const visible = candidates.filter(id => (contexts.get(id)?.level ?? 'none') !== 'none')
  return { tenantIds: visible, fullTenantIds: visible.filter(id => contexts.get(id)?.level === 'full') }
},
```

- `server/services/search/index.ts`:

```ts
export function normalizeSearchTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim()
}

export const GlobalSearchService = {
  async search(event: H3Event, user: AuthUser, input: GlobalSearchQuery): Promise<GlobalSearchResponse> {
    requireCapability(user, 'dashboard.read', 'Không có quyền tìm kiếm')
    const term = normalizeSearchTerm(input.q)
    const types = SEARCH_ENTITY_TYPES.filter(type => can(user, SEARCH_CAPABILITY[type]))
    if (term.length < SEARCH_MIN_LENGTH || types.length === 0) return { query: term, groups: [], partial: false }

    // Explicit ids only: the RPC treats null/empty as "nothing", so the admin's unscoped null becomes the visible list.
    const visible = await getVisibleBuildingIds(event, user)
    const buildingIds = visible ?? await BuildingVisibilityRepository.findVisibleIds(event)
    if (buildingIds.length === 0) return { query: term, groups: [], partial: false }
    const tenantScope = types.includes('tenant')
      ? await TenantService.searchScope(event, user)
      : { tenantIds: [], fullTenantIds: [] }

    const rows = await SearchRepository.searchCoreEntities(event, {
      term, types, buildingIds, tenantIds: tenantScope.tenantIds, fullTenantIds: tenantScope.fullTenantIds, limit: input.limit + 1,
    })
    const allowedTenants = new Set(tenantScope.tenantIds)
    const items: Record<SearchEntityType, GlobalSearchItem[]> = {
      building: rows.building.map(buildingSearchItem),
      room: rows.room.map(roomSearchItem),
      tenant: rows.tenant.filter(row => allowedTenants.has(row.id)).map(tenantSearchItem),
      contract: rows.contract.map(contractSearchItem),
      invoice: rows.invoice.map(invoiceSearchItem),
    }
    const groups = types.flatMap((type): GlobalSearchGroup[] => {
      const list = items[type]
      if (list.length === 0) return []
      const hasMore = list.length > input.limit
      return [{ type, label: SEARCH_GROUP_LABELS[type], items: list.slice(0, input.limit), hasMore, moreHref: hasMore ? searchMorePath(type, term) : null }]
    })
    return { query: term, groups, partial: false }
  },
}
```

(`partial` stays in the DTO for compatibility with Task 4; one RPC call either succeeds or throws.)
- `server/api/search/index.get.ts`: `requireAuth` → `parseQuery(event, globalSearchQuerySchema, 'Từ khóa tìm kiếm không hợp lệ')` → `{ data: await GlobalSearchService.search(event, user, input) }`.

**Step 4:** Run `npx vitest run tests/server/search tests/server/tenants tests/server/tenants.api.test.ts tests/utils/search-mappers.test.ts tests/utils/route-context.test.ts`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `feat(search): accent-insensitive scoped search API (P08-3)` with the trailer.

---

### Task 4: Header search palette (P08-3, UI)

**Files:**
- Create: `app/composables/useGlobalSearch.ts`, `app/components/app/AppGlobalSearch.vue`
- Modify: `app/components/app/AppHeader.vue` (render `<AppGlobalSearch v-if="canSearch" />` first inside `data-global-actions`)
- Test: `tests/composables/global-search.test.ts` (new), `tests/components/app/AppGlobalSearch.test.ts` (new)

**Interfaces:**
- Consumes: `GET /api/search` (Task 3a), `GlobalSearchResponse`, `SEARCH_MIN_LENGTH`, `createLatestGuard` (`~/utils/contracts/latest-guard`), `apiFetch`, `UiModal`, `IconSearch`, `IconBuilding`, `IconDoor`, `IconUser`, `IconDocumentText`, `IconReceipt`.
- Produces:
  - `useGlobalSearch(options?: { debounceMs?: number }) → { term: Ref<string>, result: Ref<GlobalSearchResponse | null>, status: Ref<'idle' | 'loading' | 'ready' | 'error'>, flatItems: ComputedRef<GlobalSearchItem[]>, reset(): void }` (debounce default 250 ms; a stale response never overwrites a newer one).
  - `<AppGlobalSearch />` (no props). Opens on click or `Ctrl/⌘ K`; arrow keys move the active option; Enter navigates; Escape closes (through `UiModal`).

**Step 1: Write the failing tests.**

`tests/composables/global-search.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const fetchMock = vi.fn()

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  fetchMock.mockReset()
  const vue = await import('vue')
  vi.stubGlobal('ref', vue.ref)
  vi.stubGlobal('computed', vue.computed)
  vi.stubGlobal('watch', vue.watch)
  vi.stubGlobal('apiFetch', fetchMock)
})

const group = (title: string) => ({ query: title, partial: false, groups: [{ type: 'room', label: 'Phòng', hasMore: false, moreHref: null, items: [{ type: 'room', id: title, title, subtitle: null, href: `/r/${title}` }] }] })

describe('useGlobalSearch', () => {
  it('waits for two characters and debounces', async () => {
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 250 })
    search.term.value = 'a'
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue({ data: group('ab') })
    search.term.value = 'ab'
    await nextTick()
    vi.advanceTimersByTime(249)
    expect(fetchMock).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await vi.runAllTimersAsync()
    expect(fetchMock).toHaveBeenCalledWith('/api/search', { query: { q: 'ab' } })
    expect(search.flatItems.value.map(item => item.id)).toEqual(['ab'])
    expect(search.status.value).toBe('ready')
  })

  it('drops a slower stale response', async () => {
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 0 })
    let resolveFirst!: (value: unknown) => void
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
    fetchMock.mockResolvedValueOnce({ data: group('abc') })
    search.term.value = 'ab'
    await vi.runAllTimersAsync()
    search.term.value = 'abc'
    await vi.runAllTimersAsync()
    resolveFirst({ data: group('ab') })
    await vi.runAllTimersAsync()
    expect(search.flatItems.value.map(item => item.id)).toEqual(['abc'])
  })

  it('shows an error state without throwing', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 0 })
    search.term.value = 'ab'
    await vi.runAllTimersAsync()
    expect(search.status.value).toBe('error')
    expect(search.result.value).toBeNull()
  })
})
```

`tests/components/app/AppGlobalSearch.test.ts` (auto-imported composables are globals in Vitest, see `tests/setup.ts:80-92`, so the composable is stubbed with `vi.stubGlobal`):

```ts
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import AppGlobalSearch from '~/components/app/AppGlobalSearch.vue'

const navigate = vi.fn()
const items = [
  { type: 'room', id: 'r-1', title: 'Phòng 101', subtitle: 'Tòa A', href: '/dashboard/rooms/toa-a101' },
  { type: 'tenant', id: 't-1', title: 'Khách Giả Lập', subtitle: 'kgl-2026-0001', href: '/dashboard/tenants/kgl-2026-0001' },
]
const groups = [
  { type: 'room', label: 'Phòng', hasMore: false, moreHref: null, items: [items[0]] },
  { type: 'tenant', label: 'Khách thuê', hasMore: true, moreHref: '/dashboard/tenants?q=kh', items: [items[1]] },
]
const state = {
  term: ref('kh'),
  status: ref<'idle' | 'loading' | 'ready' | 'error'>('ready'),
  result: ref<{ query: string, partial: boolean, groups: typeof groups } | null>(null),
  flatItems: computed(() => state.result.value?.groups.flatMap(group => group.items) ?? []),
  reset: vi.fn(),
}

const stubs = {
  UiModal: { props: ['open'], emits: ['close'], template: '<div v-if="open" role="dialog"><slot /></div>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconSearch: true, IconBuilding: true, IconDoor: true, IconUser: true, IconDocumentText: true, IconReceipt: true,
}

const mountSearch = () => mount(AppGlobalSearch, { global: { stubs }, attachTo: document.body })

beforeEach(() => {
  navigate.mockReset()
  state.status.value = 'ready'
  state.result.value = { query: 'kh', partial: false, groups }
  vi.stubGlobal('navigateTo', navigate)
  vi.stubGlobal('useGlobalSearch', () => state)
})

describe('AppGlobalSearch', () => {
  it('opens with Ctrl+K and lists grouped options in a combobox', async () => {
    const wrapper = mountSearch()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    await nextTick()
    const input = wrapper.get('input[role="combobox"]')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Khách thuê')
    expect(wrapper.get('a[href="/dashboard/tenants?q=kh"]').text()).toContain('Xem tất cả')
    wrapper.unmount()
  })

  it('moves the active option with arrows and navigates on Enter', async () => {
    const wrapper = mountSearch()
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    const input = wrapper.get('input[role="combobox"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe('global-search-option-1')
    await input.trigger('keydown', { key: 'Enter' })
    expect(navigate).toHaveBeenCalledWith('/dashboard/tenants/kgl-2026-0001')
    expect(state.reset).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    ['loading', null, 'Đang tìm…'],
    ['error', null, 'Không tìm được. Thử lại sau.'],
    ['ready', { query: 'kh', partial: false, groups: [] }, 'Không có kết quả. Thử từ khóa khác hoặc mã đầy đủ.'],
    ['ready', { query: 'kh', partial: true, groups }, 'Một số nhóm chưa tải được.'],
  ] as const)('renders the %s state', async (status, result, copy) => {
    state.status.value = status
    state.result.value = result as never
    const wrapper = mountSearch()
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    expect(wrapper.text()).toContain(copy)
    if (status !== 'ready') expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    wrapper.unmount()
  })
})
```

**Step 2:** Run `npx vitest run tests/composables/global-search.test.ts tests/components/app/AppGlobalSearch.test.ts`. Expected: FAIL.

**Step 3: Implement.**

`app/composables/useGlobalSearch.ts`:

```ts
import { useDebounceFn } from '@vueuse/core'
import type { ApiSuccess } from '~/types/api'
import type { GlobalSearchItem, GlobalSearchResponse } from '~/types/search'
import { SEARCH_MIN_LENGTH } from '~/utils/constants/search'
import { createLatestGuard } from '~/utils/contracts/latest-guard'

export function useGlobalSearch(options: { debounceMs?: number } = {}) {
  const term = ref('')
  const result = ref<GlobalSearchResponse | null>(null)
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const guard = createLatestGuard()

  async function run(value: string) {
    const isCurrent = guard()
    try {
      const res = await apiFetch<ApiSuccess<GlobalSearchResponse>>('/api/search', { query: { q: value } })
      if (!isCurrent()) return
      result.value = res.data
      status.value = 'ready'
    }
    catch {
      if (!isCurrent()) return
      result.value = null
      status.value = 'error'
    }
  }

  const debounced = useDebounceFn(run, options.debounceMs ?? 250)

  watch(term, (value) => {
    const trimmed = value.trim()
    if (trimmed.length < SEARCH_MIN_LENGTH) {
      guard()
      result.value = null
      status.value = 'idle'
      return
    }
    status.value = 'loading'
    void debounced(trimmed)
  })

  const flatItems = computed<GlobalSearchItem[]>(() => result.value?.groups.flatMap(group => group.items) ?? [])

  function reset() {
    guard()
    term.value = ''
    result.value = null
    status.value = 'idle'
  }

  return { term, result, status, flatItems, reset }
}
```

`app/components/app/AppGlobalSearch.vue` — structure (polish under the UI workflow; keep these semantics):
- Trigger: `UiButton variant="ghost" icon-only data-test="global-search-trigger"` with `IconSearch`, `aria-label="Tìm kiếm (Ctrl K)"`, `title` the same, sized like the theme toggle (`min-h-11 min-w-11 lg:min-h-9 lg:min-w-9`).
- `useEventListener(window, 'keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open.value = true } })` from `@vueuse/core`.
- `UiModal :open="open" aria-label="Tìm kiếm" size="lg" mobile-fullscreen @close="close"`; `close()` sets `open = false` and calls `reset()`.
- Input: native `<input v-model="term" type="search" role="combobox" data-autofocus aria-autocomplete="list" aria-controls="global-search-listbox" :aria-expanded="String(flatItems.length > 0)" :aria-activedescendant="activeIndex >= 0 ? \`global-search-option-${activeIndex}\` : undefined" placeholder="Tìm tòa nhà, phòng, khách thuê, hợp đồng, hóa đơn" @keydown="onKeydown">` with the same classes as `UiSearchInput`'s `normal` density (`UiSearchInput` cannot carry combobox ARIA or `data-autofocus` to its input).
- Listbox `ul#global-search-listbox role="listbox"`; one `li role="presentation"` heading per group (label + type icon) and one `NuxtLink role="option" :id="\`global-search-option-${index}\`" :aria-selected="index === activeIndex"` per item with title + subtitle (truncate, `min-h-11` touch target), and `Xem tất cả` (`NuxtLink :to="group.moreHref"`) when `hasMore`. `index` is the position in `flatItems`.
- `onKeydown`: `ArrowDown`/`ArrowUp` wrap through `flatItems`; `Enter` with an active item → `close()` then `navigateTo(item.href)`; reset `activeIndex` to `-1` whenever `result` changes. Clicking an option also closes.
- States: idle hint "Gõ ít nhất 2 ký tự, có dấu hoặc không dấu"; loading "Đang tìm…" (`aria-live="polite"`); error; empty "Không có kết quả. Thử từ khóa khác hoặc mã đầy đủ." (search is accent-insensitive, R5); partial notice (copy as in Step 1).
- `AppHeader.vue`: `const canSearch = computed(() => useAuthStore().can('dashboard.read'))`.

**Step 4:** Run `npx vitest run tests/composables/global-search.test.ts tests/components/app tests/layouts`. Expected: PASS. Run `npm run typecheck`. Then the UI polish pass (light + dark, 375 px / 768 px / 1280 px, keyboard only, reduced motion).

**Step 5:** Commit `feat(search): header search palette with keyboard navigation (P08-3)` with the trailer.

---

### Task 5: Setup readiness checks the contract DOCX template's building fields (deferred from Wave 4)

**Files:**
- Modify: `server/services/buildings/readiness.ts`, `server/services/buildings/contract-profile.ts:119-128`, `app/types/building-contract-profile.ts:27-33`, `app/utils/constants/readiness.ts`, `app/utils/building-setup-steps.ts:70-75`
- Test: `tests/server/buildings/readiness.test.ts` (extend; update the two fixtures), `tests/server/buildings/contract-profile-service.test.ts` (fixture only), `tests/utils/building-setup-steps.test.ts` (one case)

**Interfaces:**
- Consumes: `CONTRACT_TEMPLATES`, `DocRequiredField` (`server/assets/contract-templates/manifest.ts`), `BuildingInvoiceProfile` (`app/types/building-invoice-profile.ts`).
- Produces:
  - `computeBuildingReadiness(building: ReadinessBuilding, contractProfile: BuildingContractProfile | null, invoiceProfile: ReadinessInvoiceProfile | null): BuildingReadiness` — third parameter changes from `boolean` to the profile fields (`bankName`, `accountHolder`, `accountNumber`) or `null`; `ReadinessBuilding` adds `address`.
  - New `ReadinessCode` values (contract group only, R8): `'building.address' | 'invoice_profile.bank_name' | 'invoice_profile.account_holder' | 'invoice_profile.account_number'`.
  - `TEMPLATE_READINESS` (building-scoped template rules) and `TEMPLATE_RULES_OUTSIDE_BUILDING_READINESS` (rules covered by existing codes or by contract data), both exported for the coverage test.

**Step 1: Write the failing tests.** In `tests/server/buildings/readiness.test.ts`, add `address: '1 Đường Giả Lập'` to the `building` fixture, add `const invoice = { bankName: 'Ngân hàng Giả Lập', accountHolder: 'Chủ Tài Khoản Giả Lập', accountNumber: '0000000001' }`, and replace every third argument `true` with `invoice` and `false` with `null` (assertions unchanged). Then append:

```ts
import { CONTRACT_TEMPLATES } from '../../../server/assets/contract-templates/manifest'
import { TEMPLATE_READINESS, TEMPLATE_RULES_OUTSIDE_BUILDING_READINESS } from '../../../server/services/buildings/readiness'

describe('readiness follows the contract DOCX template (D-03)', () => {
  it('blocks the contract group on a blank building address', () => {
    const r = computeBuildingReadiness({ ...building, address: '  ' } as never, profile, invoice)
    expect(r.contract.missing).toEqual(['building.address'])
    expect(r.billing.ready).toBe(true)
  })

  it('reports each blank invoice bank field without touching billing readiness', () => {
    const r = computeBuildingReadiness(building as never, profile, { ...invoice, bankName: '', accountNumber: ' ' })
    expect(r.contract.missing).toEqual(['invoice_profile.bank_name', 'invoice_profile.account_number'])
    expect(r.billing.ready).toBe(true)
  })

  it('a missing profile still reports the single invoice_profile code', () => {
    const r = computeBuildingReadiness(building as never, profile, null)
    expect(r.contract.missing).toEqual(['invoice_profile'])
  })

  it('covers every rule the contract template declares', () => {
    const covered = new Set([...Object.keys(TEMPLATE_READINESS), ...TEMPLATE_RULES_OUTSIDE_BUILDING_READINESS])
    expect(CONTRACT_TEMPLATES['hop-dong-thue-phong'].requiredFields.filter(field => !covered.has(field))).toEqual([])
  })
})
```

Move the two new imports to the top of the file next to the existing ones (one `from 'vitest'` line only).

In `tests/server/buildings/contract-profile-service.test.ts` add `address: '1 Đường Giả Lập'` to `building` (line 22-25) and change line 51 to `findInvoiceProfile.mockResolvedValue({ building_id: 'b-1', bank_name: 'Ngân hàng Giả Lập', account_holder: 'Chủ Tài Khoản Giả Lập', account_number: '0000000001' })`, so "uses unmasked data even for managers" keeps asserting `ready: true` for a complete building.

In `tests/utils/building-setup-steps.test.ts` add:

```ts
it('routes the new template codes to their settings steps', () => {
  expect(stepForCode('building.address')).toBe('basics')
  expect(stepForCode('invoice_profile.bank_name')).toBe('invoice-profile')
})
```

(import `stepForCode` if the file does not already).

**Step 2:** Run `npx vitest run tests/server/buildings/readiness.test.ts tests/server/buildings/contract-profile-service.test.ts tests/utils/building-setup-steps.test.ts`. Expected: FAIL.

**Step 3: Implement** `server/services/buildings/readiness.ts`:

```ts
import type { Building } from '~/types/buildings'
import type { BuildingContractProfile, BuildingReadiness, ReadinessCode } from '~/types/building-contract-profile'
import type { BuildingInvoiceProfile } from '~/types/building-invoice-profile'
import { CONTRACT_TEMPLATES, type DocRequiredField } from '../../assets/contract-templates/manifest'

type ReadinessBuilding = Pick<Building,
  'address' | 'billingGenerationDay' | 'paymentDueDay' | 'electricityPricingType' | 'defaultElectricityRate' | 'waterPricingType' | 'defaultWaterRate'>
export type ReadinessInvoiceProfile = Pick<BuildingInvoiceProfile, 'bankName' | 'accountHolder' | 'accountNumber'>

// CONTRACT_FIELDS unchanged

const blank = (value: unknown) => value == null || String(value).trim() === ''

const INVOICE_BANK_FIELDS = [
  ['bankName', 'invoice_profile.bank_name'],
  ['accountHolder', 'invoice_profile.account_holder'],
  ['accountNumber', 'invoice_profile.account_number'],
] as const

/** Building-level DOCX rules (D-03): a building is never "ready" while its contract DOCX would still be rejected. */
export const TEMPLATE_READINESS: Partial<Record<DocRequiredField, (building: ReadinessBuilding, invoice: ReadinessInvoiceProfile | null) => ReadinessCode[]>> = {
  'building.address': building => (blank(building.address) ? ['building.address'] : []),
  'invoice_profile': (_building, invoice) => (invoice ? INVOICE_BANK_FIELDS.filter(([key]) => blank(invoice[key])).map(([, code]) => code) : []),
}

/** Declared rules already reported by CONTRACT_FIELDS / the schedule check, or that depend on the tenant, occupants or room. */
export const TEMPLATE_RULES_OUTSIDE_BUILDING_READINESS: readonly DocRequiredField[] = [
  'lessor.identity', 'billing.schedule', 'terms.notice_days', 'terms.deposit_refund_days', 'terms.renewal_months',
  'terms.extra_occupant_fee', 'terms.drilling_fee', 'terms.fingerprint_reset_fee',
  'tenant.identity', 'occupants.identity', 'room.number',
]

export function computeBuildingReadiness(
  building: ReadinessBuilding,
  contractProfile: BuildingContractProfile | null,
  invoiceProfile: ReadinessInvoiceProfile | null,
): BuildingReadiness {
  // … existing body, with `!hasInvoiceProfile` → `!invoiceProfile` …
  for (const field of CONTRACT_TEMPLATES['hop-dong-thue-phong'].requiredFields) {
    contract.push(...(TEMPLATE_READINESS[field]?.(building, invoiceProfile) ?? []))
  }
  return { contract: status(contract), billing: status(billing) }
}
```

`contract-profile.ts:127`:

```ts
const invoice = invoiceProfile
  ? { bankName: invoiceProfile.bank_name, accountHolder: invoiceProfile.account_holder, accountNumber: invoiceProfile.account_number }
  : null
return computeBuildingReadiness(building, row ? mapBuildingContractProfile(row) : null, invoice)
```

`app/types/building-contract-profile.ts`: extend `ReadinessCode` with the four codes. `app/utils/constants/readiness.ts`:

```ts
'building.address': { label: 'Địa chỉ tòa nhà', anchor: 'basics' },
'invoice_profile.bank_name': { label: 'Tên ngân hàng trên hồ sơ thanh toán', anchor: 'invoice-profile' },
'invoice_profile.account_holder': { label: 'Chủ tài khoản trên hồ sơ thanh toán', anchor: 'invoice-profile' },
'invoice_profile.account_number': { label: 'Số tài khoản trên hồ sơ thanh toán', anchor: 'invoice-profile' },
```

`stepForCode`: `if (code === 'invoice_profile' || code.startsWith('invoice_profile.')) return 'invoice-profile'` (`building.address` already falls through to `basics`).

**Step 4:** Run `npx vitest run tests/server/buildings tests/utils/building-setup-steps.test.ts tests/composables/useBuildingContractProfile.test.ts tests/composables/useBuildingSetupMode.test.ts tests/components/buildings`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `fix(buildings): setup readiness checks the contract DOCX building fields` with the trailer.

---

### Task 6: Database — profit-sharing schema (P06-3; wave migration 2 of 3)

**Files:**
- Create: `supabase/migrations/20261212090000_profit_sharing_schema.sql`
- Create: `supabase/tests/p06-3-profit-sharing-schema.sql`
- Create: `tests/server/profit-sharing/schema-migration.test.ts`

**Interfaces:**
- Consumes: `public.buildings`, `auth.users`, `public.audit_events_entity_type_check` (extended with the dynamic pattern from `20261118100000_operations_other_incomes.sql`).
- Produces six tables (columns exactly as in the SQL below): `building_profit_shareholders`, `building_profit_share_plans`, `building_profit_share_plan_lines`, `building_profit_allocations`, `building_profit_allocation_lines`, `building_profit_distributions`; audit entity types `building_profit_share_plan`, `building_profit_allocation`, `building_profit_distribution`. No function, no existing row or policy changes.

**Step 1: Write the failing structure test** (style of `tests/server/operations-report/finance-snapshot-migration.test.ts`):

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212090000_profit_sharing_schema.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-3-profit-sharing-schema.sql'), 'utf8').toLowerCase()
const TABLES = [
  'building_profit_shareholders', 'building_profit_share_plans', 'building_profit_share_plan_lines',
  'building_profit_allocations', 'building_profit_allocation_lines', 'building_profit_distributions',
]

describe('profit sharing schema migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('-- ')).toBe(true)
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('creates every table locked down to service-role reads', () => {
    for (const table of TABLES) {
      expect(raw).toContain(`create table public.${table} (`)
      expect(raw).toContain(`alter table public.${table} enable row level security;`)
      expect(raw).toContain(`revoke all on table public.${table} from public, anon, authenticated, service_role;`)
      expect(raw).toContain(`grant select on table public.${table} to service_role;`)
    }
    expect(raw).not.toMatch(/create policy|grant (insert|update|delete)/)
  })

  it('enforces the D-08 invariants in constraints', () => {
    expect(raw).toContain('ratio_bp integer not null check (ratio_bp between 1 and 10000)')
    expect(raw).toContain('distributable = greatest(profit_basis - reserve_accrual, 0)')
    expect(raw).toContain('on public.building_profit_share_plan_lines (plan_id) where is_remainder_recipient')
    expect(raw).toContain('on public.building_profit_allocations (building_id, period_year, period_month) where superseded_at is null')
    expect(raw).toContain('on public.building_profit_share_plans (building_id, effective_year, effective_month) where voided_at is null')
    expect(raw).toContain('foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)')
  })

  it('only extends the audit allowlist and changes no data or function', () => {
    expect(raw).toContain("''building_profit_share_plan'', ''building_profit_allocation'', ''building_profit_distribution''")
    for (const forbidden of ['insert into', 'update public.', 'delete from', 'truncate', 'drop table', 'create function', 'create or replace']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with negative checks', () => {
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('begin;')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
```

**Step 2:** Run `npx vitest run tests/server/profit-sharing/schema-migration.test.ts`. Expected: FAIL (files missing).

**Step 3: Write the migration** `supabase/migrations/20261212090000_profit_sharing_schema.sql`:

```sql
-- P06-3 (D-08): multi-owner profit sharing, schema only. Additive: six new tables and a wider audit
-- entity-type allowlist. Reads go through scoped service repositories; every write goes through the
-- audited RPCs in 20261212100000_profit_sharing_rpcs.sql. Nothing here moves money.
begin;
set local lock_timeout = '5s';

create table public.building_profit_shareholders (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  user_id uuid references auth.users(id),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (building_id, id)
);
create unique index building_profit_shareholders_active_name
  on public.building_profit_shareholders (building_id, lower(btrim(display_name))) where archived_at is null;

create table public.building_profit_share_plans (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  effective_year integer not null check (effective_year between 2000 and 2100),
  effective_month integer not null check (effective_month between 1 and 12),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text,
  unique (building_id, id),
  check ((voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and length(btrim(void_reason)) between 1 and 500))
);
create unique index building_profit_share_plans_active_effective
  on public.building_profit_share_plans (building_id, effective_year, effective_month) where voided_at is null;

create table public.building_profit_share_plan_lines (
  plan_id uuid not null,
  building_id uuid not null,
  shareholder_id uuid not null,
  ratio_bp integer not null check (ratio_bp between 1 and 10000),
  is_remainder_recipient boolean not null default false,
  position smallint not null check (position between 1 and 50),
  primary key (plan_id, shareholder_id),
  unique (plan_id, position),
  foreign key (building_id, plan_id) references public.building_profit_share_plans (building_id, id),
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)
);
create unique index building_profit_share_plan_lines_one_remainder
  on public.building_profit_share_plan_lines (plan_id) where is_remainder_recipient;

create table public.building_profit_allocations (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  period_year integer not null check (period_year between 2000 and 2100),
  period_month integer not null check (period_month between 1 and 12),
  plan_id uuid not null,
  profit_basis numeric not null check (profit_basis = trunc(profit_basis) and abs(profit_basis) <= 999999999999),
  reserve_accrual numeric not null check (reserve_accrual >= 0 and reserve_accrual = trunc(reserve_accrual)),
  distributable numeric not null check (distributable = greatest(profit_basis - reserve_accrual, 0)),
  basis jsonb not null default '{}'::jsonb check (jsonb_typeof(basis) = 'object'),
  report_closed_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  superseded_at timestamptz,
  superseded_by uuid references auth.users(id),
  supersede_reason text,
  unique (building_id, id),
  foreign key (building_id, plan_id) references public.building_profit_share_plans (building_id, id),
  check ((superseded_at is null and superseded_by is null and supersede_reason is null)
    or (superseded_at is not null and superseded_by is not null and length(btrim(supersede_reason)) between 1 and 500))
);
create unique index building_profit_allocations_active_period
  on public.building_profit_allocations (building_id, period_year, period_month) where superseded_at is null;

create table public.building_profit_allocation_lines (
  allocation_id uuid not null,
  building_id uuid not null,
  shareholder_id uuid not null,
  ratio_bp integer not null check (ratio_bp between 1 and 10000),
  amount numeric not null check (amount >= 0 and amount = trunc(amount)),
  is_remainder_recipient boolean not null,
  primary key (allocation_id, shareholder_id),
  foreign key (building_id, allocation_id) references public.building_profit_allocations (building_id, id),
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)
);

create table public.building_profit_distributions (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  period_year integer not null check (period_year between 2000 and 2100),
  period_month integer not null check (period_month between 1 and 12),
  shareholder_id uuid not null,
  amount numeric not null check (amount between 1 and 999999999999 and amount = trunc(amount)),
  paid_date date not null,
  method text check (method is null or length(method) <= 100),
  reference text check (reference is null or length(reference) <= 100),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text,
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id),
  check ((voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and length(btrim(void_reason)) between 1 and 500))
);
create index building_profit_distributions_active_period
  on public.building_profit_distributions (building_id, period_year, period_month, shareholder_id) where voided_at is null;

alter table public.building_profit_shareholders enable row level security;
alter table public.building_profit_share_plans enable row level security;
alter table public.building_profit_share_plan_lines enable row level security;
alter table public.building_profit_allocations enable row level security;
alter table public.building_profit_allocation_lines enable row level security;
alter table public.building_profit_distributions enable row level security;

revoke all on table public.building_profit_shareholders from public, anon, authenticated, service_role;
revoke all on table public.building_profit_share_plans from public, anon, authenticated, service_role;
revoke all on table public.building_profit_share_plan_lines from public, anon, authenticated, service_role;
revoke all on table public.building_profit_allocations from public, anon, authenticated, service_role;
revoke all on table public.building_profit_allocation_lines from public, anon, authenticated, service_role;
revoke all on table public.building_profit_distributions from public, anon, authenticated, service_role;

grant select on table public.building_profit_shareholders to service_role;
grant select on table public.building_profit_share_plans to service_role;
grant select on table public.building_profit_share_plan_lines to service_role;
grant select on table public.building_profit_allocations to service_role;
grant select on table public.building_profit_allocation_lines to service_role;
grant select on table public.building_profit_distributions to service_role;

-- Keep whatever entity types the cloud project already allows (some were added via SQL Editor).
do $$
declare old_shape text;
begin
  select pg_get_expr(conbin, conrelid) into strict old_shape from pg_constraint
  where conrelid = 'public.audit_events'::regclass and conname = 'audit_events_entity_type_check';
  alter table public.audit_events drop constraint audit_events_entity_type_check;
  execute format('alter table public.audit_events add constraint audit_events_entity_type_check
    check ((%s) or entity_type in (''building_profit_share_plan'', ''building_profit_allocation'', ''building_profit_distribution'')))', old_shape);
end $$;

commit;
```

Lock impact: new tables take no lock on existing ones except `buildings`/`auth.users` (FK `SHARE ROW EXCLUSIVE`, brief) and `audit_events` (`ACCESS EXCLUSIVE` while the check is re-added and validated over 940 rows — milliseconds). `lock_timeout` aborts the whole file instead of queueing.

**Step 4: Write the fixture** `supabase/tests/p06-3-profit-sharing-schema.sql`:

```sql
-- P06-3 schema fixture (D-08). Run in ONE transaction after the body of
-- 20261212090000_profit_sharing_schema.sql (without its begin/commit); this file ends with ROLLBACK.
-- All rows are fictional (period 2099) and created here; only auth.users is read to pick an actor.
-- Negative control: run this file once WITHOUT the migration body. It must fail at CHECK 1 with
-- `relation "public.building_profit_shareholders" does not exist`, which proves the checks exercise
-- the new objects. CHECKs 2–4, 6, 7 and the second half of 8 are inline negative assertions.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  actor uuid;
  s1 uuid;
  s2 uuid;
  s_other uuid;
  plan uuid;
  t text;
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  -- CHECK 1: RLS on; clients cannot read; service_role reads but cannot write.
  foreach t in array array['building_profit_shareholders', 'building_profit_share_plans', 'building_profit_share_plan_lines',
    'building_profit_allocations', 'building_profit_allocation_lines', 'building_profit_distributions'] loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
      raise exception 'CHECK 1 FAILED: RLS off on %', t;
    end if;
    if has_table_privilege('authenticated', 'public.' || t, 'select') or has_table_privilege('anon', 'public.' || t, 'select') then
      raise exception 'CHECK 1 FAILED: client role can read %', t;
    end if;
    if not has_table_privilege('service_role', 'public.' || t, 'select') or has_table_privilege('service_role', 'public.' || t, 'insert') then
      raise exception 'CHECK 1 FAILED: wrong service_role grants on %', t;
    end if;
  end loop;
  raise notice 'CHECK 1 ok';

  insert into public.buildings(id, name, address, code, slug) values
    (b, 'P06-3 fixture', 'Fixture', 'p063-' || b::text, 'p063-' || b::text),
    (b2, 'P06-3 fixture 2', 'Fixture', 'p063-' || b2::text, 'p063-' || b2::text);
  insert into public.building_profit_shareholders(building_id, display_name, created_by) values (b, 'Cổ đông A', actor) returning id into s1;
  insert into public.building_profit_shareholders(building_id, display_name, created_by) values (b, 'Cổ đông B', actor) returning id into s2;
  insert into public.building_profit_shareholders(building_id, display_name, created_by) values (b2, 'Cổ đông khác', actor) returning id into s_other;

  -- CHECK 2 (negative): one active name per building, case- and space-insensitive.
  begin
    insert into public.building_profit_shareholders(building_id, display_name, created_by) values (b, ' cổ đông a ', actor);
    raise exception 'CHECK 2 FAILED: duplicate shareholder name accepted';
  exception when unique_violation then raise notice 'CHECK 2 ok';
  end;

  insert into public.building_profit_share_plans(operation_id, building_id, effective_year, effective_month, created_by)
    values (gen_random_uuid(), b, 2099, 1, actor) returning id into plan;
  insert into public.building_profit_share_plan_lines(plan_id, building_id, shareholder_id, ratio_bp, is_remainder_recipient, position)
    values (plan, b, s1, 6000, true, 1), (plan, b, s2, 4000, false, 2);

  -- CHECK 3 (negative): a shareholder of another building cannot join the plan.
  begin
    insert into public.building_profit_share_plan_lines(plan_id, building_id, shareholder_id, ratio_bp, position) values (plan, b, s_other, 1, 3);
    raise exception 'CHECK 3 FAILED: cross-building shareholder accepted';
  exception when foreign_key_violation then raise notice 'CHECK 3 ok';
  end;

  -- CHECK 4 (negative): ratio 0, a second remainder recipient, a second active plan for the month.
  begin
    update public.building_profit_share_plan_lines set ratio_bp = 0 where plan_id = plan and shareholder_id = s2;
    raise exception 'CHECK 4a FAILED: ratio 0 accepted';
  exception when check_violation then null;
  end;
  begin
    update public.building_profit_share_plan_lines set is_remainder_recipient = true where plan_id = plan and shareholder_id = s2;
    raise exception 'CHECK 4b FAILED: two remainder recipients accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.building_profit_share_plans(operation_id, building_id, effective_year, effective_month, created_by)
      values (gen_random_uuid(), b, 2099, 1, actor);
    raise exception 'CHECK 4c FAILED: second active plan for the same month accepted';
  exception when unique_violation then null;
  end;
  raise notice 'CHECK 4 ok';

  -- CHECK 5: distributable is max(profit − reserve, 0); a loss month stores 0.
  insert into public.building_profit_allocations(operation_id, building_id, period_year, period_month, plan_id,
    profit_basis, reserve_accrual, distributable, report_closed_at, created_by)
  values (gen_random_uuid(), b, 2099, 1, plan, 1100001, 100000, 1000001, now(), actor),
         (gen_random_uuid(), b, 2099, 2, plan, -500, 0, 0, now(), actor);
  raise notice 'CHECK 5 ok';

  -- CHECK 6 (negative): a wrong distributable and a second active allocation are rejected.
  begin
    insert into public.building_profit_allocations(operation_id, building_id, period_year, period_month, plan_id,
      profit_basis, reserve_accrual, distributable, report_closed_at, created_by)
    values (gen_random_uuid(), b, 2099, 3, plan, 1000, 100, 950, now(), actor);
    raise exception 'CHECK 6a FAILED: inconsistent distributable accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.building_profit_allocations(operation_id, building_id, period_year, period_month, plan_id,
      profit_basis, reserve_accrual, distributable, report_closed_at, created_by)
    values (gen_random_uuid(), b, 2099, 1, plan, 0, 0, 0, now(), actor);
    raise exception 'CHECK 6b FAILED: second active allocation accepted';
  exception when unique_violation then null;
  end;
  raise notice 'CHECK 6 ok';

  -- CHECK 7 (negative): distributions need a positive whole amount and a complete void shape.
  begin
    insert into public.building_profit_distributions(operation_id, building_id, period_year, period_month, shareholder_id, amount, paid_date, created_by)
      values (gen_random_uuid(), b, 2099, 1, s1, 0, '2099-02-01', actor);
    raise exception 'CHECK 7a FAILED: zero distribution accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.building_profit_distributions(operation_id, building_id, period_year, period_month, shareholder_id, amount, paid_date, created_by, voided_at)
      values (gen_random_uuid(), b, 2099, 1, s1, 1, '2099-02-01', actor, now());
    raise exception 'CHECK 7b FAILED: void without reason accepted';
  exception when check_violation then null;
  end;
  raise notice 'CHECK 7 ok';

  -- CHECK 8: the audit allowlist accepts the new types and still rejects unknown ones.
  insert into public.audit_events(building_id, actor_id, action, entity_type, entity_id)
    values (b, actor, 'fixture.p063', 'building_profit_distribution', gen_random_uuid());
  begin
    insert into public.audit_events(building_id, actor_id, action, entity_type, entity_id)
      values (b, actor, 'fixture.p063', 'p063_not_allowed', gen_random_uuid());
    raise exception 'CHECK 8 FAILED: unknown audit entity type accepted';
  exception when check_violation then raise notice 'CHECK 8 ok';
  end;
end $$;
rollback;
```

If a fixture insert needs another non-null column on `buildings` or `audit_events`, add a fictional value; never change a CHECK's expectation.

**Step 5:** Run `npx vitest run tests/server/profit-sharing/schema-migration.test.ts`. Expected: PASS.

**Step 6:** Commit `feat(db): profit-sharing schema migration and rollback fixture (P06-3)` with the trailer. **Do not apply the migration** — the controller applies it after owner approval (see Controller-only steps).

---

### Task 7: Database — audited profit-sharing RPCs (P06-3; wave migration 3 of 3)

**Files:**
- Create: `supabase/migrations/20261212100000_profit_sharing_rpcs.sql`
- Create: `supabase/tests/p06-3-profit-sharing-rpcs.sql`
- Create: `tests/server/profit-sharing/rpc-migration.test.ts`

**Interfaces:**
- Consumes: Task 6 tables; `public.operations_report_periods` (`status`, `closed_at`), `public.reserve_funds` / `public.reserve_fund_transactions` (`source = 'monthly_accrual'`, `voided_at`), `public.user_building_assignments`, `public.audit_events`.
- Produces (all `revoke … from public, anon, authenticated` + `grant execute … to service_role`):
  - `public.profit_share_split(p_amount numeric, p_plan_id uuid) returns table (shareholder_id uuid, ratio_bp integer, amount numeric, is_remainder_recipient boolean)` — `stable security invoker`.
  - `public.save_profit_share_plan(p_actor_id uuid, p_payload jsonb) returns jsonb` — payload keys `building_id, effective_year, effective_month, operation_id, note?, lines[]`, each line `{ shareholder_id | display_name, ratio_bp, is_remainder_recipient }`. Admin, or owner assigned to the building (R9). Returns the plan row plus `lines`.
  - `public.lock_profit_allocation(p_actor_id uuid, p_payload jsonb) returns jsonb` — payload keys `building_id, period_year, period_month, operation_id, profit_basis, basis, expected_closed_at, supersede_reason?`. Admin only. Returns the allocation row plus `lines`.
  - `public.mutate_profit_distribution(p_action text, p_distribution_id uuid, p_payload jsonb, p_actor_id uuid) returns jsonb` — `create` (keys `building_id, period_year, period_month, shareholder_id, amount, paid_date, operation_id, method?, reference?, note?`) or `void` (key `void_reason`). Admin, or owner assigned to the building.
  - Error codes (raised as the exception message): `PROFIT_SHARE_INVALID`, `PROFIT_SHARE_FORBIDDEN`, `PROFIT_SHARE_NOT_FOUND`, `PROFIT_SHARE_OPERATION_CONFLICT`, `PROFIT_SHARE_RATIO_TOTAL`, `PROFIT_SHARE_SHAREHOLDER_NOT_FOUND`, `PROFIT_SHARE_PERIOD_ALLOCATED`, `PROFIT_SHARE_REPORT_OPEN`, `PROFIT_SHARE_REPORT_CHANGED`, `PROFIT_SHARE_NO_PLAN`, `PROFIT_SHARE_ALREADY_ALLOCATED`, `PROFIT_SHARE_HAS_DISTRIBUTIONS`, `PROFIT_SHARE_NOT_ALLOCATED`, `PROFIT_SHARE_OVER_DISTRIBUTED`, `PROFIT_SHARE_VOIDED`.
  - Audit actions: `building_profit_share_plan.saved`, `building_profit_allocation.locked`, `building_profit_distribution.recorded`, `building_profit_distribution.voided`.

**Step 1: Write the failing structure test** `tests/server/profit-sharing/rpc-migration.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261212100000_profit_sharing_rpcs.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/p06-3-profit-sharing-rpcs.sql'), 'utf8').toLowerCase()
const SIGNATURES = [
  'public.profit_share_split(numeric, uuid)',
  'public.save_profit_share_plan(uuid, jsonb)',
  'public.lock_profit_allocation(uuid, jsonb)',
  'public.mutate_profit_distribution(text, uuid, jsonb, uuid)',
]

describe('profit sharing RPC migration', () => {
  it('adds four new functions with hardened grants and no replacement of existing ones', () => {
    expect(raw.match(/create function public\./g)).toHaveLength(4)
    expect(raw).not.toContain('create or replace')
    for (const signature of SIGNATURES) {
      expect(raw).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
      expect(raw).toContain(`grant execute on function ${signature} to service_role;`)
    }
    expect(raw.match(/set search_path = ''/g)?.length).toBe(4)
  })

  it('serializes with report close/reopen and replays by operation id', () => {
    expect(raw).toContain("format('operations-report:%s:%s:%s', v_building, v_year, v_month)")
    expect(raw).toContain("'profit-share:' || v_building::text")
    expect(raw.match(/where operation_id = v_operation/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it('implements the D-08 rules in SQL', () => {
    expect(raw).toContain('floor(p_amount * l.ratio_bp / 10000)')
    expect(raw).toContain("raise exception 'profit_share_ratio_total'")
    expect(raw).toContain("raise exception 'profit_share_report_changed'")
    expect(raw).toContain("raise exception 'profit_share_over_distributed'")
    expect(raw).toContain("raise exception 'profit_share_has_distributions'")
    expect(raw).toContain("t.source = 'monthly_accrual'")
  })

  it('writes audit rows in the same transaction', () => {
    for (const action of ['building_profit_share_plan.saved', 'building_profit_allocation.locked', 'building_profit_distribution.recorded', 'building_profit_distribution.voided']) {
      expect(raw).toContain(`'${action}'`)
    }
  })

  it('ships a rollback-only fixture with a negative control', () => {
    expect(fixture).toContain('negative control')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
```

**Step 2:** Run `npx vitest run tests/server/profit-sharing/rpc-migration.test.ts`. Expected: FAIL.

**Step 3: Write the migration** `supabase/migrations/20261212100000_profit_sharing_rpcs.sql`:

```sql
-- P06-3 (D-08): audited profit-sharing RPCs. Additive: four new functions; no existing function,
-- table, policy or row changes. Callers are the service-role server only.
begin;
set local lock_timeout = '5s';

-- Every share is floored; the whole remainder (fewer VND than there are lines) goes to the plan's
-- single remainder recipient. app/utils/profit-sharing/split.ts mirrors this rule for previews.
create function public.profit_share_split(p_amount numeric, p_plan_id uuid)
returns table (shareholder_id uuid, ratio_bp integer, amount numeric, is_remainder_recipient boolean)
language sql stable security invoker set search_path = ''
as $$
  with lines as (
    select l.shareholder_id, l.ratio_bp, l.is_remainder_recipient, l.position,
      floor(p_amount * l.ratio_bp / 10000) as base
    from public.building_profit_share_plan_lines l
    where l.plan_id = p_plan_id
  )
  select lines.shareholder_id, lines.ratio_bp,
    lines.base + case when lines.is_remainder_recipient then p_amount - sum(lines.base) over () else 0 end,
    lines.is_remainder_recipient
  from lines
  order by lines.position
$$;

create function public.save_profit_share_plan(p_actor_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_building uuid;
  v_year integer;
  v_month integer;
  v_operation uuid;
  v_audit public.audit_events%rowtype;
  v_existing public.building_profit_share_plans%rowtype;
  v_plan public.building_profit_share_plans%rowtype;
  v_line jsonb;
  v_position integer := 0;
  v_shareholder uuid;
  v_name text;
  v_total integer := 0;
  v_remainders integer := 0;
  v_created uuid[] := '{}';
  v_result jsonb;
begin
  if jsonb_typeof(p_payload) is distinct from 'object'
    or p_payload - array['building_id', 'effective_year', 'effective_month', 'operation_id', 'note', 'lines'] <> '{}'::jsonb
    or jsonb_typeof(p_payload->'lines') is distinct from 'array'
    or jsonb_array_length(p_payload->'lines') not between 1 and 50 then
    raise exception 'PROFIT_SHARE_INVALID';
  end if;
  v_building := (p_payload->>'building_id')::uuid;
  v_year := (p_payload->>'effective_year')::integer;
  v_month := (p_payload->>'effective_month')::integer;
  v_operation := (p_payload->>'operation_id')::uuid;
  if v_building is null or v_operation is null or v_year is null or v_month is null
    or v_year not between 2000 and 2100 or v_month not between 1 and 12
    or length(p_payload->>'note') > 500 then
    raise exception 'PROFIT_SHARE_INVALID';
  end if;

  select raw_app_meta_data->>'role' into v_role from auth.users where id = p_actor_id;
  -- R9: admins, and owners assigned to the building, may change ratios. Locking stays admin-only.
  if v_role is null or v_role not in ('admin', 'owner')
    or (v_role = 'owner' and not exists (select from public.user_building_assignments
      where user_id = p_actor_id and building_id = v_building)) then
    raise exception 'PROFIT_SHARE_FORBIDDEN';
  end if;
  if not exists (select from public.buildings where id = v_building) then raise exception 'PROFIT_SHARE_NOT_FOUND'; end if;

  perform pg_advisory_xact_lock(hashtextextended('profit-share:' || v_building::text, 0));

  select * into v_audit from public.audit_events where operation_id = v_operation;
  if found then
    if v_audit.action <> 'building_profit_share_plan.saved' or v_audit.actor_id is distinct from p_actor_id
      or v_audit.building_id is distinct from v_building then
      raise exception 'PROFIT_SHARE_OPERATION_CONFLICT';
    end if;
    return v_audit.after_data;
  end if;

  -- Ratios of an allocated month (or any later one) are frozen; supersede the allocation first.
  if exists (select from public.building_profit_allocations a
    where a.building_id = v_building and a.superseded_at is null
      and a.period_year * 12 + a.period_month >= v_year * 12 + v_month) then
    raise exception 'PROFIT_SHARE_PERIOD_ALLOCATED';
  end if;

  select * into v_existing from public.building_profit_share_plans
  where building_id = v_building and effective_year = v_year and effective_month = v_month and voided_at is null
  for update;
  if found then
    update public.building_profit_share_plans
    set voided_at = clock_timestamp(), voided_by = p_actor_id, void_reason = 'Thay bằng tỷ lệ mới'
    where id = v_existing.id;
  end if;

  insert into public.building_profit_share_plans (operation_id, building_id, effective_year, effective_month, note, created_by)
  values (v_operation, v_building, v_year, v_month, nullif(btrim(p_payload->>'note'), ''), p_actor_id)
  returning * into v_plan;

  for v_line in select value from jsonb_array_elements(p_payload->'lines') loop
    v_position := v_position + 1;
    if jsonb_typeof(v_line) is distinct from 'object'
      or v_line - array['shareholder_id', 'display_name', 'ratio_bp', 'is_remainder_recipient'] <> '{}'::jsonb
      or jsonb_typeof(v_line->'ratio_bp') is distinct from 'number'
      or jsonb_typeof(v_line->'is_remainder_recipient') is distinct from 'boolean'
      or (v_line ? 'shareholder_id') = (v_line ? 'display_name') then
      raise exception 'PROFIT_SHARE_INVALID';
    end if;
    if v_line ? 'shareholder_id' then
      select id into v_shareholder from public.building_profit_shareholders
      where id = (v_line->>'shareholder_id')::uuid and building_id = v_building and archived_at is null;
      if not found then raise exception 'PROFIT_SHARE_SHAREHOLDER_NOT_FOUND'; end if;
    else
      v_name := btrim(v_line->>'display_name');
      if v_name is null or length(v_name) not between 1 and 120 then raise exception 'PROFIT_SHARE_INVALID'; end if;
      select id into v_shareholder from public.building_profit_shareholders
      where building_id = v_building and archived_at is null and lower(btrim(display_name)) = lower(v_name);
      if not found then
        insert into public.building_profit_shareholders (building_id, display_name, created_by)
        values (v_building, v_name, p_actor_id) returning id into v_shareholder;
        v_created := v_created || v_shareholder;
      end if;
    end if;
    insert into public.building_profit_share_plan_lines (plan_id, building_id, shareholder_id, ratio_bp, is_remainder_recipient, position)
    values (v_plan.id, v_building, v_shareholder, (v_line->>'ratio_bp')::integer, (v_line->>'is_remainder_recipient')::boolean, v_position);
    v_total := v_total + (v_line->>'ratio_bp')::integer;
    if (v_line->>'is_remainder_recipient')::boolean then v_remainders := v_remainders + 1; end if;
  end loop;

  if v_total <> 10000 then raise exception 'PROFIT_SHARE_RATIO_TOTAL'; end if;
  if v_remainders <> 1 then raise exception 'PROFIT_SHARE_INVALID'; end if;

  v_result := to_jsonb(v_plan) || jsonb_build_object('lines', (
    select jsonb_agg(to_jsonb(l) order by l.position) from public.building_profit_share_plan_lines l where l.plan_id = v_plan.id));

  insert into public.audit_events (building_id, building_name_snapshot, building_code_snapshot, actor_id, action,
    entity_type, entity_id, operation_id, before_data, after_data, metadata)
  select b.id, b.name, b.code, p_actor_id, 'building_profit_share_plan.saved', 'building_profit_share_plan', v_plan.id,
    v_operation, case when v_existing.id is not null then to_jsonb(v_existing) end, v_result,
    jsonb_build_object('created_shareholder_ids', to_jsonb(v_created), 'replaced_plan_id', v_existing.id)
  from public.buildings b where b.id = v_building;

  return v_result;
exception
  -- The same shareholder twice in one plan, or a malformed number/uuid in the payload.
  when unique_violation or data_exception then raise exception 'PROFIT_SHARE_INVALID';
end $$;

create function public.lock_profit_allocation(p_actor_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_building uuid;
  v_year integer;
  v_month integer;
  v_operation uuid;
  v_profit numeric;
  v_reserve numeric;
  v_reason text;
  v_plan_id uuid;
  v_audit public.audit_events%rowtype;
  v_period public.operations_report_periods%rowtype;
  v_before public.building_profit_allocations%rowtype;
  v_allocation public.building_profit_allocations%rowtype;
  v_result jsonb;
begin
  if jsonb_typeof(p_payload) is distinct from 'object'
    or p_payload - array['building_id', 'period_year', 'period_month', 'operation_id', 'profit_basis', 'basis',
      'expected_closed_at', 'supersede_reason'] <> '{}'::jsonb
    or jsonb_typeof(p_payload->'profit_basis') is distinct from 'number'
    or jsonb_typeof(p_payload->'basis') is distinct from 'object' then
    raise exception 'PROFIT_SHARE_INVALID';
  end if;
  v_building := (p_payload->>'building_id')::uuid;
  v_year := (p_payload->>'period_year')::integer;
  v_month := (p_payload->>'period_month')::integer;
  v_operation := (p_payload->>'operation_id')::uuid;
  v_profit := (p_payload->>'profit_basis')::numeric;
  v_reason := nullif(btrim(p_payload->>'supersede_reason'), '');
  if v_building is null or v_operation is null or v_year is null or v_month is null
    or v_year not between 2000 and 2100 or v_month not between 1 and 12
    or v_profit <> trunc(v_profit) or abs(v_profit) > 999999999999 or length(v_reason) > 500 then
    raise exception 'PROFIT_SHARE_INVALID';
  end if;

  select raw_app_meta_data->>'role' into v_role from auth.users where id = p_actor_id;
  if v_role is distinct from 'admin' then raise exception 'PROFIT_SHARE_FORBIDDEN'; end if;

  -- Same key as close/reopen: the report cannot change state while its profit is being locked.
  perform pg_advisory_xact_lock(hashtextextended(format('operations-report:%s:%s:%s', v_building, v_year, v_month), 0));
  perform pg_advisory_xact_lock(hashtextextended('profit-share:' || v_building::text, 0));

  select * into v_audit from public.audit_events where operation_id = v_operation;
  if found then
    if v_audit.action <> 'building_profit_allocation.locked' or v_audit.actor_id is distinct from p_actor_id
      or v_audit.building_id is distinct from v_building then
      raise exception 'PROFIT_SHARE_OPERATION_CONFLICT';
    end if;
    return v_audit.after_data;
  end if;

  select * into v_period from public.operations_report_periods
  where building_id = v_building and period_year = v_year and period_month = v_month
  for update;
  if not found or v_period.status <> 'closed' then raise exception 'PROFIT_SHARE_REPORT_OPEN'; end if;
  if v_period.closed_at is distinct from (p_payload->>'expected_closed_at')::timestamptz then
    raise exception 'PROFIT_SHARE_REPORT_CHANGED';
  end if;

  select id into v_plan_id from public.building_profit_share_plans
  where building_id = v_building and voided_at is null
    and effective_year * 12 + effective_month <= v_year * 12 + v_month
  order by effective_year desc, effective_month desc
  limit 1;
  if v_plan_id is null then raise exception 'PROFIT_SHARE_NO_PLAN'; end if;

  select coalesce(sum(t.amount), 0) into v_reserve
  from public.reserve_fund_transactions t
  join public.reserve_funds f on f.id = t.fund_id
  where f.building_id = v_building and t.source = 'monthly_accrual' and t.voided_at is null
    and t.period_year = v_year and t.period_month = v_month;

  select * into v_before from public.building_profit_allocations
  where building_id = v_building and period_year = v_year and period_month = v_month and superseded_at is null
  for update;
  if found then
    if v_reason is null then raise exception 'PROFIT_SHARE_ALREADY_ALLOCATED'; end if;
    if exists (select from public.building_profit_distributions d
      where d.building_id = v_building and d.period_year = v_year and d.period_month = v_month and d.voided_at is null) then
      raise exception 'PROFIT_SHARE_HAS_DISTRIBUTIONS';
    end if;
    update public.building_profit_allocations
    set superseded_at = clock_timestamp(), superseded_by = p_actor_id, supersede_reason = v_reason
    where id = v_before.id;
  end if;

  insert into public.building_profit_allocations (operation_id, building_id, period_year, period_month, plan_id,
    profit_basis, reserve_accrual, distributable, basis, report_closed_at, created_by)
  values (v_operation, v_building, v_year, v_month, v_plan_id, v_profit, v_reserve, greatest(v_profit - v_reserve, 0),
    p_payload->'basis', v_period.closed_at, p_actor_id)
  returning * into v_allocation;

  insert into public.building_profit_allocation_lines (allocation_id, building_id, shareholder_id, ratio_bp, amount, is_remainder_recipient)
  select v_allocation.id, v_building, s.shareholder_id, s.ratio_bp, s.amount, s.is_remainder_recipient
  from public.profit_share_split(v_allocation.distributable, v_plan_id) s;

  v_result := to_jsonb(v_allocation) || jsonb_build_object('lines', (
    select jsonb_agg(to_jsonb(l) order by l.amount desc, l.shareholder_id)
    from public.building_profit_allocation_lines l where l.allocation_id = v_allocation.id));

  insert into public.audit_events (building_id, building_name_snapshot, building_code_snapshot, actor_id, action,
    entity_type, entity_id, operation_id, before_data, after_data, metadata)
  select b.id, b.name, b.code, p_actor_id, 'building_profit_allocation.locked', 'building_profit_allocation', v_allocation.id,
    v_operation, case when v_before.id is not null then to_jsonb(v_before) end, v_result,
    jsonb_build_object('superseded_allocation_id', v_before.id, 'reserve_accrual', v_reserve)
  from public.buildings b where b.id = v_building;
  if not found then raise exception 'PROFIT_SHARE_NOT_FOUND'; end if;

  return v_result;
exception when data_exception then
  raise exception 'PROFIT_SHARE_INVALID';
end $$;

create function public.mutate_profit_distribution(p_action text, p_distribution_id uuid, p_payload jsonb, p_actor_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_building uuid;
  v_year integer;
  v_month integer;
  v_operation uuid;
  v_shareholder uuid;
  v_amount numeric;
  v_allocated numeric;
  v_paid numeric;
  v_audit public.audit_events%rowtype;
  v_before public.building_profit_distributions%rowtype;
  v_row public.building_profit_distributions%rowtype;
  v_action text;
begin
  if p_action is null or p_action not in ('create', 'void') or jsonb_typeof(p_payload) is distinct from 'object'
    or (p_action = 'create') <> (p_distribution_id is null)
    or p_payload - case p_action
      when 'create' then array['building_id', 'period_year', 'period_month', 'shareholder_id', 'amount', 'paid_date',
        'operation_id', 'method', 'reference', 'note']
      else array['void_reason'] end <> '{}'::jsonb then
    raise exception 'PROFIT_SHARE_INVALID';
  end if;

  select raw_app_meta_data->>'role' into v_role from auth.users where id = p_actor_id;
  if v_role is null or v_role not in ('admin', 'owner') then raise exception 'PROFIT_SHARE_FORBIDDEN'; end if;

  if p_action = 'create' then
    v_building := (p_payload->>'building_id')::uuid;
    v_year := (p_payload->>'period_year')::integer;
    v_month := (p_payload->>'period_month')::integer;
    v_operation := (p_payload->>'operation_id')::uuid;
    v_shareholder := (p_payload->>'shareholder_id')::uuid;
    v_amount := (p_payload->>'amount')::numeric;
    if v_building is null or v_operation is null or v_shareholder is null or v_year is null or v_month is null
      or jsonb_typeof(p_payload->'amount') is distinct from 'number' or (p_payload->>'paid_date') is null then
      raise exception 'PROFIT_SHARE_INVALID';
    end if;
  else
    select building_id into v_building from public.building_profit_distributions where id = p_distribution_id;
    if not found then raise exception 'PROFIT_SHARE_NOT_FOUND'; end if;
  end if;
  if v_role = 'owner' and not exists (select from public.user_building_assignments
    where user_id = p_actor_id and building_id = v_building) then
    raise exception 'PROFIT_SHARE_FORBIDDEN';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('profit-share:' || v_building::text, 0));

  if p_action = 'create' then
    select * into v_audit from public.audit_events where operation_id = v_operation;
    if found then
      if v_audit.action <> 'building_profit_distribution.recorded' or v_audit.actor_id is distinct from p_actor_id
        or v_audit.building_id is distinct from v_building then
        raise exception 'PROFIT_SHARE_OPERATION_CONFLICT';
      end if;
      return v_audit.after_data;
    end if;

    select l.amount into v_allocated
    from public.building_profit_allocations a
    join public.building_profit_allocation_lines l on l.allocation_id = a.id
    where a.building_id = v_building and a.period_year = v_year and a.period_month = v_month
      and a.superseded_at is null and l.shareholder_id = v_shareholder;
    if not found then
      if not exists (select from public.building_profit_allocations a where a.building_id = v_building
        and a.period_year = v_year and a.period_month = v_month and a.superseded_at is null) then
        raise exception 'PROFIT_SHARE_NOT_ALLOCATED';
      end if;
      raise exception 'PROFIT_SHARE_SHAREHOLDER_NOT_FOUND';
    end if;

    select coalesce(sum(amount), 0) into v_paid from public.building_profit_distributions
    where building_id = v_building and period_year = v_year and period_month = v_month
      and shareholder_id = v_shareholder and voided_at is null;
    if v_paid + v_amount > v_allocated then raise exception 'PROFIT_SHARE_OVER_DISTRIBUTED'; end if;

    insert into public.building_profit_distributions (operation_id, building_id, period_year, period_month, shareholder_id,
      amount, paid_date, method, reference, note, created_by)
    values (v_operation, v_building, v_year, v_month, v_shareholder, v_amount, (p_payload->>'paid_date')::date,
      nullif(btrim(p_payload->>'method'), ''), nullif(upper(btrim(p_payload->>'reference')), ''),
      nullif(btrim(p_payload->>'note'), ''), p_actor_id)
    returning * into v_row;
    v_action := 'building_profit_distribution.recorded';
  else
    if jsonb_typeof(p_payload->'void_reason') is distinct from 'string'
      or length(btrim(p_payload->>'void_reason')) not between 1 and 500 then
      raise exception 'PROFIT_SHARE_INVALID';
    end if;
    select * into strict v_before from public.building_profit_distributions where id = p_distribution_id for update;
    if v_before.voided_at is not null then raise exception 'PROFIT_SHARE_VOIDED'; end if;
    update public.building_profit_distributions
    set voided_at = clock_timestamp(), voided_by = p_actor_id, void_reason = btrim(p_payload->>'void_reason')
    where id = p_distribution_id
    returning * into v_row;
    v_action := 'building_profit_distribution.voided';
  end if;

  insert into public.audit_events (building_id, building_name_snapshot, building_code_snapshot, actor_id, action,
    entity_type, entity_id, operation_id, before_data, after_data, metadata)
  select b.id, b.name, b.code, p_actor_id, v_action, 'building_profit_distribution', v_row.id,
    case when p_action = 'create' then v_operation end,
    case when p_action = 'void' then to_jsonb(v_before) end, to_jsonb(v_row),
    jsonb_build_object('allocated', v_allocated, 'previously_distributed', v_paid)
  from public.buildings b where b.id = v_building;

  return to_jsonb(v_row);
exception when data_exception or check_violation then
  raise exception 'PROFIT_SHARE_INVALID';
end $$;

revoke all on function public.profit_share_split(numeric, uuid) from public, anon, authenticated;
grant execute on function public.profit_share_split(numeric, uuid) to service_role;
revoke all on function public.save_profit_share_plan(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_profit_share_plan(uuid, jsonb) to service_role;
revoke all on function public.lock_profit_allocation(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.lock_profit_allocation(uuid, jsonb) to service_role;
revoke all on function public.mutate_profit_distribution(text, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.mutate_profit_distribution(text, uuid, jsonb, uuid) to service_role;

commit;
```

Notes for the implementer:
- Replay relies on `idx_audit_events_operation` (unique on `audit_events(operation_id) where operation_id is not null`, verified read-only 2026-12-04), the same property the other-income RPC uses.
- `building_profit_allocations.distributable` is constrained by Task 6, so a wrong reserve or profit value can never be stored even if this function had a bug.

**Step 4: Write the fixture** `supabase/tests/p06-3-profit-sharing-rpcs.sql`. Each expected failure is its own `begin … exception when raise_exception then … end;` block that compares `sqlerrm` with the code (PL/pgSQL has no nested helper procedures):

```sql
-- P06-3 RPC fixture (D-08). Run in ONE transaction after BOTH migration bodies
-- (20261212090000_profit_sharing_schema.sql, then 20261212100000_profit_sharing_rpcs.sql, without their
-- begin/commit); this file ends with ROLLBACK. Fictional building, period 2099, operation ids generated here.
-- Reads auth.users to pick one admin, one owner and one tenant-role user; the owner's assignment is created inside the transaction.
-- Negative control: run this file once with ONLY the schema body. It must fail at CHECK 1 with
-- `function public.save_profit_share_plan(uuid, jsonb) does not exist`. CHECKs 2, 3, 4, 6, 7, 8, 9 and 10
-- contain inline expected-failure assertions.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  b_other uuid := gen_random_uuid();
  admin_id uuid;
  owner_id uuid;
  tenant_user_id uuid;
  fund uuid;
  a_id uuid;
  closed timestamptz := '2099-02-01T00:00:00Z';
  plan_payload jsonb;
  lock_payload jsonb;
  dist_payload jsonb;
  plan jsonb;
  alloc jsonb;
  dist jsonb;
  amounts numeric[];
  n integer;
begin
  select id into admin_id from auth.users where raw_app_meta_data->>'role' = 'admin' order by created_at limit 1;
  select id into owner_id from auth.users where raw_app_meta_data->>'role' = 'owner' order by created_at limit 1;
  select id into tenant_user_id from auth.users where raw_app_meta_data->>'role' = 'tenant' order by created_at limit 1;
  if admin_id is null or owner_id is null or tenant_user_id is null then
    raise exception 'Fixture requires an admin, an owner and a tenant auth user';
  end if;

  insert into public.buildings(id, name, address, code, slug) values
    (b, 'P06-3 RPC fixture', 'Fixture', 'p063r-' || b::text, 'p063r-' || b::text),
    (b_other, 'P06-3 RPC fixture khác', 'Fixture', 'p063r-' || b_other::text, 'p063r-' || b_other::text);
  insert into public.user_building_assignments(user_id, building_id) values (owner_id, b);

  -- CHECK 1: an admin saves a 33.34 / 33.33 / 33.33 plan; three shareholders are created; a replay is a no-op.
  plan_payload := jsonb_build_object(
    'building_id', b, 'effective_year', 2099, 'effective_month', 1, 'operation_id', gen_random_uuid(),
    'lines', jsonb_build_array(
      jsonb_build_object('display_name', 'Cổ đông A', 'ratio_bp', 3334, 'is_remainder_recipient', true),
      jsonb_build_object('display_name', 'Cổ đông B', 'ratio_bp', 3333, 'is_remainder_recipient', false),
      jsonb_build_object('display_name', 'Cổ đông C', 'ratio_bp', 3333, 'is_remainder_recipient', false)));
  plan := public.save_profit_share_plan(admin_id, plan_payload);
  select count(*) into n from public.building_profit_shareholders where building_id = b;
  if n <> 3 or jsonb_array_length(plan->'lines') <> 3 then raise exception 'CHECK 1 FAILED: % shareholders', n; end if;
  if public.save_profit_share_plan(admin_id, plan_payload)->>'id' <> plan->>'id'
    or (select count(*) from public.building_profit_share_plans where building_id = b) <> 1 then
    raise exception 'CHECK 1 FAILED: replay created another plan';
  end if;
  select shareholder_id into a_id from public.building_profit_share_plan_lines
    where plan_id = (plan->>'id')::uuid and position = 1;
  raise notice 'CHECK 1 ok';

  -- CHECK 2 (negative): ratios must total exactly 100.00 %.
  begin
    perform public.save_profit_share_plan(admin_id, jsonb_build_object(
      'building_id', b, 'effective_year', 2099, 'effective_month', 2, 'operation_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('shareholder_id', a_id, 'ratio_bp', 9999, 'is_remainder_recipient', true))));
    raise exception 'CHECK 2 FAILED: 99.99 percent accepted';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_RATIO_TOTAL' then raise exception 'CHECK 2 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 2 ok';
  end;

  -- CHECK 3 (R9): a tenant-role user and an owner of an unassigned building cannot change ratios or lock;
  -- the assigned owner can save a plan (positive), but still cannot lock a month.
  begin
    perform public.save_profit_share_plan(tenant_user_id, jsonb_build_object(
      'building_id', b, 'effective_year', 2099, 'effective_month', 2, 'operation_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('shareholder_id', a_id, 'ratio_bp', 10000, 'is_remainder_recipient', true))));
    raise exception 'CHECK 3a FAILED: tenant-role user saved a plan';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_FORBIDDEN' then raise exception 'CHECK 3a FAILED: %', sqlerrm; end if;
  end;
  begin
    perform public.save_profit_share_plan(owner_id, jsonb_build_object(
      'building_id', b_other, 'effective_year', 2099, 'effective_month', 2, 'operation_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('display_name', 'Cổ đông X', 'ratio_bp', 10000, 'is_remainder_recipient', true))));
    raise exception 'CHECK 3b FAILED: owner saved a plan for an unassigned building';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_FORBIDDEN' then raise exception 'CHECK 3b FAILED: %', sqlerrm; end if;
  end;
  if (public.save_profit_share_plan(owner_id, jsonb_build_object(
      'building_id', b, 'effective_year', 2099, 'effective_month', 3, 'operation_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('shareholder_id', a_id, 'ratio_bp', 10000, 'is_remainder_recipient', true))))->>'id') is null then
    raise exception 'CHECK 3c FAILED: assigned owner could not save a plan';
  end if;
  begin
    perform public.lock_profit_allocation(owner_id, jsonb_build_object(
      'building_id', b, 'period_year', 2099, 'period_month', 1, 'operation_id', gen_random_uuid(),
      'profit_basis', 0, 'basis', '{}'::jsonb, 'expected_closed_at', closed));
    raise exception 'CHECK 3d FAILED: owner locked a month';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_FORBIDDEN' then raise exception 'CHECK 3d FAILED: %', sqlerrm; end if;
  end;
  raise notice 'CHECK 3 ok';

  -- CHECK 4 (negative): an open report cannot be allocated.
  lock_payload := jsonb_build_object(
    'building_id', b, 'period_year', 2099, 'period_month', 1, 'operation_id', gen_random_uuid(),
    'profit_basis', 1100001, 'basis', jsonb_build_object('profitByRevenue', 1100001), 'expected_closed_at', closed);
  begin
    perform public.lock_profit_allocation(admin_id, lock_payload);
    raise exception 'CHECK 4 FAILED: open report allocated';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_REPORT_OPEN' then raise exception 'CHECK 4 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 4 ok';
  end;

  -- Close the fictional report and record its 100,000 reserve accrual.
  insert into public.operations_report_periods(building_id, period_year, period_month, status, close_source, closed_at, closed_by)
    values (b, 2099, 1, 'closed', 'manual', closed, admin_id);
  insert into public.reserve_funds(building_id) values (b) returning id into fund;
  insert into public.reserve_fund_transactions(fund_id, type, source, amount, date, period_year, period_month,
    reserve_rate_percent, issued_revenue, created_by)
    values (fund, 'deposit', 'monthly_accrual', 100000, '2099-01-31', 2099, 1, 10, 1000000, admin_id);

  -- CHECK 5: worked example — 1,100,001 − 100,000 = 1,000,001 → 333,401 (A, remainder) / 333,300 / 333,300.
  alloc := public.lock_profit_allocation(admin_id, lock_payload);
  select array_agg(amount order by amount desc) into amounts
    from public.building_profit_allocation_lines where allocation_id = (alloc->>'id')::uuid;
  if (alloc->>'distributable')::numeric <> 1000001 or (alloc->>'reserve_accrual')::numeric <> 100000
    or amounts <> array[333401, 333300, 333300]::numeric[] then
    raise exception 'CHECK 5 FAILED: % / %', alloc->>'distributable', amounts;
  end if;
  if (select amount from public.building_profit_allocation_lines
      where allocation_id = (alloc->>'id')::uuid and shareholder_id = a_id) <> 333401 then
    raise exception 'CHECK 5 FAILED: remainder went to the wrong shareholder';
  end if;
  raise notice 'CHECK 5 ok';

  -- CHECK 6: a replay returns the same allocation; a new lock without a reason is rejected.
  if public.lock_profit_allocation(admin_id, lock_payload)->>'id' <> alloc->>'id'
    or (select count(*) from public.building_profit_allocations where building_id = b) <> 1 then
    raise exception 'CHECK 6 FAILED: replay created a second allocation';
  end if;
  begin
    perform public.lock_profit_allocation(admin_id, lock_payload || jsonb_build_object('operation_id', gen_random_uuid()));
    raise exception 'CHECK 6 FAILED: second lock accepted';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_ALREADY_ALLOCATED' then raise exception 'CHECK 6 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 6 ok';
  end;

  -- CHECK 7 (negative): a report re-closed after the server read is rejected.
  begin
    perform public.lock_profit_allocation(admin_id, lock_payload || jsonb_build_object(
      'operation_id', gen_random_uuid(), 'expected_closed_at', closed + interval '1 second', 'supersede_reason', 'Sửa số liệu'));
    raise exception 'CHECK 7 FAILED: stale close accepted';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_REPORT_CHANGED' then raise exception 'CHECK 7 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 7 ok';
  end;

  -- CHECK 8: the assigned owner records A's full share; a retry is idempotent; one more VND is refused.
  dist_payload := jsonb_build_object(
    'building_id', b, 'period_year', 2099, 'period_month', 1, 'shareholder_id', a_id, 'amount', 333401,
    'paid_date', '2099-02-05', 'operation_id', gen_random_uuid(), 'reference', 'ck-001');
  dist := public.mutate_profit_distribution('create', null, dist_payload, owner_id);
  if public.mutate_profit_distribution('create', null, dist_payload, owner_id)->>'id' <> dist->>'id'
    or (select count(*) from public.building_profit_distributions where building_id = b) <> 1 then
    raise exception 'CHECK 8 FAILED: retry recorded twice';
  end if;
  begin
    perform public.mutate_profit_distribution('create', null, dist_payload || jsonb_build_object(
      'operation_id', gen_random_uuid(), 'amount', 1), owner_id);
    raise exception 'CHECK 8 FAILED: over-distribution accepted';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_OVER_DISTRIBUTED' then raise exception 'CHECK 8 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 8 ok';
  end;

  -- CHECK 9 (negative, then positive): no supersede over an active distribution; after the void it works and history stays.
  begin
    perform public.lock_profit_allocation(admin_id, lock_payload || jsonb_build_object(
      'operation_id', gen_random_uuid(), 'supersede_reason', 'Sửa số liệu'));
    raise exception 'CHECK 9 FAILED: superseded over a distribution';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_HAS_DISTRIBUTIONS' then raise exception 'CHECK 9 FAILED: %', sqlerrm; end if;
  end;
  perform public.mutate_profit_distribution('void', (dist->>'id')::uuid, jsonb_build_object('void_reason', 'Nhập nhầm'), owner_id);
  perform public.lock_profit_allocation(admin_id, lock_payload || jsonb_build_object(
    'operation_id', gen_random_uuid(), 'supersede_reason', 'Sửa số liệu'));
  if (select count(*) from public.building_profit_allocations where building_id = b) <> 2
    or (select count(*) from public.building_profit_allocations where building_id = b and superseded_at is null) <> 1
    or (select count(*) from public.building_profit_distributions where building_id = b and voided_at is not null) <> 1 then
    raise exception 'CHECK 9 FAILED: history not kept';
  end if;
  raise notice 'CHECK 9 ok';

  -- CHECK 10 (negative): ratios of an allocated month are frozen.
  begin
    perform public.save_profit_share_plan(admin_id, jsonb_build_object(
      'building_id', b, 'effective_year', 2099, 'effective_month', 1, 'operation_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('shareholder_id', a_id, 'ratio_bp', 10000, 'is_remainder_recipient', true))));
    raise exception 'CHECK 10 FAILED: plan changed under an allocation';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_PERIOD_ALLOCATED' then raise exception 'CHECK 10 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 10 ok';
  end;

  -- CHECK 11: every successful write left exactly one audit row; failed attempts left none.
  if (select count(*) from public.audit_events where building_id = b and action = 'building_profit_share_plan.saved') <> 2
    or (select count(*) from public.audit_events where building_id = b and action = 'building_profit_allocation.locked') <> 2
    or (select count(*) from public.audit_events where building_id = b and action = 'building_profit_distribution.recorded') <> 1
    or (select count(*) from public.audit_events where building_id = b and action = 'building_profit_distribution.voided') <> 1 then
    raise exception 'CHECK 11 FAILED: audit rows do not match';
  end if;
  raise notice 'CHECK 11 ok';
end $$;
rollback;
```

`operations_report_periods.auto_closed` (default `false`) and `reserve_allocation_mode` (default `'auto'`) have defaults (verified 2026-12-04). If any other insert needs a non-null column, add a fictional value; never change a CHECK expectation.

**Step 5:** Run `npx vitest run tests/server/profit-sharing`. Expected: PASS.

**Step 6:** Commit `feat(db): audited profit-sharing RPCs and rollback fixture (P06-3)` with the trailer. **Do not apply.**

---

### Task 8: Profit-sharing domain contract — capabilities, validators, DTOs, mappers and the split rule (P06-3)

**Files:**
- Modify: `app/utils/constants/permissions.ts` (`OWNER_CAPABILITIES` + `ADMIN_ONLY_CAPABILITIES`), `app/utils/constants/audit.ts` (actions + entity types)
- Create: `app/utils/profit-sharing/split.ts`, `app/utils/validators/profit-sharing.ts`, `app/types/profit-sharing.ts`, `app/utils/mappers/profit-sharing.ts`
- Test: `tests/utils/profit-sharing.test.ts` (new)

**Interfaces:**
- Produces:
  - Capabilities (R9): `'profit-sharing.read'`, `'profit-sharing.manage'` (save plans/ratios), `'profit-sharing.record'` in `OWNER_CAPABILITIES` (so admin too); `'profit-sharing.lock'` in `ADMIN_ONLY_CAPABILITIES`. Managers get none.
  - Audit: `BUILDING_PROFIT_SHARE_PLAN_SAVED: 'building_profit_share_plan.saved'`, `BUILDING_PROFIT_ALLOCATION_LOCKED: 'building_profit_allocation.locked'`, `BUILDING_PROFIT_DISTRIBUTION_RECORDED: 'building_profit_distribution.recorded'`, `BUILDING_PROFIT_DISTRIBUTION_VOIDED: 'building_profit_distribution.voided'`; entity types `'building_profit_share_plan' | 'building_profit_allocation' | 'building_profit_distribution'` added to the list at `audit.ts:162` (and to any label map there, Vietnamese: "Tỷ lệ chia lợi nhuận", "Chốt số chia lợi nhuận", "Khoản chi lợi nhuận").
  - `RATIO_TOTAL_BP = 10000`; `splitDistributable(amount: number, lines: readonly SplitLine[]): SplitResult[]`; `defaultRemainderIndex(lines: readonly { ratioBp: number }[]): number`; `percentToBp(input: string): number | null`; `formatBpPercent(bp: number): string`.
  - Validators: `profitShareQuerySchema`, `profitSharePlanSaveSchema` (+ `ProfitSharePlanSaveInput`), `profitAllocationLockSchema` (+ `ProfitAllocationLockInput`), `profitDistributionCreateSchema` (+ `ProfitDistributionCreateInput`), `profitDistributionVoidSchema`.
  - DTOs (`app/types/profit-sharing.ts`): `ProfitShareholder`, `ProfitSharePlanLine`, `ProfitSharePlan`, `ProfitAllocationLine`, `ProfitAllocation`, `ProfitDistribution`, `ProfitShareholderBalance`, `ProfitSharingPreview`, `ProfitSharingPeriod` (fields below).
  - Mappers: row types `ProfitShareholderRow`, `ProfitSharePlanRow`, `ProfitSharePlanLineRow`, `ProfitAllocationRow`, `ProfitAllocationLineRow`, `ProfitDistributionRow`; `mapProfitSharePlan(row, lines, names)`, `mapProfitAllocation(row, lines, names)`, `mapProfitDistribution(row, names)`, `mapProfitShareholder(row)` where `names: Map<string, string>` is shareholder id → display name. Numeric columns arrive as strings and are converted with `Number(…)`.

DTO shapes:

```ts
export interface ProfitShareholder { id: string, displayName: string, archived: boolean }
export interface ProfitSharePlanLine { shareholderId: string, displayName: string, ratioBp: number, isRemainderRecipient: boolean, position: number }
export interface ProfitSharePlan { id: string, effectiveYear: number, effectiveMonth: number, note: string | null, createdAt: string, lines: ProfitSharePlanLine[] }
export interface ProfitAllocationLine { shareholderId: string, displayName: string, ratioBp: number, amount: number, isRemainderRecipient: boolean }
export interface ProfitAllocation {
  id: string, planId: string, profitBasis: number, reserveAccrual: number, distributable: number,
  reportClosedAt: string, createdAt: string, supersededAt: string | null, supersedeReason: string | null, lines: ProfitAllocationLine[]
}
export interface ProfitDistribution {
  id: string, shareholderId: string, displayName: string, amount: number, paidDate: string,
  method: string | null, reference: string | null, note: string | null, createdAt: string, voidedAt: string | null, voidReason: string | null
}
export interface ProfitShareholderBalance { shareholderId: string, displayName: string, allocated: number, distributed: number, remaining: number }
export interface ProfitSharingPreview {
  profitBasis: number, reserveAccrual: number, reserveAccrualIsEstimated: boolean, distributable: number,
  cashNet: number | null, lines: ProfitAllocationLine[]
}
export interface ProfitSharingPeriod {
  buildingId: string, periodYear: number, periodMonth: number
  report: { status: 'open' | 'closed', closedAt: string | null, reopenedAfterAllocation: boolean }
  plan: ProfitSharePlan | null
  preview: ProfitSharingPreview | null
  allocation: ProfitAllocation | null
  history: ProfitAllocation[]
  distributions: ProfitDistribution[]
  balances: ProfitShareholderBalance[]
  shareholders: ProfitShareholder[]
}
```

**Step 1: Write the failing tests** `tests/utils/profit-sharing.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { hasCapability } from '../../app/utils/constants/permissions'
import { defaultRemainderIndex, formatBpPercent, percentToBp, splitDistributable } from '../../app/utils/profit-sharing/split'
import { profitDistributionCreateSchema, profitSharePlanSaveSchema } from '../../app/utils/validators/profit-sharing'
import { mapProfitAllocation } from '../../app/utils/mappers/profit-sharing'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const OP = 'eab7f3d0-57ec-47cc-a05a-9f6da429652a'
const lines = [
  { shareholderId: 'a', ratioBp: 3334, isRemainderRecipient: true },
  { shareholderId: 'b', ratioBp: 3333, isRemainderRecipient: false },
  { shareholderId: 'c', ratioBp: 3333, isRemainderRecipient: false },
]

describe('splitDistributable (mirrors public.profit_share_split)', () => {
  it('matches the SQL fixture worked example', () => {
    expect(splitDistributable(1_000_001, lines).map(line => line.amount)).toEqual([333_401, 333_300, 333_300])
  })

  it('always sums to the amount and gives the remainder to one line only', () => {
    const uneven = [
      { shareholderId: 'a', ratioBp: 1, isRemainderRecipient: false },
      { shareholderId: 'b', ratioBp: 6666, isRemainderRecipient: false },
      { shareholderId: 'c', ratioBp: 3333, isRemainderRecipient: true },
    ]
    for (const amount of [0, 1, 2, 7, 99, 10_000, 123_457, 999_999_999_999]) {
      const result = splitDistributable(amount, uneven)
      expect(result.reduce((sum, line) => sum + line.amount, 0)).toBe(amount)
      expect(result[0]!.amount).toBe(Math.floor(amount / 10_000))
    }
  })

  it('stays exact above 2^53 intermediate products', () => {
    expect(splitDistributable(999_999_999_999, [{ shareholderId: 'a', ratioBp: 9999, isRemainderRecipient: false }, { shareholderId: 'b', ratioBp: 1, isRemainderRecipient: true }]).map(line => line.amount))
      .toEqual([999_899_999_999, 100_000_000])
  })

  it('rejects negative or fractional amounts', () => {
    expect(() => splitDistributable(-1, lines)).toThrow(RangeError)
    expect(() => splitDistributable(1.5, lines)).toThrow(RangeError)
  })

  it('picks the largest ratio, first on ties, as the default remainder recipient', () => {
    expect(defaultRemainderIndex([{ ratioBp: 3333 }, { ratioBp: 3334 }, { ratioBp: 3333 }])).toBe(1)
    expect(defaultRemainderIndex([{ ratioBp: 5000 }, { ratioBp: 5000 }])).toBe(0)
  })

  it('converts percent text to basis points and back', () => {
    expect(percentToBp('33,33')).toBe(3333)
    expect(percentToBp('33.34')).toBe(3334)
    expect(percentToBp('100')).toBe(10000)
    expect(percentToBp('33.333')).toBeNull()
    expect(percentToBp('0')).toBeNull()
    expect(percentToBp('abc')).toBeNull()
    expect(formatBpPercent(3333)).toBe('33,33 %')
    expect(formatBpPercent(5000)).toBe('50 %')
  })
})

describe('profit sharing validators', () => {
  const plan = (overrides: Record<string, unknown> = {}) => ({
    building_id: B, effective_year: 2026, effective_month: 12, operation_id: OP,
    lines: [
      { display_name: 'Cổ đông A', ratio_bp: 6000, is_remainder_recipient: true },
      { display_name: 'Cổ đông B', ratio_bp: 4000, is_remainder_recipient: false },
    ],
    ...overrides,
  })

  it('accepts a 100 % plan with one remainder recipient', () => {
    expect(profitSharePlanSaveSchema.safeParse(plan()).success).toBe(true)
  })

  it.each([
    [{ lines: [{ display_name: 'A', ratio_bp: 9999, is_remainder_recipient: true }] }, 'Tổng tỷ lệ phải bằng 100%'],
    [{ lines: [{ display_name: 'A', ratio_bp: 5000, is_remainder_recipient: true }, { display_name: 'B', ratio_bp: 5000, is_remainder_recipient: true }] }, 'Chọn đúng một người nhận phần lẻ'],
    [{ lines: [{ display_name: 'A', ratio_bp: 5000, is_remainder_recipient: true }, { display_name: ' a ', ratio_bp: 5000, is_remainder_recipient: false }] }, 'Mỗi người chỉ xuất hiện một lần'],
    [{ lines: [{ ratio_bp: 10000, is_remainder_recipient: true }] }, 'Chọn người nhận hoặc nhập tên mới'],
  ])('rejects %j', (overrides, message) => {
    const result = profitSharePlanSaveSchema.safeParse(plan(overrides))
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain(message)
  })

  it('requires a positive whole-VND distribution with an operation id', () => {
    const base = { building_id: B, period_year: 2026, period_month: 11, shareholder_id: OP, operation_id: OP, amount: 1000, paid_date: '2026-12-05' }
    expect(profitDistributionCreateSchema.safeParse(base).success).toBe(true)
    expect(profitDistributionCreateSchema.safeParse({ ...base, amount: 0 }).success).toBe(false)
    expect(profitDistributionCreateSchema.safeParse({ ...base, amount: 10.5 }).success).toBe(false)
    expect(profitDistributionCreateSchema.safeParse({ ...base, operation_id: undefined }).success).toBe(false)
  })
})

describe('profit sharing capabilities and mappers', () => {
  it('grants read, plan editing and recording to owners, locking to admins only, nothing to managers', () => {
    const caps = ['profit-sharing.read', 'profit-sharing.manage', 'profit-sharing.record', 'profit-sharing.lock']
    expect(caps.map(c => hasCapability('admin', c))).toEqual([true, true, true, true])
    expect(caps.map(c => hasCapability('owner', c))).toEqual([true, true, true, false])
    expect(caps.map(c => hasCapability('manager', c))).toEqual([false, false, false, false])
    expect(caps.map(c => hasCapability('tenant', c))).toEqual([false, false, false, false])
  })

  it('maps numeric strings and shareholder names', () => {
    const allocation = mapProfitAllocation(
      { id: 'al-1', plan_id: 'p-1', profit_basis: '1100001', reserve_accrual: '100000', distributable: '1000001', report_closed_at: '2026-12-01T00:00:00Z', created_at: '2026-12-02T00:00:00Z', superseded_at: null, supersede_reason: null } as never,
      [{ shareholder_id: 'a', ratio_bp: 3334, amount: '333401', is_remainder_recipient: true }] as never,
      new Map([['a', 'Cổ đông A']]),
    )
    expect(allocation).toMatchObject({ distributable: 1_000_001, reserveAccrual: 100_000, lines: [{ displayName: 'Cổ đông A', amount: 333_401, isRemainderRecipient: true }] })
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/profit-sharing.test.ts`. Expected: FAIL.

**Step 3: Implement.**

`app/utils/profit-sharing/split.ts`:

```ts
export const RATIO_TOTAL_BP = 10_000

export interface SplitLine { shareholderId: string, ratioBp: number, isRemainderRecipient: boolean }
export interface SplitResult extends SplitLine { amount: number }

/**
 * Floors every share and gives the whole remainder to the remainder recipient, exactly like
 * `public.profit_share_split`. BigInt keeps `amount × ratio` exact above 2^53.
 */
export function splitDistributable(amount: number, lines: readonly SplitLine[]): SplitResult[] {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('amount must be a non-negative whole number')
  const shares = lines.map(line => ({ ...line, amount: Number((BigInt(amount) * BigInt(line.ratioBp)) / BigInt(RATIO_TOTAL_BP)) }))
  const remainder = amount - shares.reduce((sum, line) => sum + line.amount, 0)
  return shares.map(line => (line.isRemainderRecipient ? { ...line, amount: line.amount + remainder } : line))
}

export function defaultRemainderIndex(lines: readonly { ratioBp: number }[]): number {
  return lines.reduce((best, line, index) => (line.ratioBp > (lines[best]?.ratioBp ?? -1) ? index : best), 0)
}

/** "33,33" or "33.33" → 3333; more than two decimals, ≤ 0 or > 100 → null. */
export function percentToBp(input: string): number | null {
  const text = input.trim().replace(',', '.')
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null
  const bp = Math.round(Number(text) * 100)
  return bp >= 1 && bp <= RATIO_TOTAL_BP ? bp : null
}

export function formatBpPercent(bp: number): string {
  return `${(bp / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} %`
}
```

`app/utils/validators/profit-sharing.ts`:

```ts
import { z } from 'zod'
import { RATIO_TOTAL_BP } from '~/utils/profit-sharing/split'

const uuid = z.string().uuid('Mã không hợp lệ')
const periodYear = z.coerce.number().int().min(2000).max(2100)
const periodMonth = z.coerce.number().int().min(1).max(12)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const optionalText = (max: number) => z.string().trim().max(max).optional().transform(value => value || undefined)

export const profitShareQuerySchema = z.object({ building_id: uuid, period_year: periodYear, period_month: periodMonth })
export type ProfitShareQuery = z.infer<typeof profitShareQuerySchema>

const planLineSchema = z.object({
  shareholder_id: uuid.optional(),
  display_name: z.string().trim().min(1).max(120).optional(),
  ratio_bp: z.number().int().min(1).max(RATIO_TOTAL_BP),
  is_remainder_recipient: z.boolean(),
}).refine(line => Boolean(line.shareholder_id) !== Boolean(line.display_name), { message: 'Chọn người nhận hoặc nhập tên mới' })

export const profitSharePlanSaveSchema = z.object({
  building_id: uuid,
  effective_year: periodYear,
  effective_month: periodMonth,
  operation_id: uuid,
  note: optionalText(500),
  lines: z.array(planLineSchema).min(1, 'Cần ít nhất một người nhận').max(50),
}).superRefine((plan, ctx) => {
  if (plan.lines.reduce((sum, line) => sum + line.ratio_bp, 0) !== RATIO_TOTAL_BP) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Tổng tỷ lệ phải bằng 100%' })
  }
  if (plan.lines.filter(line => line.is_remainder_recipient).length !== 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Chọn đúng một người nhận phần lẻ' })
  }
  const keys = plan.lines.map(line => line.shareholder_id ?? `name:${line.display_name?.toLocaleLowerCase('vi')}`)
  if (new Set(keys).size !== keys.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Mỗi người chỉ xuất hiện một lần' })
  }
})
export type ProfitSharePlanSaveInput = z.infer<typeof profitSharePlanSaveSchema>

export const profitAllocationLockSchema = z.object({
  building_id: uuid, period_year: periodYear, period_month: periodMonth, operation_id: uuid,
  supersede_reason: optionalText(500),
})
export type ProfitAllocationLockInput = z.infer<typeof profitAllocationLockSchema>

export const profitDistributionCreateSchema = z.object({
  building_id: uuid, period_year: periodYear, period_month: periodMonth, shareholder_id: uuid, operation_id: uuid,
  amount: z.number().int('Số tiền phải là số nguyên').min(1, 'Số tiền phải lớn hơn 0').max(999_999_999_999),
  paid_date: isoDate,
  method: optionalText(100), reference: optionalText(100), note: optionalText(500),
})
export type ProfitDistributionCreateInput = z.infer<typeof profitDistributionCreateSchema>

export const profitDistributionVoidSchema = z.object({ void_reason: z.string().trim().min(1, 'Nhập lý do hủy').max(500) })
export type ProfitDistributionVoidInput = z.infer<typeof profitDistributionVoidSchema>
```

`app/utils/mappers/profit-sharing.ts`: row interfaces mirror the Task 6 columns (numeric columns typed `number | string`); every mapper converts with `Number(…)`, maps snake_case to the DTOs above, and resolves `displayName` through the `names` map (fallback `'Người nhận đã xóa'`). Plan lines are sorted by `position`; allocation lines by `amount` desc then `displayName`.

Permissions: append `'profit-sharing.read', 'profit-sharing.manage', 'profit-sharing.record'` to `OWNER_CAPABILITIES` (comment: "Profit sharing (D-08, R9): owners read, edit ratios and record payouts for assigned buildings; locking a month is admin-only.") and `'profit-sharing.lock'` to `ADMIN_ONLY_CAPABILITIES`.

**Step 4:** Run `npx vitest run tests/utils/profit-sharing.test.ts tests/server/utils/building-visibility-scope.test.ts tests/server/operations-report/permissions.test.ts tests/utils/audit-display.test.ts`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `feat(profit-sharing): domain contract, split rule and capabilities (P06-3)` with the trailer.

---

### Task 9: Profit-sharing repository, service and API (P06-3)

**Files:**
- Create: `server/repositories/profit-sharing.ts`, `server/services/profit-sharing/index.ts`, `server/services/profit-sharing/period.ts`
- Create: `server/api/profit-sharing/index.get.ts`, `server/api/profit-sharing/plans.post.ts`, `server/api/profit-sharing/allocations.post.ts`, `server/api/profit-sharing/distributions/index.post.ts`, `server/api/profit-sharing/distributions/[id]/void.post.ts`
- Test: `tests/server/profit-sharing/period.test.ts`, `tests/server/profit-sharing/service.test.ts`, `tests/server/profit-sharing/repository-errors.test.ts`

**Interfaces:**
- Consumes: Task 7 RPCs, Task 8 contract, `OperationsReportService.getReport`, `BuildingRepository.findById`, `assertBuildingScope`.
- Produces:
  - `ProfitSharingRepository`: `listShareholders(event, buildingId)`, `findEffectivePlan(event, buildingId, year, month)`, `listAllocations(event, buildingId, year, month)` (active first, then superseded newest first), `listDistributions(event, buildingId, year, month)` (newest first, voided included), `findDistribution(event, id) → { id, buildingId } | null`, `savePlan(event, actorId, input)`, `lockAllocation(event, actorId, payload)`, `mutateDistribution(event, args)`. Errors from RPCs are mapped by `throwProfitShareError`.
  - `buildProfitSharingPeriod(input: { query: ProfitShareQuery, report: OperationsReport, plan: ProfitSharePlan | null, allocations: ProfitAllocation[], distributions: ProfitDistribution[], shareholders: ProfitShareholder[] }): ProfitSharingPeriod` (pure).
  - `ProfitSharingService.getPeriod(event, user, query)`, `.savePlan(event, user, input)`, `.lockAllocation(event, user, input)`, `.recordDistribution(event, user, input)`, `.voidDistribution(event, user, id, input)`.
  - Routes: `GET /api/profit-sharing?building_id&period_year&period_month` → `{ data: ProfitSharingPeriod }`; `POST /api/profit-sharing/plans`; `POST /api/profit-sharing/allocations`; `POST /api/profit-sharing/distributions`; `POST /api/profit-sharing/distributions/:id/void`. Each POST returns `{ data: … }` of the mapped row.

**Step 1: Write the failing tests.**

`tests/server/profit-sharing/period.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { buildProfitSharingPeriod } from '../../../server/services/profit-sharing/period'

const query = { building_id: 'b-1', period_year: 2026, period_month: 11 }
const plan = {
  id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '',
  lines: [
    { shareholderId: 'a', displayName: 'A', ratioBp: 6000, isRemainderRecipient: true, position: 1 },
    { shareholderId: 'b', displayName: 'B', ratioBp: 4000, isRemainderRecipient: false, position: 2 },
  ],
}
const report = (overrides: Record<string, unknown> = {}) => ({
  metrics: { profitByRevenue: 10_000_001 },
  reserveFund: { monthlyAccrual: 0, monthlyAccrualEstimated: 1_000_000 },
  finance: { cashFlow: { net: 5_000_000 } },
  closure: { status: 'open', closedAt: null },
  ...overrides,
}) as never

describe('buildProfitSharingPeriod', () => {
  it('previews an open month with the estimated reserve and the split rule', () => {
    const view = buildProfitSharingPeriod({ query, report: report(), plan, allocations: [], distributions: [], shareholders: [] })
    expect(view.preview).toMatchObject({ profitBasis: 10_000_001, reserveAccrual: 1_000_000, reserveAccrualIsEstimated: true, distributable: 9_000_001, cashNet: 5_000_000 })
    expect(view.preview!.lines.map(line => line.amount)).toEqual([5_400_001, 3_600_000])
    expect(view.allocation).toBeNull()
  })

  it('floors a loss at zero and has no preview without a plan', () => {
    expect(buildProfitSharingPeriod({ query, report: report({ metrics: { profitByRevenue: -5 } }), plan, allocations: [], distributions: [], shareholders: [] }).preview!.distributable).toBe(0)
    expect(buildProfitSharingPeriod({ query, report: report(), plan: null, allocations: [], distributions: [], shareholders: [] }).preview).toBeNull()
  })

  it('uses the applied accrual once closed and flags a report reopened or re-closed after the lock', () => {
    const allocation = {
      id: 'al-1', planId: 'p-1', profitBasis: 10_000_001, reserveAccrual: 900_000, distributable: 9_100_001,
      reportClosedAt: '2026-12-01T00:00:00.000000+00:00', createdAt: '', supersededAt: null, supersedeReason: null,
      lines: [{ shareholderId: 'a', displayName: 'A', ratioBp: 6000, amount: 5_460_001, isRemainderRecipient: true }],
    }
    const closedLater = report({ closure: { status: 'closed', closedAt: '2026-12-03T00:00:00Z' }, reserveFund: { monthlyAccrual: 900_000, monthlyAccrualEstimated: 0 } })
    const view = buildProfitSharingPeriod({
      query, report: closedLater, plan, allocations: [allocation, { ...allocation, id: 'old', supersededAt: '2026-12-02T00:00:00Z' }],
      distributions: [
        { id: 'd-1', shareholderId: 'a', displayName: 'A', amount: 460_001, paidDate: '2026-12-05', method: null, reference: null, note: null, createdAt: '', voidedAt: null, voidReason: null },
        { id: 'd-2', shareholderId: 'a', displayName: 'A', amount: 1_000, paidDate: '2026-12-05', method: null, reference: null, note: null, createdAt: '', voidedAt: '2026-12-06', voidReason: 'Nhập nhầm' },
      ],
      shareholders: [],
    })
    expect(view.preview!.reserveAccrualIsEstimated).toBe(false)
    expect(view.report.reopenedAfterAllocation).toBe(true)
    expect(view.allocation!.id).toBe('al-1')
    expect(view.history.map(item => item.id)).toEqual(['old'])
    expect(view.balances).toEqual([{ shareholderId: 'a', displayName: 'A', allocated: 5_460_001, distributed: 460_001, remaining: 5_000_000 }])
  })

  it('does not flag the same close instant written in another ISO format', () => {
    const view = buildProfitSharingPeriod({
      query, report: report({ closure: { status: 'closed', closedAt: '2026-12-01T00:00:00Z' } }), plan,
      allocations: [{ id: 'al-1', planId: 'p-1', profitBasis: 0, reserveAccrual: 0, distributable: 0, reportClosedAt: '2026-12-01T00:00:00.000000+00:00', createdAt: '', supersededAt: null, supersedeReason: null, lines: [] }],
      distributions: [], shareholders: [],
    })
    expect(view.report.reopenedAfterAllocation).toBe(false)
  })
})
```

`tests/server/profit-sharing/service.test.ts` (mock style of `tests/server/operations-report/other-income-service.test.ts`):

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { can } from '../../../server/utils/permissions'

const m = vi.hoisted(() => ({
  assertBuildingScope: vi.fn(), findBuilding: vi.fn(), getReport: vi.fn(),
  repo: {
    listShareholders: vi.fn(), findEffectivePlan: vi.fn(), listAllocations: vi.fn(), listDistributions: vi.fn(),
    findDistribution: vi.fn(), savePlan: vi.fn(), lockAllocation: vi.fn(), mutateDistribution: vi.fn(),
  },
}))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope: m.assertBuildingScope }))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: { findById: m.findBuilding } }))
vi.mock('../../../server/services/operations-report/report', () => ({ OperationsReportService: { getReport: m.getReport } }))
vi.mock('../../../server/repositories/profit-sharing', () => ({ ProfitSharingRepository: m.repo }))

const event = { context: {} } as never
const admin = { id: 'ad-1', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'm-1', app_metadata: { role: 'manager' } } as AuthUser
const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const OP = 'eab7f3d0-57ec-47cc-a05a-9f6da429652a'
const query = { building_id: B, period_year: 2026, period_month: 11 }
const closedReport = {
  metrics: { profitByRevenue: 1_100_000.6, issuedRevenue: 2_000_000, otherIncomeProfitTotal: 0, totalOperatingRevenue: 2_000_000, totalExpense: 899_999.4 },
  reserveFund: { effectiveRatePercent: 10, monthlyAccrual: 100_000, monthlyAccrualEstimated: 0 },
  finance: { cashFlow: { net: 900_000 } },
  closure: { status: 'closed', closedAt: '2026-12-01T00:00:00.123456+00:00' },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', can)
  m.findBuilding.mockResolvedValue({ id: B, isQa: false })
  m.assertBuildingScope.mockResolvedValue(undefined)
  m.getReport.mockResolvedValue(closedReport)
  for (const fn of Object.values(m.repo)) fn.mockResolvedValue(null)
  m.repo.listShareholders.mockResolvedValue([])
  m.repo.listAllocations.mockResolvedValue([])
  m.repo.listDistributions.mockResolvedValue([])
})

const load = async () => (await import('../../../server/services/profit-sharing')).ProfitSharingService

describe('ProfitSharingService', () => {
  it('rejects managers before any read', async () => {
    const service = await load()
    await expect(service.getPeriod(event, manager, query)).rejects.toMatchObject({ statusCode: 403 })
    expect(m.assertBuildingScope).not.toHaveBeenCalled()
    expect(m.getReport).not.toHaveBeenCalled()
  })

  it('checks building scope before reading profit data', async () => {
    m.assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    const service = await load()
    await expect(service.getPeriod(event, owner, query)).rejects.toMatchObject({ statusCode: 403 })
    for (const fn of Object.values(m.repo)) expect(fn).not.toHaveBeenCalled()
    expect(m.getReport).not.toHaveBeenCalled()
  })

  it('reads a QA building report with the QA data scope', async () => {
    m.findBuilding.mockResolvedValue({ id: B, isQa: true })
    const service = await load()
    await service.getPeriod(event, admin, query)
    expect(m.getReport).toHaveBeenCalledWith(event, admin, { ...query, data_scope: 'qa' })
  })

  it('locks with the server-derived basis and the close instant it read', async () => {
    const service = await load()
    await service.lockAllocation(event, admin, { ...query, operation_id: OP, supersede_reason: undefined })
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, admin, B, 'write')
    expect(m.repo.lockAllocation).toHaveBeenCalledWith(event, admin.id, expect.objectContaining({
      building_id: B, period_year: 2026, period_month: 11, operation_id: OP,
      profit_basis: 1_100_001, expected_closed_at: '2026-12-01T00:00:00.123456+00:00',
      basis: expect.objectContaining({ profitByRevenue: 1_100_000.6, reserveRatePercent: 10, cashNet: 900_000 }),
    }))
  })

  it('refuses to lock an open report without calling the RPC', async () => {
    m.getReport.mockResolvedValue({ ...closedReport, closure: { status: 'open', closedAt: null } })
    const service = await load()
    await expect(service.lockAllocation(event, admin, { ...query, operation_id: OP })).rejects.toMatchObject({ statusCode: 409 })
    expect(m.repo.lockAllocation).not.toHaveBeenCalled()
  })

  it('lets owners save plans and record, but not lock (R9)', async () => {
    const service = await load()
    await expect(service.lockAllocation(event, owner, { ...query, operation_id: OP })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.repo.lockAllocation).not.toHaveBeenCalled()
    const plan = { building_id: B, effective_year: 2026, effective_month: 11, operation_id: OP, lines: [] } as never
    await service.savePlan(event, owner, plan)
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, owner, B, 'write')
    expect(m.repo.savePlan).toHaveBeenCalledWith(event, owner.id, plan)
    await expect(service.savePlan(event, manager, plan)).rejects.toMatchObject({ statusCode: 403 })
    const input = { ...query, shareholder_id: OP, operation_id: OP, amount: 1000, paid_date: '2026-12-05' }
    await service.recordDistribution(event, owner, input)
    await service.recordDistribution(event, owner, input)
    expect(m.repo.mutateDistribution.mock.calls[0]).toEqual(m.repo.mutateDistribution.mock.calls[1])
    expect(m.repo.mutateDistribution).toHaveBeenCalledWith(event, { p_action: 'create', p_distribution_id: null, p_payload: input, p_actor_id: owner.id })
  })

  it('voids only inside the caller scope', async () => {
    m.repo.findDistribution.mockResolvedValue({ id: 'd-1', buildingId: 'other' })
    m.assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    const service = await load()
    await expect(service.voidDistribution(event, owner, 'd-1', { void_reason: 'Nhập nhầm' })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, owner, 'other', 'write')
    expect(m.repo.mutateDistribution).not.toHaveBeenCalled()
  })
})
```

`tests/server/profit-sharing/repository-errors.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

beforeEach(() => rpc.mockReset())

describe('ProfitSharingRepository error mapping', () => {
  it.each([
    ['PROFIT_SHARE_OVER_DISTRIBUTED', 409],
    ['PROFIT_SHARE_HAS_DISTRIBUTIONS', 409],
    ['PROFIT_SHARE_REPORT_CHANGED', 409],
    ['PROFIT_SHARE_FORBIDDEN', 403],
    ['PROFIT_SHARE_NOT_FOUND', 404],
    ['PROFIT_SHARE_SHAREHOLDER_NOT_FOUND', 404],
    ['PROFIT_SHARE_INVALID', 422],
  ])('maps %s to %i with the code as reason', async (code, status) => {
    rpc.mockResolvedValue({ data: null, error: { message: code } })
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    const error = await ProfitSharingRepository.mutateDistribution({} as never, { p_action: 'void', p_distribution_id: 'd-1', p_payload: { void_reason: 'x' }, p_actor_id: 'u' })
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ statusCode: status })
    if (status === 409) expect(JSON.stringify(error)).toContain(code)
  })

  it('hides unknown database errors behind the generic 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for table audit_events' } })
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    await expect(ProfitSharingRepository.lockAllocation({} as never, 'u', {} as never)).rejects.toMatchObject({ statusCode: 500 })
  })
})
```

**Step 2:** Run `npx vitest run tests/server/profit-sharing`. Expected: the two migration tests PASS, the three new files FAIL.

**Step 3: Implement.**

`server/repositories/profit-sharing.ts` — local typed client (pattern of `operations-report/other-incomes.ts`): declare `ProfitSharingDatabase` with the six tables (`Row` = Task 8 row types, `Insert: never`, `Update: never`, `Relationships: []`) and the three mutating functions (`Args` as in Task 7, `Returns: unknown`). Reads use separate queries (no embedding):
- `findEffectivePlan`: `.from('building_profit_share_plans').select('*').eq('building_id', id).is('voided_at', null).or(\`effective_year.lt.${year},and(effective_year.eq.${year},effective_month.lte.${month})\`).order('effective_year', { ascending: false }).order('effective_month', { ascending: false }).limit(1).maybeSingle()`, then its lines by `plan_id`, then names from `listShareholders`.
- `listAllocations`: rows by building/year/month ordered `superseded_at` nulls first, then `created_at` desc; lines with `.in('allocation_id', ids)`.
- `listDistributions`: rows by building/year/month ordered `created_at` desc.
- `findDistribution`: `select('id, building_id')`.
- Mutations call `.rpc('save_profit_share_plan', { p_actor_id, p_payload })`, `.rpc('lock_profit_allocation', …)`, `.rpc('mutate_profit_distribution', args)`, map the returned JSON with Task 8 mappers (lines from `data.lines`).

```ts
const CONFLICTS: Record<string, string> = {
  PROFIT_SHARE_RATIO_TOTAL: 'Tổng tỷ lệ phải bằng 100%.',
  PROFIT_SHARE_PERIOD_ALLOCATED: 'Tháng này hoặc một tháng sau đó đã chốt số chia, nên không đổi được tỷ lệ áp dụng từ tháng này.',
  PROFIT_SHARE_REPORT_OPEN: 'Báo cáo tháng chưa chốt. Chốt báo cáo trước khi chốt số chia.',
  PROFIT_SHARE_REPORT_CHANGED: 'Báo cáo vừa được mở lại hoặc chốt lại. Tải lại để xem số mới.',
  PROFIT_SHARE_NO_PLAN: 'Chưa có tỷ lệ chia áp dụng cho tháng này.',
  PROFIT_SHARE_ALREADY_ALLOCATED: 'Tháng này đã chốt số chia. Nhập lý do để chốt lại.',
  PROFIT_SHARE_HAS_DISTRIBUTIONS: 'Đã ghi nhận khoản chi cho tháng này. Hủy các khoản chi trước khi chốt lại.',
  PROFIT_SHARE_NOT_ALLOCATED: 'Tháng này chưa chốt số chia.',
  PROFIT_SHARE_OVER_DISTRIBUTED: 'Số tiền vượt phần còn lại của người nhận.',
  PROFIT_SHARE_VOIDED: 'Khoản chi đã được hủy trước đó.',
  PROFIT_SHARE_OPERATION_CONFLICT: 'Mã thao tác đã được dùng cho một thao tác khác.',
}

export function throwProfitShareError(error: { message: string }, context: string): never {
  const reason = error.message
  if (Object.hasOwn(CONFLICTS, reason)) throwConflict(CONFLICTS[reason], { reason })
  if (reason === 'PROFIT_SHARE_FORBIDDEN') throwForbidden('Không có quyền thao tác chia lợi nhuận của tòa nhà này')
  if (reason === 'PROFIT_SHARE_NOT_FOUND' || reason === 'PROFIT_SHARE_SHAREHOLDER_NOT_FOUND') throwNotFound('Không tìm thấy tòa nhà, người nhận hoặc khoản chi')
  if (reason === 'PROFIT_SHARE_INVALID') throwValidationError('Dữ liệu chia lợi nhuận không hợp lệ')
  throwDbError(error, context)
}
```

`server/services/profit-sharing/period.ts` — `buildProfitSharingPeriod`:
- `closed = report.closure.status === 'closed'`; `reserveAccrual = closed ? report.reserveFund?.monthlyAccrual ?? 0 : report.reserveFund?.monthlyAccrualEstimated ?? 0`; `reserveAccrualIsEstimated = !closed`.
- `profitBasis = Math.round(report.metrics.profitByRevenue)`; `distributable = Math.max(profitBasis - reserveAccrual, 0)`.
- `preview = plan ? { …, cashNet: report.finance?.cashFlow.net ?? null, lines: splitDistributable(distributable, plan.lines).map(line => ({ …, displayName })) } : null`.
- `allocation = allocations.find(a => !a.supersededAt) ?? null`; `history = allocations.filter(a => a.supersededAt)`.
- `reopenedAfterAllocation = Boolean(allocation) && (!closed || Date.parse(report.closure.closedAt!) !== Date.parse(allocation!.reportClosedAt))` — compare instants, not strings.
- `balances` = allocation lines minus the sum of non-voided distributions per shareholder; empty without an allocation.

`server/services/profit-sharing/index.ts`:

```ts
async function requireBuilding(event: H3Event, user: AuthUser, buildingId: string, mode: 'read' | 'write') {
  await assertBuildingScope(event, user, buildingId, mode)
  const building = await BuildingRepository.findById(event, buildingId)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  return building
}

// QA buildings are reported under the QA data scope (admin-only, D-12); everything else under `real`.
function reportFor(event: H3Event, user: AuthUser, building: Building, query: ProfitShareQuery) {
  return OperationsReportService.getReport(event, user, { ...query, data_scope: building.isQa ? 'qa' : 'real' })
}

export const ProfitSharingService = {
  async getPeriod(event: H3Event, user: AuthUser, query: ProfitShareQuery): Promise<ProfitSharingPeriod> {
    requireCapability(user, 'profit-sharing.read', 'Không có quyền xem chia lợi nhuận')
    const building = await requireBuilding(event, user, query.building_id, 'read')
    const [report, plan, allocations, distributions, shareholders] = await Promise.all([
      reportFor(event, user, building, query),
      ProfitSharingRepository.findEffectivePlan(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listAllocations(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listDistributions(event, building.id, query.period_year, query.period_month),
      ProfitSharingRepository.listShareholders(event, building.id),
    ])
    return buildProfitSharingPeriod({ query, report, plan, allocations, distributions, shareholders })
  },

  async savePlan(event: H3Event, user: AuthUser, input: ProfitSharePlanSaveInput): Promise<ProfitSharePlan> {
    requireCapability(user, 'profit-sharing.manage', 'Không có quyền đổi tỷ lệ chia lợi nhuận')
    await requireBuilding(event, user, input.building_id, 'write')
    return ProfitSharingRepository.savePlan(event, user.id, input)
  },

  async lockAllocation(event: H3Event, user: AuthUser, input: ProfitAllocationLockInput): Promise<ProfitAllocation> {
    requireCapability(user, 'profit-sharing.lock', 'Chỉ quản trị viên được chốt số chia lợi nhuận')
    const building = await requireBuilding(event, user, input.building_id, 'write')
    const report = await reportFor(event, user, building, input)
    if (report.closure.status !== 'closed' || !report.closure.closedAt) {
      throwConflict('Báo cáo tháng chưa chốt. Chốt báo cáo trước khi chốt số chia.', { reason: 'PROFIT_SHARE_REPORT_OPEN' })
    }
    const metrics = report.metrics
    return ProfitSharingRepository.lockAllocation(event, user.id, {
      building_id: input.building_id, period_year: input.period_year, period_month: input.period_month,
      operation_id: input.operation_id, supersede_reason: input.supersede_reason,
      // Prepaid allocations can leave sub-VND fractions; the stored basis is whole VND.
      profit_basis: Math.round(metrics.profitByRevenue),
      basis: {
        issuedRevenue: metrics.issuedRevenue, otherIncomeProfitTotal: metrics.otherIncomeProfitTotal,
        totalOperatingRevenue: metrics.totalOperatingRevenue, totalExpense: metrics.totalExpense,
        profitByRevenue: metrics.profitByRevenue, reserveRatePercent: report.reserveFund?.effectiveRatePercent ?? null,
        cashNet: report.finance?.cashFlow.net ?? null,
      },
      expected_closed_at: report.closure.closedAt,
    })
  },

  async recordDistribution(event: H3Event, user: AuthUser, input: ProfitDistributionCreateInput): Promise<ProfitDistribution> {
    requireCapability(user, 'profit-sharing.record', 'Không có quyền ghi nhận chi lợi nhuận')
    await requireBuilding(event, user, input.building_id, 'write')
    return ProfitSharingRepository.mutateDistribution(event, { p_action: 'create', p_distribution_id: null, p_payload: input, p_actor_id: user.id })
  },

  async voidDistribution(event: H3Event, user: AuthUser, id: string, input: ProfitDistributionVoidInput): Promise<ProfitDistribution> {
    requireCapability(user, 'profit-sharing.record', 'Không có quyền hủy khoản chi lợi nhuận')
    const row = await ProfitSharingRepository.findDistribution(event, id)
    if (!row) throwNotFound('Không tìm thấy khoản chi')
    await assertBuildingScope(event, user, row.buildingId, 'write')
    return ProfitSharingRepository.mutateDistribution(event, { p_action: 'void', p_distribution_id: id, p_payload: input, p_actor_id: user.id })
  },
}
```

Imports: `H3Event` (`h3`), `AuthUser`, `Building`, the Task 8 DTOs and input types, `BuildingRepository`, `OperationsReportService` (`../operations-report/report`), `ProfitSharingRepository`, `assertBuildingScope` (`../../utils/scope`) and `buildProfitSharingPeriod` (`./period`). `ProfitSharingRepository.savePlan` / `lockAllocation` / `mutateDistribution` return the mapped `ProfitSharePlan` / `ProfitAllocation` / `ProfitDistribution`.

API handlers — pattern for each (`parseQuery` for GET, `parseBody` for POST, `requireAuth`, service, `{ data }`):

```ts
// server/api/profit-sharing/distributions/[id]/void.post.ts
import { z } from 'zod'
import { profitDistributionVoidSchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success) throwValidationError('Mã khoản chi không hợp lệ')
  const input = await parseBody(event, profitDistributionVoidSchema)
  return { data: await ProfitSharingService.voidDistribution(event, user, id.data, input) }
})
```

**Step 4:** Run `npx vitest run tests/server/profit-sharing tests/utils/profit-sharing.test.ts tests/server/operations-report`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `feat(profit-sharing): scoped service and audited API (P06-3)` with the trailer.

---

### Task 10: Profit-sharing composable and read-only section (P06-3, UI)

**Files:**
- Create: `app/composables/operations-report/useProfitSharing.ts`, `app/components/operations-report/OperationsProfitShareSection.vue`
- Test: `tests/composables/profit-sharing.test.ts`, `tests/components/operations-report/OperationsProfitShareSection.test.ts`

**Interfaces:**
- Consumes: Task 9 routes, Task 8 DTOs/inputs, `formatCurrency` (`~/utils/format/currency`), `formatBpPercent`, `getApiErrorMessage` (`~/utils/api-error`).
- Produces:
  - `useProfitSharing(context: Ref<{ buildingId: string | null, periodYear: number, periodMonth: number }>) → { canRead, canManage, canLock, canRecord, view, isLoading, errorMessage, busy, refresh, savePlan(input), lockAllocation(input), recordDistribution(input), voidDistribution(id, input) }`. Never fetches without `profit-sharing.read` or a building; every mutation refreshes the view and keeps `busy` true until it settles; errors propagate to the caller (the modals show them).
  - `<OperationsProfitShareSection :view :loading :error :can-manage :can-lock :can-record :busy @edit-plan @lock @relock @record="shareholderId" @void="distributionId" @retry />` — presentational, no fetching.

**Step 1: Write the failing tests.**

`tests/composables/profit-sharing.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { hasCapability } from '../../app/utils/constants/permissions'

const data = ref<{ data: unknown } | undefined>(undefined)
const refresh = vi.fn()
const fetchMock = vi.fn()
const role = ref<'admin' | 'owner' | 'manager'>('owner')

beforeEach(() => {
  vi.resetModules()
  refresh.mockReset().mockResolvedValue(undefined)
  fetchMock.mockReset().mockResolvedValue({ data: { id: 'x' } })
  data.value = undefined
  role.value = 'owner'
  vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => hasCapability(role.value, capability) }))
  vi.stubGlobal('useFetch', () => ({ data, status: ref('idle'), error: ref(null), refresh }))
  vi.stubGlobal('apiFetch', fetchMock)
})

const context = ref({ buildingId: 'b-1' as string | null, periodYear: 2026, periodMonth: 11 })
const load = async () => (await import('../../app/composables/operations-report/useProfitSharing')).useProfitSharing(context)

describe('useProfitSharing', () => {
  it('loads for owners and reloads when the period changes', async () => {
    const state = await load()
    expect(state.canRecord.value).toBe(true)
    expect(state.canManage.value).toBe(true)
    expect(state.canLock.value).toBe(false)
    expect(refresh).toHaveBeenCalledTimes(1)
    context.value = { ...context.value, periodMonth: 10 }
    await nextTick()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('never fetches for managers', async () => {
    role.value = 'manager'
    await load()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('posts a distribution with the caller operation id, refreshes and releases busy', async () => {
    const state = await load()
    refresh.mockClear()
    const input = { building_id: 'b-1', period_year: 2026, period_month: 11, shareholder_id: 's-1', operation_id: 'op-1', amount: 1000, paid_date: '2026-12-05' }
    const pending = state.recordDistribution(input)
    expect(state.busy.value).toBe(true)
    await pending
    expect(fetchMock).toHaveBeenCalledWith('/api/profit-sharing/distributions', { method: 'POST', body: input })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(state.busy.value).toBe(false)
  })

  it('releases busy and rethrows when a mutation fails', async () => {
    const state = await load()
    fetchMock.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 409 }))
    await expect(state.voidDistribution('d-1', { void_reason: 'Nhập nhầm' })).rejects.toMatchObject({ statusCode: 409 })
    expect(state.busy.value).toBe(false)
  })
})
```

`tests/components/operations-report/OperationsProfitShareSection.test.ts`:

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OperationsProfitShareSection from '~/components/operations-report/OperationsProfitShareSection.vue'
import { formatCurrency } from '~/utils/format/currency'

const stubs = {
  UiSurfacePanel: { template: '<section><slot /></section>' },
  UiAlert: { props: ['severity'], template: '<div role="alert" :data-severity="severity"><slot /></div>' },
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  UiSkeleton: { template: '<div data-test="skeleton" />' },
  UiEmptyState: { props: ['title', 'description'], template: '<div data-test="empty">{{ title }}<slot /><slot name="action" /></div>' },
}
const line = (id: string, name: string, ratioBp: number, amount: number, isRemainderRecipient = false) => ({ shareholderId: id, displayName: name, ratioBp, amount, isRemainderRecipient })
const plan = { id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '', lines: [
  { shareholderId: 'a', displayName: 'Cổ đông A', ratioBp: 6000, isRemainderRecipient: true, position: 1 },
  { shareholderId: 'b', displayName: 'Cổ đông B', ratioBp: 4000, isRemainderRecipient: false, position: 2 },
] }
const base = {
  buildingId: 'b-1', periodYear: 2026, periodMonth: 11,
  report: { status: 'closed' as const, closedAt: '2026-12-01T00:00:00Z', reopenedAfterAllocation: false },
  plan,
  preview: { profitBasis: 10_000_001, reserveAccrual: 1_000_000, reserveAccrualIsEstimated: false, distributable: 9_000_001, cashNet: 5_000_000,
    lines: [line('a', 'Cổ đông A', 6000, 5_400_001, true), line('b', 'Cổ đông B', 4000, 3_600_000)] },
  allocation: null, history: [], distributions: [], balances: [], shareholders: [],
}
const allocated = {
  ...base,
  allocation: { id: 'al-1', planId: 'p-1', profitBasis: 10_000_001, reserveAccrual: 1_000_000, distributable: 9_000_001, reportClosedAt: '2026-12-01T00:00:00Z', createdAt: '', supersededAt: null, supersedeReason: null, lines: base.preview.lines },
  balances: [
    { shareholderId: 'a', displayName: 'Cổ đông A', allocated: 5_400_001, distributed: 5_400_001, remaining: 0 },
    { shareholderId: 'b', displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 0, remaining: 3_600_000 },
  ],
}
const mountWith = (props: Record<string, unknown>) => mount(OperationsProfitShareSection, {
  props: { view: base, loading: false, error: null, canManage: false, canLock: false, canRecord: true, busy: false, ...props },
  global: { stubs },
})

describe('OperationsProfitShareSection', () => {
  it('shows a skeleton while loading and a retryable error', async () => {
    expect(mountWith({ view: null, loading: true }).find('[data-test="skeleton"]').exists()).toBe(true)
    const failed = mountWith({ view: null, error: 'Không tải được phần chia lợi nhuận.' })
    expect(failed.text()).toContain('Không tải được phần chia lợi nhuận.')
    await failed.get('[data-test="profit-retry"]').trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
  })

  it('offers plan setup only to plan editors when no plan applies', () => {
    expect(mountWith({ view: { ...base, plan: null, preview: null }, canManage: true }).find('[data-test="profit-edit-plan"]').exists()).toBe(true)
    const owner = mountWith({ view: { ...base, plan: null, preview: null } })
    expect(owner.text()).toContain('Chưa có tỷ lệ chia cho tháng này')
    expect(owner.find('[data-test="profit-edit-plan"]').exists()).toBe(false)
  })

  it('labels an unlocked month as provisional and lets lockers lock a closed report', async () => {
    expect(mountWith({ canManage: true }).find('[data-test="profit-lock"]').exists()).toBe(false)
    const wrapper = mountWith({ canManage: true, canLock: true })
    expect(wrapper.text()).toContain('Tạm tính')
    expect(wrapper.text()).toContain(formatCurrency(5_400_001))
    expect(wrapper.find('[data-test="profit-record"]').exists()).toBe(false)
    await wrapper.get('[data-test="profit-lock"]').trigger('click')
    expect(wrapper.emitted('lock')).toHaveLength(1)
    const open = mountWith({ canManage: true, canLock: true, view: { ...base, report: { ...base.report, status: 'open', closedAt: null } } })
    expect(open.find('[data-test="profit-lock"]').exists()).toBe(false)
    expect(open.text()).toContain('Chốt báo cáo tháng trước khi chốt số chia.')
  })

  it('shows balances and only offers recording where money remains', async () => {
    const wrapper = mountWith({ view: allocated })
    const buttons = wrapper.findAll('[data-test="profit-record"]')
    expect(buttons).toHaveLength(1)
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('record')?.[0]).toEqual(['b'])
    expect(wrapper.text()).toContain(formatCurrency(3_600_000))
    expect(mountWith({ view: allocated, canRecord: false }).find('[data-test="profit-record"]').exists()).toBe(false)
  })

  it('warns when cash is below the distributable amount and when the report changed after the lock', () => {
    expect(mountWith({ view: { ...base, preview: { ...base.preview, cashNet: 1 } } }).text()).toContain('Tiền thu thực tế trong tháng thấp hơn số được chia.')
    const changed = mountWith({ view: { ...allocated, report: { ...allocated.report, reopenedAfterAllocation: true } } })
    expect(changed.get('[data-severity="warning"]').text()).toContain('Báo cáo đã thay đổi sau khi chốt số chia')
  })

  it('lists voided distributions with their reason and no void action', () => {
    const view = { ...allocated, distributions: [
      { id: 'd-1', shareholderId: 'a', displayName: 'Cổ đông A', amount: 5_400_001, paidDate: '2026-12-05', method: 'Chuyển khoản', reference: 'CK-001', note: null, createdAt: '', voidedAt: null, voidReason: null },
      { id: 'd-0', shareholderId: 'a', displayName: 'Cổ đông A', amount: 1_000, paidDate: '2026-12-04', method: null, reference: null, note: null, createdAt: '', voidedAt: '2026-12-04', voidReason: 'Nhập nhầm' },
    ] }
    const wrapper = mountWith({ view })
    expect(wrapper.findAll('[data-test="profit-void"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('Đã hủy: Nhập nhầm')
  })
})
```

**Step 2:** Run `npx vitest run tests/composables/profit-sharing.test.ts tests/components/operations-report/OperationsProfitShareSection.test.ts`. Expected: FAIL.

**Step 3: Implement.**

`useProfitSharing.ts`:

```ts
import type { Ref } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { ProfitAllocation, ProfitDistribution, ProfitSharePlan, ProfitSharingPeriod } from '~/types/profit-sharing'
import type {
  ProfitAllocationLockInput,
  ProfitDistributionCreateInput,
  ProfitDistributionVoidInput,
  ProfitSharePlanSaveInput,
} from '~/utils/validators/profit-sharing'
import { getApiErrorMessage } from '~/utils/api-error'

export interface ProfitSharingContext { buildingId: string | null, periodYear: number, periodMonth: number }

export function useProfitSharing(context: Ref<ProfitSharingContext>) {
  const auth = useAuthStore()
  const canRead = computed(() => auth.can('profit-sharing.read'))
  const canManage = computed(() => auth.can('profit-sharing.manage'))
  const canLock = computed(() => auth.can('profit-sharing.lock'))
  const canRecord = computed(() => auth.can('profit-sharing.record'))

  const query = computed(() => ({
    building_id: context.value.buildingId ?? '',
    period_year: context.value.periodYear,
    period_month: context.value.periodMonth,
  }))
  const { data, status, error, refresh } = useFetch<ApiSuccess<ProfitSharingPeriod>>('/api/profit-sharing', {
    query, immediate: false, watch: false,
  })
  watch(query, () => {
    if (!canRead.value || !context.value.buildingId) {
      data.value = undefined
      return
    }
    void refresh()
  }, { immediate: true })

  const view = computed(() => data.value?.data ?? null)
  const isLoading = computed(() => status.value === 'pending')
  const errorMessage = computed(() => (error.value ? getApiErrorMessage(error.value, 'Không tải được phần chia lợi nhuận.') : null))
  const busy = ref(false)

  async function run<T>(request: () => Promise<ApiSuccess<T>>): Promise<T> {
    busy.value = true
    try {
      const res = await request()
      await refresh()
      return res.data
    }
    finally {
      busy.value = false
    }
  }

  return {
    canRead, canManage, canLock, canRecord, view, isLoading, errorMessage, busy, refresh,
    savePlan: (input: ProfitSharePlanSaveInput) =>
      run<ProfitSharePlan>(() => apiFetch('/api/profit-sharing/plans', { method: 'POST', body: input })),
    lockAllocation: (input: ProfitAllocationLockInput) =>
      run<ProfitAllocation>(() => apiFetch('/api/profit-sharing/allocations', { method: 'POST', body: input })),
    recordDistribution: (input: ProfitDistributionCreateInput) =>
      run<ProfitDistribution>(() => apiFetch('/api/profit-sharing/distributions', { method: 'POST', body: input })),
    voidDistribution: (id: string, input: ProfitDistributionVoidInput) =>
      run<ProfitDistribution>(() => apiFetch(`/api/profit-sharing/distributions/${encodeURIComponent(id)}/void`, { method: 'POST', body: input })),
  }
}
```

`OperationsProfitShareSection.vue` (UI workflow, focused depth; match `OperationsFinanceSection.vue` density and table style). Content, top to bottom:
1. Heading "Chia lợi nhuận" + status `UiBadge`: `Tạm tính` (no allocation), `Đã chốt số` (allocation), `Báo cáo đã thay đổi` (`reopenedAfterAllocation`, warning).
2. Loading → `UiSkeleton` rows; error → `UiAlert severity="error"` + `UiButton data-test="profit-retry"` "Thử lại".
3. No plan → `UiEmptyState title="Chưa có tỷ lệ chia cho tháng này"` with `UiButton data-test="profit-edit-plan"` "Thiết lập tỷ lệ" when `canManage`.
4. Figures (from `allocation` when locked, else `preview`): "Lợi nhuận theo doanh thu", "Trích quỹ dự phòng" (+ "Ước tính" badge when `reserveAccrualIsEstimated`), "Lợi nhuận được chia". When `cashNet !== null && cashNet < distributable`: `UiAlert severity="warning"` "Tiền thu thực tế trong tháng thấp hơn số được chia." When `reopenedAfterAllocation`: `UiAlert severity="warning"` "Báo cáo đã thay đổi sau khi chốt số chia. Kiểm tra lại và chốt lại nếu cần."
5. Shareholder table: Người nhận (remainder recipient marked "nhận phần lẻ"), Tỷ lệ (`formatBpPercent`), Được chia, Đã chi, Còn lại; per row `UiButton data-test="profit-record"` "Ghi nhận đã chi" only when `canRecord && allocation && remaining > 0`. Mobile (< 640 px): one card per shareholder instead of the table.
6. Actions (R9): not locked + report closed + `canLock` → `UiButton data-test="profit-lock"` "Chốt số chia"; not locked + report open → muted hint "Chốt báo cáo tháng trước khi chốt số chia."; locked + `canLock` → secondary `UiButton data-test="profit-relock"` "Chốt lại" (emits `relock`); `canManage` (admins and assigned owners) → `data-test="profit-edit-plan"` "Đổi tỷ lệ" whenever a plan exists. An owner with a closed, unlocked month sees the hint "Quản trị viên sẽ chốt số chia cho tháng này." instead of the lock button.
7. Distributions list (newest first): date, người nhận, amount, method/reference; `UiButton data-test="profit-void"` "Hủy" for non-voided rows when `canRecord`; voided rows dimmed with line-through and "Đã hủy: {reason}".
8. History: `<details>` "Lần chốt trước ({n})" listing superseded allocations (`supersededAt`, reason, distributable).

All amounts via `formatCurrency`; no inline `<svg>`.

**Step 4:** Run `npx vitest run tests/composables/profit-sharing.test.ts tests/components/operations-report`. Expected: PASS. Run `npm run typecheck`.

**Step 5:** Commit `feat(profit-sharing): operations report section and composable (P06-3)` with the trailer.

---

### Task 11: Profit-sharing actions — plan editor, lock, record and void, wired into the report (P06-3, UI)

**Files:**
- Create: `app/components/operations-report/OperationsProfitSharePlanModal.vue`, `app/components/operations-report/OperationsProfitDistributionModal.vue`, `app/components/operations-report/OperationsProfitSharePanel.vue`
- Modify: `app/pages/dashboard/operations-report/index.vue` (one element after `<OperationsFinanceSection>` at line 570), `app/utils/format/date-only.ts` (add `todayInVietnam`)
- Test: `tests/components/operations-report/OperationsProfitSharePlanModal.test.ts`, `tests/components/operations-report/OperationsProfitDistributionModal.test.ts`, `tests/components/operations-report/OperationsProfitSharePanel.test.ts`

**Interfaces:**
- Consumes: Tasks 8 and 10 (`useProfitSharing`, `OperationsProfitShareSection`, `profitSharePlanSaveSchema`, `profitDistributionCreateSchema`, `percentToBp`, `formatBpPercent`, `defaultRemainderIndex`), `UiModal`, `UiConfirmModal` (default slot), `UiInput`, `UiSelect`, `UiTextarea`, `UiDatePicker`, `UiButton`, `UiAlert`, `useToast`, `getApiErrorMessage`, and a new `todayInVietnam(at?: Date): string` (`YYYY-MM-DD`) added to `app/utils/format/date-only.ts` (`useInvoiceList`'s `currentDateInHoChiMinh` is private).
- Produces:
  - `<OperationsProfitSharePlanModal :open :building-id :period-year :period-month :plan :shareholders :busy :error @save="ProfitSharePlanSaveInput" @close />`
  - `<OperationsProfitDistributionModal :open :building-id :period-year :period-month :balance="ProfitShareholderBalance | null" :busy :error @submit="ProfitDistributionCreateInput" @close />`
  - `<OperationsProfitSharePanel :building-id :period-year :period-month />` — owns `useProfitSharing`, the section, both modals, the lock / relock confirm and the void confirm. Renders nothing when `!canRead`. Passes `canManage` (plan editor), `canLock` (lock/relock confirms) and `canRecord` (payout/void) from the composable; the lock and relock confirms are never opened without `canLock`.
  - Each modal creates `operationId = crypto.randomUUID()` when it opens and reuses it for every submit until it closes (a retry after a lost response replays instead of duplicating). The lock and relock confirms do the same.

**Step 1: Write the failing tests.**

`tests/components/operations-report/OperationsProfitSharePlanModal.test.ts`:

```ts
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OperationsProfitSharePlanModal from '~/components/operations-report/OperationsProfitSharePlanModal.vue'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const stubs = {
  UiModal: { props: ['open', 'title'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  UiInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">' },
  UiSelect: { props: ['modelValue', 'options'], emits: ['update:modelValue'], template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>' },
  UiTextarea: true,
  UiAlert: { template: '<div role="alert"><slot /></div>' },
}
const props = { open: true, buildingId: B, periodYear: 2026, periodMonth: 12, plan: null, shareholders: [], busy: false, error: null }

beforeEach(() => {
  let n = 0
  vi.stubGlobal('crypto', { randomUUID: () => `00000000-0000-4000-8000-00000000000${++n}` })
})

describe('OperationsProfitSharePlanModal', () => {
  it('blocks saving until ratios total 100 % and shows the running total', async () => {
    const wrapper = mount(OperationsProfitSharePlanModal, { props, global: { stubs } })
    const inputs = () => wrapper.findAll('input')
    await inputs()[0]!.setValue('Cổ đông A')
    await inputs()[1]!.setValue('60')
    expect(wrapper.text()).toContain('Tổng: 60 %')
    expect(wrapper.get('[data-test="plan-save"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="plan-add-line"]').trigger('click')
    await inputs()[2]!.setValue('Cổ đông B')
    await inputs()[3]!.setValue('40')
    expect(wrapper.text()).toContain('Tổng: 100 %')
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      building_id: B, effective_year: 2026, effective_month: 12, operation_id: '00000000-0000-4000-8000-000000000001',
      note: undefined,
      lines: [
        { display_name: 'Cổ đông A', ratio_bp: 6000, is_remainder_recipient: true },
        { display_name: 'Cổ đông B', ratio_bp: 4000, is_remainder_recipient: false },
      ],
    })
  })

  it('keeps one operation id per open modal across retries', async () => {
    const A = '11111111-1111-4111-8111-111111111111'
    const plan = { id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '', lines: [
      { shareholderId: A, displayName: 'Cổ đông A', ratioBp: 10000, isRemainderRecipient: true, position: 1 },
    ] }
    const wrapper = mount(OperationsProfitSharePlanModal, {
      props: { ...props, plan, shareholders: [{ id: A, displayName: 'Cổ đông A', archived: false }] }, global: { stubs },
    })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    await wrapper.setProps({ error: 'Mất kết nối' })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    const ids = wrapper.emitted('save')!.map(([payload]) => (payload as { operation_id: string }).operation_id)
    expect(new Set(ids).size).toBe(1)
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    expect((wrapper.emitted('save')!.at(-1)![0] as { operation_id: string }).operation_id).not.toBe(ids[0])
  })
})
```

`tests/components/operations-report/OperationsProfitDistributionModal.test.ts`:

```ts
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OperationsProfitDistributionModal from '~/components/operations-report/OperationsProfitDistributionModal.vue'
import { profitDistributionCreateSchema } from '~/utils/validators/profit-sharing'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const S = '11111111-1111-4111-8111-111111111111'
const stubs = {
  UiModal: { props: ['open'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  UiInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">' },
  UiDatePicker: { props: ['modelValue'], template: '<span data-test="date">{{ modelValue }}</span>' },
  UiTextarea: true,
  UiAlert: { template: '<div role="alert"><slot /></div>' },
}
const props = {
  open: true, buildingId: B, periodYear: 2026, periodMonth: 11, busy: false, error: null,
  balance: { shareholderId: S, displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 600_000, remaining: 3_000_000 },
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z'))
  vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000009' })
})

describe('OperationsProfitDistributionModal', () => {
  it('prefills the remaining amount and today in Vietnam, and emits a valid payload', async () => {
    const wrapper = mount(OperationsProfitDistributionModal, { props, global: { stubs } })
    expect(wrapper.findAll('input')[0]!.element.value).toBe('3000000')
    expect(wrapper.get('[data-test="date"]').text()).toBe('2026-12-05')
    await wrapper.get('[data-test="distribution-submit"]').trigger('click')
    const payload = wrapper.emitted('submit')![0]![0]
    expect(profitDistributionCreateSchema.parse(payload)).toMatchObject({
      building_id: B, shareholder_id: S, amount: 3_000_000, paid_date: '2026-12-05', operation_id: '00000000-0000-4000-8000-000000000009',
    })
    vi.useRealTimers()
  })

  it('refuses more than the remaining share and shows server errors', async () => {
    const wrapper = mount(OperationsProfitDistributionModal, { props, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('3000001')
    expect(wrapper.text()).toContain('Số tiền vượt phần còn lại')
    expect(wrapper.get('[data-test="distribution-submit"]').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ error: 'Số tiền vượt phần còn lại của người nhận.' })
    expect(wrapper.get('[role="alert"]').text()).toContain('Số tiền vượt phần còn lại của người nhận.')
    vi.useRealTimers()
  })
})
```

`tests/components/operations-report/OperationsProfitSharePanel.test.ts`:

```ts
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import OperationsProfitSharePanel from '~/components/operations-report/OperationsProfitSharePanel.vue'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const balance = { shareholderId: 'b', displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 0, remaining: 3_600_000 }
const view = ref({ preview: { distributable: 9_000_001, lines: [] }, balances: [balance], allocation: { id: 'al-1' } })
const api = {
  canRead: ref(true), canManage: ref(true), canLock: ref(true), canRecord: ref(true), view, isLoading: ref(false), errorMessage: ref(null), busy: ref(false),
  refresh: vi.fn(), savePlan: vi.fn(), lockAllocation: vi.fn(), recordDistribution: vi.fn(), voidDistribution: vi.fn(),
}
const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() }
const stubs = {
  OperationsProfitShareSection: { emits: ['record', 'lock', 'relock', 'void', 'edit-plan'], template: '<div data-test="section" />' },
  OperationsProfitSharePlanModal: { props: ['open'], template: '<div v-if="open" data-test="plan-modal" />' },
  OperationsProfitDistributionModal: { props: ['open', 'balance', 'error'], emits: ['submit', 'close'], template: '<div v-if="open" data-test="distribution-modal">{{ balance?.displayName }}|{{ error }}</div>' },
  UiConfirmModal: { props: ['open', 'loading'], emits: ['confirm', 'cancel'], template: '<div v-if="open" data-test="confirm"><slot /><button data-test="confirm-ok" @click="$emit(\'confirm\')" /></div>' },
  UiTextarea: { props: ['modelValue'], emits: ['update:modelValue'], template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}
const mountPanel = () => mount(OperationsProfitSharePanel, { props: { buildingId: B, periodYear: 2026, periodMonth: 11 }, global: { stubs } })

beforeEach(() => {
  vi.clearAllMocks()
  api.canRead.value = true
  vi.stubGlobal('useProfitSharing', () => api)
  vi.stubGlobal('useToast', () => toast)
  vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000001' })
})

describe('OperationsProfitSharePanel', () => {
  it('renders nothing without read access', () => {
    api.canRead.value = false
    expect(mountPanel().find('[data-test="section"]').exists()).toBe(false)
  })

  it('opens the payout modal for the chosen shareholder and keeps it open on a 409', async () => {
    api.recordDistribution.mockRejectedValue({ statusCode: 409, data: { error: { code: 'CONFLICT', message: 'Số tiền vượt phần còn lại của người nhận.' } } })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('record', 'b')
    await flushPromises()
    expect(wrapper.get('[data-test="distribution-modal"]').text()).toContain('Cổ đông B')
    wrapper.findComponent(stubs.OperationsProfitDistributionModal).vm.$emit('submit', { amount: 4_000_000 })
    await flushPromises()
    expect(wrapper.get('[data-test="distribution-modal"]').text()).toContain('Số tiền vượt phần còn lại của người nhận.')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('closes and toasts after a recorded payout', async () => {
    api.recordDistribution.mockResolvedValue({ id: 'd-1' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('record', 'b')
    await flushPromises()
    wrapper.findComponent(stubs.OperationsProfitDistributionModal).vm.$emit('submit', { amount: 1 })
    await flushPromises()
    expect(wrapper.find('[data-test="distribution-modal"]').exists()).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('Đã ghi nhận khoản chi')
  })

  it('locks with one operation id and relocks only with a reason', async () => {
    api.lockAllocation.mockResolvedValue({ id: 'al-2' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('lock')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.lockAllocation).toHaveBeenCalledWith({ building_id: B, period_year: 2026, period_month: 11, operation_id: '00000000-0000-4000-8000-000000000001' })
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('relock')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    expect(api.lockAllocation).toHaveBeenCalledTimes(1)
    await wrapper.get('textarea').setValue('Sửa chi phí')
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.lockAllocation).toHaveBeenLastCalledWith(expect.objectContaining({ supersede_reason: 'Sửa chi phí' }))
  })

  it('voids only with a reason', async () => {
    api.voidDistribution.mockResolvedValue({ id: 'd-1' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('void', 'd-1')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    expect(api.voidDistribution).not.toHaveBeenCalled()
    await wrapper.get('textarea').setValue('Nhập nhầm')
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.voidDistribution).toHaveBeenCalledWith('d-1', { void_reason: 'Nhập nhầm' })
  })
})
```

The panel uses `useProfitSharing` and `useToast` as auto-imports (no explicit import), so the `vi.stubGlobal` calls above take effect; keep it that way.

**Step 2:** Run `npx vitest run tests/components/operations-report/OperationsProfitSharePlanModal.test.ts tests/components/operations-report/OperationsProfitDistributionModal.test.ts tests/components/operations-report/OperationsProfitSharePanel.test.ts`. Expected: FAIL.

**Step 3: Implement.**

Plan modal:
- Lines state: `{ key: string, shareholderId: string | null, displayName: string, percent: string }[]` plus `remainderIndex`. Seeded from `plan.lines` (percent from `ratioBp / 100`) or one empty line. Each line is a `UiSelect` of active shareholders plus `Người mới…`; choosing `Người mới…` shows a `UiInput` for the name. The first `UiInput` for a new line is the name, the second the percent (keep that order; the test relies on it).
- `remainderIndex` defaults to `defaultRemainderIndex` of the current ratios until the user picks a radio ("Nhận phần lẻ").
- Effective month: defaults to the report month, editable with the existing month/year `UiSelect` pattern; copy under it: "Áp dụng từ tháng này cho đến khi có tỷ lệ mới."
- Total line "Tổng: {formatBpPercent(sum)}" (error colour when ≠ 100 %); `data-test="plan-save"` disabled while `busy` or `profitSharePlanSaveSchema.safeParse(payload)` fails; the first issue message is shown under the lines.
- `watch(() => props.open, open => { if (open) operationId.value = crypto.randomUUID() }, { immediate: true })`.

`todayInVietnam(at = new Date())` returns `new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(at)`.

Distribution modal: amount `UiInput inputmode="numeric"` (prefilled with `balance.remaining`), `UiDatePicker` for `paid_date` (prefilled with `todayInVietnam()`), inline error "Số tiền vượt phần còn lại" when the amount exceeds `remaining`, submit `data-test="distribution-submit"`, method `UiInput` (placeholder "Chuyển khoản, tiền mặt…"), reference, note `UiTextarea`; header shows "{name} · còn lại {formatCurrency(remaining)}"; same operation-id rule.

Panel: holds `planOpen`, `distributionFor: ProfitShareholderBalance | null`, `lockMode: 'lock' | 'relock' | null`, `voidTarget: string | null`, their reasons, operation ids and `actionError`; maps each section event to the composable mutation; on success closes and toasts ("Đã lưu tỷ lệ chia", "Đã chốt số chia", "Đã ghi nhận khoản chi", "Đã hủy khoản chi"); on failure keeps the dialog open and sets `actionError = getApiErrorMessage(error)`. The lock confirm (`UiConfirmModal`, `confirm-label="Chốt số chia"`) shows the preview distributable amount and each share in its default slot; relock and void add a required `UiTextarea` reason.

Page: after `<OperationsFinanceSection :finance="report.finance" />` add

```vue
<OperationsProfitSharePanel
  v-if="buildingId"
  :building-id="buildingId"
  :period-year="periodYear"
  :period-month="periodMonth"
/>
```

**Step 4:** Run `npx vitest run tests/components/operations-report tests/composables/profit-sharing.test.ts tests/pages`. Expected: PASS. Run `npm run typecheck`. Then the UI polish pass on the operations report: light/dark, 375/768/1280 px, keyboard-only through every modal, long names (60 characters) and 1,000,000,000 VND amounts without overflow.

**Step 5:** Commit `feat(profit-sharing): ratio editor, lock and payout recording in the report (P06-3)` with the trailer.

---

### Task 12: Docs, verification and checklist

**Files:**
- Modify: `docs/capabilities/operational-url-identifiers.md` (requirement "Deep links carry canonical building, period and data-scope keys"), `docs/capabilities/admin-shell.md` (requirement "Scoped global search"), `docs/capabilities/operations-report.md` (requirement "Profit sharing between building owners"), `docs/capabilities/building-contract-profile.md` ("Requirement: Building readiness": add the four codes and the template-coverage rule), `docs/capabilities/entity-audit-log.md` (three entity types, four actions), `docs/capabilities/database-change-control.md` only if the migration history section lists applied versions
- Modify: `docs/architecture/frontend.md` (one paragraph on `app/utils/routes/context.ts` and the guard test), `docs/architecture/database.md` (six tables, four RPCs, lock keys)
- Modify: `docs/changes/zeno-house-v2-optimization/verification.md` (new section "Wave 5 — deep links, scoped search and profit sharing"), `docs/changes/zeno-house-v2-optimization/implementation-plan.md`, `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-004 note: search reuses scoped services)

**Steps:**
1. **Capabilities.** Write requirements and scenarios only for behavior that is implemented and verified:
   - **Deep links:** the route context contract table; legacy aliases read-only; `replace` sync; `data_scope` ignored without `reporting.qa-scope`; out-of-scope buildings fall back.
   - **Search:** entity types, capability per group, visible-scope only (explicit ids into `search_core_entities`), tenant fields (name + code), email/ID only for full access, accent-insensitive matching via `unaccent` (R5), min length, debounce, "see all" links.
   - **Profit sharing:** the D-08 model table from this plan (R9 role matrix: owners edit ratios and record; admins lock; R10 accrual basis), the error codes users can see, "no automatic payout".
   - **Readiness:** the four new codes and the template coverage rule.
2. **Verification.** Record per task the exact vitest commands and pass counts, the full `npx vitest run` count, `npm run typecheck`, `npm run knowledge:check`; the controller SQL evidence below (all three fixtures with their negative controls, post-migration checks, one `explain analyze` of `search_core_entities`); the browser checks; rulings R1–R16 with the owner-confirmed R5, R9 and R10; "CI pending" until remote CI runs.
3. **Checklist.** In `implementation-plan.md`, tick P08-2, P08-3 and P06-3 only after the controller steps pass, annotated "(source; P08-2 no migration; P08-3 migration `20261212080000` applied <date>; P06-3 migrations `20261212090000`, `20261212100000` applied <date>; browser check: <done/partial/pending>; CI pending)". Record R9 (owner-edited ratios, admin-only lock) and R10 (accrual basis) in the Decision Register under D-08 and R5 (accent-insensitive via `unaccent`) under D-10. Update the Wave roadmap row 5 with a link to this plan.
4. Run `npm run knowledge:check` and `git diff --check`.
5. Commit `docs(v2): record wave 5 deep links, search and profit sharing` with the trailer.

### Controller-only steps (not for subagents)

1. **Read-only preflight** (Management API read-only endpoint): `unaccent` is still installed in `public` and `select public.unaccent('public.unaccent'::regdictionary, 'Nguyễn Đông')` returns `Nguyen Dong`; no `search_fold` / `search_core_entities` function exists; no `building_profit_%` table or `profit_share%` / `%profit_distribution` function exists; `audit_events_entity_type_check` definition captured verbatim (for the record); `idx_audit_events_operation` is still unique; `close_operations_report_with_audit` still locks `operations-report:%s:%s:%s`; latest applied migration is still `20261211090000`.
2. **Fixtures before apply.** Run `p08-3-global-search.sql` with the search body inlined, in one `BEGIN … ROLLBACK`: expect `CHECK 1 ok` … `CHECK 6 ok`; its negative control (no body) fails at CHECK 1; afterwards no `p083-%` building exists. Run `p06-3-profit-sharing-schema.sql` with the schema body inlined, in one `BEGIN … ROLLBACK`: expect `CHECK 1 ok` … `CHECK 8 ok`. Run its negative control (no body) and confirm it fails at CHECK 1. Then run `p06-3-profit-sharing-rpcs.sql` with both bodies inlined: expect `CHECK 1 ok` … `CHECK 11 ok`; negative control (schema body only) fails at CHECK 1. Afterwards confirm no `p063-%` building exists.
3. **Owner approval, file 1 — `20261212080000_global_search_unaccent.sql`.** Present the two functions, grants, no lock beyond catalog, recovery (drop both functions). Apply after approval of this file. Post-check: both functions exist, `security invoker`, `search_path=""`, execute only for `service_role`; `explain analyze` of one search under 500 ms; history row recorded.
4. **Owner approval, file 2.** Present `20261212090000_profit_sharing_schema.sql`: objects, grants/RLS, the audit allowlist change, lock impact (brief `ACCESS EXCLUSIVE` on `audit_events`), recovery (drop the six empty tables and restore the captured constraint text). Apply only after the owner approves this file. Post-check: six tables with RLS on and only `service_role` select; allowlist contains the three new types plus every previous one; history row recorded.
5. **Owner approval, file 3.** Same for `20261212100000_profit_sharing_rpcs.sql` (recovery: drop the four functions). Post-check: four functions, `prosecdef` as designed, `proconfig` has `search_path=""`, execute only for `service_role`; history row recorded. Regenerate `app/types/database.types.ts` only through the documented generator, never by hand; the local typed client stays until then.
6. **Browser check on `https://localhost:3000`** (fictional data only; profit-sharing writes only on a QA building — if none exists, record writes as pending and check read-only views):
   - Building page: "Xem phòng" / "Xem hợp đồng" open the lists filtered to that building. Operations report: change building/month, reload, Back and a copied link restore them; an owner opening an admin's `?data_scope=qa` link sees `real`.
   - Search as admin and as an owner of one building: `Ctrl/⌘ K`, a room number, a tenant name typed without diacritics (`nguyen`, `dong`) and with them, a contract code, an invoice code; the owner never sees another building's rows; arrow keys + Enter; 375 px.
   - Setup readiness on a building with complete data stays ready.
   - Profit sharing (QA building): as an assigned owner set 60/40 (allowed, R9) and confirm no lock button; as admin close the report and lock; as owner record a partial payout, try an over-payout (409 copy), void with reason; as admin relock with reason.
7. R5, R9 and R10 are owner-confirmed (2026-12-04); record them with the evidence.
