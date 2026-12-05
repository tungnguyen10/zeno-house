---
type: Implementation Plan
title: "V2 Wave 5b execution plan — Wave 5 follow-ups and QA-building verification"
status: draft
tags: [v2, security, rls, search, profit-sharing, operations-report, qa, verification, sdd]
---

# V2 Wave 5b Implementation Plan

> **Status (2026-12-05):** owner decisions received (R1–R5, R9–R11, R13); see the decision table. Task 8 (accent-insensitive lists) is mandatory and Task 15 archives the QA building.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change). Tasks marked **controller-only** are never given to subagents: they touch the production database, the browser session against production, or need an owner answer.

**Goal:** Close every open item that Wave 5 left (R-016, R-017, R-018, search fixture gaps, the plan-modal default month, generated types, the operations report hydration mismatch, two UI decisions), then produce the browser and data evidence Wave 3–5 could not, inside one owner-approved QA building with two short-lived test accounts, without writing to any real building.
- **Part A — source and database (Tasks 1–9):** small, independently testable fixes. One RLS-only migration (Task 2) that needs a separate owner approval because it changes policies. One additive migration for accent-insensitive list search (Task 8, R4 = A).
- **Part B — verification (Tasks 10–16):** read-only checks first (Task 10), then a sanitized QA clone (Task 11), test accounts (Task 12), scripted browser checklists (Tasks 13–14), an archive step (Task 15) and the docs record (Task 16).

**Architecture:**
- **R-016 is a safety-net fix, not a live leak.** `authenticated` and `anon` hold **no table privilege** on `public.audit_events` or `public.billing_audit_events` (revoked by `20260812150000_harden_event_audit.sql:272-273`, confirmed on production 2026-12-05), and the browser uses Supabase only for auth (`app/middleware/auth.global.ts:24`, `app/composables/auth/useAuth.ts:19`); every audit read goes through `GET /api/audit` with the service-role client. The policies are therefore unreachable today, but they are wrong if a grant is ever re-added. Task 2 replaces the manager policies on both audit tables with assigned-building-only `select` policies that also exclude the three profit-sharing entity types, and drops the manager `insert` policies (all audit writes happen in service-role code or `SECURITY DEFINER` RPCs).
- **A wider finding is recorded, not fixed here (new R-019).** Twenty-four `public` tables are granted to `authenticated` and many carry manager policies with no assignment check (`buildings_manager_select`, `rooms_manager_select`, `billing_periods_manager_select/update`, `invoice_charges_manager_*`, `invoice_payments_manager_*`, `contract_payments`, `contract_renewals`, `contract_services_manager_all`, `meter_readings_manager_all`, `building_services`, `building_expenses_manager_*`, `building_fixed_costs`, `billing_utility_usages_manager_*`). A manager JWT plus the public anon key could read, and on some tables write, every building through PostgREST. Production has 0 managers. Least privilege is to revoke the table grants the browser does not use; that is a grant change across many tables and is planned for Wave 6 (R2).
- **Everything else in Part A reuses existing layers:** the telemetry helper strips the query like the API performance plugin already does; the profit-sharing read returns the latest active allocation month so the plan modal can default to the first month the RPC will accept; the operations report derives the selected building with a writable computed instead of a watcher so SSR and hydration agree; the generated types come from the documented CLI command.
- **QA verification reuses the shipped privacy-safe clone.** `POST /api/buildings/:id/qa-clone` → `clone_building_for_qa_sanitized` (`20261208120000_phase01_qa_clone_privacy.sql`) creates an `is_qa = true` building with fake tenants (`QA Người thuê n`, `01xxxxxxxx`, `@zenohouse.invalid`), a fake lessor, no invoice/payment profile, `auto_send_enabled = false`, copied rooms, contracts, periods, invoices and payments with real amounts but no identities. It also copies the source building's user assignments (Task 11 removes the copied real-owner assignment, R10). Test accounts are created in the app (`POST /api/users`, `email_confirm: true`, no email is sent) and deactivated afterwards (`UserRepository.remove` falls back to a soft delete when audit rows reference the user).

**Tech Stack:** Nuxt 4 + Nitro, Vue 3, TypeScript, Zod, Vitest (happy-dom, `@vue/test-utils`), Supabase Postgres 17 (PL/pgSQL, RLS), Supabase CLI (`gen types`), Supabase Management API (read-only and rollback-only), Chrome DevTools MCP for the controller's browser checks.

**Spec:**
- [verification.md](./verification.md) "Wave 5" section: the "Not verified" and "Deferred" lists are the scope of this plan; the Wave 4 "Not verified" list adds the Done screen, DOCX, tenant-account deep links, billing exception panel and R-008.
- [risk-register.md](./risk-register.md): R-004, R-008, R-013, R-016, R-017, R-018.
- [wave-5-plan.md](./wave-5-plan.md): rulings R1–R16 (especially R6 "Xem tất cả", R9 role matrix, R16 QA buildings) and its controller steps.
- [implementation-plan.md](./implementation-plan.md): D-08, D-10, D-12, D-14 and the Wave roadmap.
- [project-standards.md](../../architecture/project-standards.md): production database safety policy (RLS/grant changes need separate explicit approval; full business testing only inside a sanitized QA building; no writes to real buildings; outbound only to test recipients), evidence levels V1–V8.
- Capabilities: [entity-audit-log.md](../../capabilities/entity-audit-log.md), [manager-building-scope.md](../../capabilities/manager-building-scope.md), [owner-scoped-access.md](../../capabilities/owner-scoped-access.md), [operations-report.md](../../capabilities/operations-report.md), [admin-shell.md](../../capabilities/admin-shell.md), [database-change-control.md](../../capabilities/database-change-control.md).

**Production facts at planning time** (read-only, 2026-12-05, `supabase_read_only_user`):

| Item | Value |
|---|---|
| Buildings / QA buildings | 4 / **0** (`Nguyen Thanh Tung` 14 rooms, `Nguyen Thanh Tung 1` 16, `Zeno House Đào Duy Anh` 8, `Zeno House Phan Tây Hồ` 5 rooms · 5 contracts · 7 periods · 35 invoices) |
| Rooms / tenants / contracts / invoices | 43 / 64 / 46 / 440 |
| Users by role | admin 1; owner 5 (two owners hold 2 assignments each, three have none); tenant 4; **manager 0** |
| Billing periods not closed | Đào Duy Anh 2026-12 `issued`, Phan Tây Hồ 2026-12 `collecting`, Đào Duy Anh 2024-08 `draft` (real — not used for testing) |
| Closed operations reports | 22 |
| Profit sharing | 0 shareholders, 0 allocations, 0 `building_profit_%` audit rows |
| `audit_events` / `billing_audit_events` | 940 rows (259 with null `building_id`) / 1059 rows (569 with null `building_id`) |
| Audit table privileges | `anon` and `authenticated`: none on both audit tables; `service_role`: all |
| Audit policies | `audit_events_admin_all`, `audit_events_manager_select` (role = manager AND `building_id is not null`, **no assignment check**), `audit_events_manager_insert`; same three on `billing_audit_events` (manager select has no condition beyond role) |
| Owner audit policies | none on either audit table |
| `audit_events_entity_type_check` | 23 base types, `or entity_type = 'building_other_income'`, `or entity_type = any('{building_profit_share_plan,building_profit_allocation,building_profit_distribution}')` |
| Tables granted to `authenticated` | 24 (see R-019) |
| Latest migration | `20261212100000` (149 history rows) |
| QA clone RPCs | `clone_building_for_qa_sanitized(uuid, uuid, text, uuid)` present; legacy `clone_building_for_qa` present but never called by the app |
| Generated types | `app/types/database.types.ts` last regenerated in `53c3780f`; missing `search_*`, `building_profit_*`, the profit RPCs, `operations_report_finance_snapshot`, `contract_deposit_received`, `contract_deposit_reconcile` |
| Supabase CLI | `/opt/homebrew/bin/supabase`, project linked (`supabase/.temp/project-ref`) |

**Source anchors (verified on `master-implementation-plan@f120e19c`):**
- R-016: `supabase/migrations/20260630100000_audit_events.sql:56-83`, `supabase/migrations/20260611000001_billing_legacy_cleanup.sql:396-411`, `supabase/migrations/20260812150000_harden_event_audit.sql:272-273`; audit reads `server/repositories/audit.ts`, `server/api/audit/index.get.ts`.
- R-017: `server/utils/ai-telemetry.ts:22` (`route: event.path`); precedent `server/plugins/api-performance.ts:34` (`event.path.split('?')[0]`); test `tests/server/ai/telemetry.test.ts`.
- R-018: `supabase/migrations/20261212080000_global_search_unaccent.sql` (2 functions), `20261212090000_profit_sharing_schema.sql` (6 tables, audit check at lines 136-145), `20261212100000_profit_sharing_rpcs.sql` (4 functions, grants at 406-413).
- Search fixture: `supabase/tests/p08-3-global-search.sql` (CHECKs 1–7, no contracts or invoices); structure test `tests/server/search/search-migration.test.ts`. Contract/invoice sources: views `contract_browse_rows`, `invoice_browse_rows`. Required columns (no default): contracts `room_id, tenant_id, start_date, end_date, monthly_rent, building_id, contract_code`; billing_periods `building_id, period_year, period_month`; invoices `billing_period_id, contract_id, room_id, tenant_id, invoice_code`. Unique: `contracts_one_active_per_room`, `contracts_contract_code_uq`, `uq_invoices_period_contract_active`, `invoices_invoice_code_uq`, `billing_periods_building_year_month_uq`. Insert pattern: `supabase/tests/p05-3-same-month-turnover.sql:54-67`.
- List search: `server/repositories/buildings/index.ts:234,264`, `rooms/index.ts:69`, `tenants/index.ts:406-407`, `contracts/index.ts:140-149`, `invoices.ts:193` (tenant name/phone only); "Xem tất cả" gate `app/components/app/AppGlobalSearch.vue:22-30`; targets `app/utils/routes/context.ts:134-145` (no invoice target).
- Confirm modal: `app/components/ui/UiConfirmModal.vue` (always `variant="danger"`), `UiButton` variants `primary | secondary | danger | ghost`; lock confirm `app/components/operations-report/OperationsProfitSharePanel.vue:173-199`.
- Plan modal: `app/components/operations-report/OperationsProfitSharePlanModal.vue:21,38-48,106-109,147-150`; panel prop `OperationsProfitSharePanel.vue:163`; DTO `app/types/profit-sharing.ts` (`ProfitSharingPeriod`); builder `server/services/profit-sharing/period.ts`; service `server/services/profit-sharing/index.ts:31-42`; repository `server/repositories/profit-sharing.ts`; tests `tests/components/operations-report/OperationsProfitSharePlanModal.test.ts:22-27`, `tests/server/profit-sharing/{period,service}.test.ts`.
- Hydration: `app/composables/operations-report/useOperationsReport.ts:28,35-51,103-111`; `app/pages/dashboard/operations-report/index.vue:169-176` (`contextLabel`); test `tests/composables/operations-report-deep-link.test.ts`.
- Casts to remove after type regeneration (Waves 2b–5 only): `server/repositories/search.ts:39`, `server/repositories/profit-sharing.ts:38-66`, `server/repositories/contracts/move-in-status.ts:10`, `server/repositories/contracts/deposit-reconciliation.ts:288-293`, `server/repositories/operations-report/report.ts:111-115`.
- QA and accounts: `server/api/buildings/[id]/qa-clone.post.ts`, `server/services/buildings/qa-clone.ts:21` (`buildings.qa_clone`), `app/components/buildings/settings/advanced/QaCloneSection.vue`, `server/api/users/index.post.ts`, `server/services/users/index.ts:148-206`, `server/repositories/users.ts:223,338-352`, `app/pages/dashboard/settings/managers.vue`, `app/pages/dashboard/settings/tenant-accounts.vue:268-280`.

## Global Constraints

- **Layering:** page/component → composable → `server/api/**` → service → repository → Supabase. No browser Supabase table queries. Services own capability, scope and derivation; repositories only query or call RPCs. Validators in `app/utils/validators/**`, mappers in `app/utils/mappers/**`, DTOs in `app/types/**`, pure helpers in `app/utils/**`. Never hand-edit `app/types/database.types.ts`; it changes only through the generator in Task 9.
- **Production database:**
  - One shared production Supabase database (Free plan, **no backups**, R-013). Subagents never connect to it, never open the browser against it and never run `roq.sh` or the Management API.
  - The controller runs read-only queries through the read-only endpoint and `BEGIN … ROLLBACK` fixtures through the rollback-only procedure.
  - Task 2's migration changes RLS policies: under the production safety policy that needs **separate explicit owner approval of that file** even though it only narrows access. Task 8's migration is additive and needs per-file approval.
  - **No write to a real building, ever.** Every UI write in Part B happens in the QA building created in Task 11, after the controller has confirmed the page shows that building's id and the `QA` label.
  - Never run `supabase db push`, backfills, data repair, destructive SQL or a `create or replace` of an existing function. Dropping and re-creating a **policy** inside one migration is allowed in Task 2 because the old policy is the defect and Postgres has no `alter policy … using` that also renames.
- **SQL conventions:** migrations start with `begin;` and `set local lock_timeout = '5s';` and end with `commit;`. Fixtures end with `rollback;`, use only fictional rows created inside the transaction, contain inline expected-failure assertions and document negative controls. A fixture may grant privileges or switch role only inside its own transaction.
- **Behavior compatibility:** existing API contracts, DTO fields and error codes stay; `ProfitSharingPeriod` gains one field. `GET /api/audit` behavior is unchanged. Existing tests stay green unchanged except the plan-modal default-month test that Task 5 rewrites.
- **UI and copy:** Vietnamese with full diacritics, otherwise English. Icons only through nuxt-svgo components. Follow `.agents/skills/zeno-house/references/ui-polish-workflow.md`: Task 5 (copy and default) and Task 6 (behavior-only) at focused depth; Task 7 is a primitive contract change approved by the owner (R5, 2026-12-05); Task 8 step 8 is behavior-only at focused depth. No new tokens, themes or primitives.
- **Lint (CI gate; ESLint cannot run in this sandbox):** at most one `import … from 'vitest'` per test file; no unused imports or variables; Vue attribute order `v-if`/`v-for` → `key` → `v-model` → other attributes → events; keep the existing import order.
- **Commits and tests:** one commit per task with `HUSKY=0 git commit`; the message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`. Run tests with `npx vitest run <paths>`; ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines. Typecheck with `npx vue-tsc -b --noEmit` (`npm run typecheck` hits EPERM in this sandbox).
- **Evidence:** screenshots and network captures from Part B stay in the session workspace, never in the repository; `verification.md` records what was checked, the result and where evidence lives. Never paste tenant names, phones, emails, tokens or passwords into docs or commits.

## Review Focus

1. **A rollback-only fixture leaving a privilege or role behind.** Task 2's fixture grants `select, insert` on the audit tables to `authenticated` and switches role inside its transaction. If anything persisted, every logged-in user could read audit history. Pinned by the fixture's own CHECK 1 (no client privilege before the grant), the controller post-check `has_table_privilege('authenticated', 'public.audit_events', 'select') = false` after every run, and the structure test that forbids `grant` in the migration.
2. **A Part B write landing on a real building.** A reviewer expects zero change to real data. Pinned in Task 11 (real-scope dashboard and report totals captured before the clone and compared after every write session) and in Tasks 13–14, where every write step starts with "URL `building_id` = QA id and the header shows `· QA`".
3. **The plan modal defaulting to a month the RPC rejects.** Viewing October while November is allocated must default to December, not October (`PROFIT_SHARE_PERIOD_ALLOCATED`). Pinned in Task 5 (`defaultPlanStart` cases: later allocation, earlier allocation, December rollover, no allocation) and Task 13 step 7.
4. **The hydration fix changing which building opens.** Deep links, out-of-scope fallback and the "keep the linked building while the list loads" rule must behave exactly as before. Pinned by the six existing tests in `tests/composables/operations-report-deep-link.test.ts` (unchanged) plus Task 6's synchronous-resolution test and the controller's reload check.
5. **Regenerated types silently widening or narrowing unrelated columns.** A regenerated file can also pick up drift from SQL Editor changes. Pinned in Task 9: the controller reviews the diff (additions for the listed objects only; any removal stops the task), `npx vue-tsc -b --noEmit` and the full `npx vitest run` pass before the casts go.
6. **Accent-insensitive list filters widening scope or leaking PII.** A folded match must never return a row the old list hid: the RPC only narrows by explicit building ids, the list keeps its scope filters, and email/ID match only for full-access tenants. Pinned in Task 8 fixture CHECKs 1–4 and 7, the `list-match` service tests and the per-list "keeps the scope filter" tests.

## Open decisions (R-numbered; recommended default applied unless the owner answers otherwise)

| ID | Question | Recommended default | Alternative | Owner answer needed before execution? |
|---|---|---|---|---|
| R1 | Shape of the R-016 fix | **Owner-confirmed 2026-12-05.** Drop `audit_events_manager_insert`, `audit_events_manager_select`, `billing_audit_events_manager_insert`, `billing_audit_events_manager_select`; create `audit_events_manager_select_assigned` (assigned building, non-null building, not the three profit-sharing types) and `billing_audit_events_manager_select_assigned` (assigned building, non-null building). Keep the admin policies and the revoked grants. Owners get no audit policy. Applied per file after approval of `20261213080000_audit_policy_scope.sql`. | Drop all manager audit policies; or only add the profit-type exclusion. | Answered (yes); the file approval is still asked at apply time. |
| R2 | Unscoped manager RLS on the 24 tables granted to `authenticated` (new R-019) | **Owner-confirmed 2026-12-05.** Record R-019 now; fix in Wave 6 by revoking every `authenticated` table grant the browser does not use. Meanwhile **no real manager accounts**; only the Task 12 test manager, held by the admin and disabled in Task 15. | Fix now in Wave 5b. | Answered (yes). |
| R3 | Dry-run the R-018 rollback SQL | **Owner-confirmed 2026-12-05.** Run each rollback block once inside `BEGIN … ROLLBACK` on production (brief `ACCESS EXCLUSIVE` on `audit_events` under `lock_timeout = '5s'`), confirm it succeeds, then confirm every object still exists. | Keep the SQL unexecuted. | Answered (yes). |
| R4 | List `q` filters are accent-sensitive while the palette is accent-insensitive | **Owner-confirmed 2026-12-05.** The owner asked for the best solution; **controller ruling: option A.** One additive read-only RPC `public.search_match_ids` (migration `20261213090000`) reuses `public.search_fold`; the five list services pass the matched ids to the unchanged list queries; "Xem tất cả" is shown again for every term (Task 8, mandatory). PostgREST cannot call `unaccent`, and a folded generated column would need an `IMMUTABLE` wrapper plus view replacement, so the RPC is the least invasive option. | B: keep the Wave 5 gate (superseded). | Answered; the migration file still needs per-file approval. |
| R5 | `UiConfirmModal` only has a danger button; the profit lock confirm is red | **Owner-confirmed 2026-12-05.** Optional `confirmVariant?: 'danger' \| 'primary'`, default `'danger'`; the lock confirm uses `'primary'`; void stays danger (Task 7, mandatory). | Keep red. | Answered (yes). |
| R6 | Plan modal default start month | Server returns the latest active allocation month; default = the later of the viewed month and the month after that allocation. | Keep "viewed month + 1 when the viewed month is allocated". | No. |
| R7 | Which casts go after regeneration | Only the Waves 2b–5 workarounds listed in Task 9, and only where the generated type compiles without a cast. Older `as never` casts stay for a later cleanup. | Remove every `as never` in `server/**`. | No. |
| R8 | Hydration fix | `buildingId` becomes a writable computed over a requested id; the scope-fallback watcher is removed. | `await useFetch` in the page (async setup) so SSR runs the immediate watcher with data. | No. |
| R9 | How the QA building is created | **Owner-confirmed 2026-12-05.** Admin runs the existing sanitized clone (building settings › Nâng cao › Bản sao QA) from **Zeno House Phan Tây Hồ** (5 rooms, 35 invoices), name `QA Phan Tây Hồ 5b`. | Clone a bigger building. | Answered (yes). |
| R10 | The clone copies the source's assignments, so the real owner of Phan Tây Hồ is assigned to the QA building | **Owner-confirmed 2026-12-05.** Remove that copied assignment right after the clone (Settings › Quản lý; audited). | Keep it. | Answered (yes). |
| R11 | Test accounts | **Owner-confirmed 2026-12-05.** `qa-owner-5b@zenohouse.invalid` (owner) and `qa-manager-5b@zenohouse.invalid` (manager), created in the app by the admin, assigned **only** to the QA building, random 20+ character passwords kept in the owner's password manager. The manager account is created only after Task 2 is applied. | Skip two-account checks. | Answered (yes). |
| R12 | R9 owner gating (owner edits ratios, cannot lock) in the browser | Owners cannot read QA reporting (D-12, Wave 5 R16), so on the QA building the owner sees the 403 state. R9 stays covered by service/component tests and the `p06-3` fixture; the browser records "owner on QA → 403" as the owner check. | Temporarily assign the test owner to one real building for a read-only look (no clicks on save, record or void), remove the assignment the same session. | Optional — default applies without an answer. |
| R13 | What happens to the QA data after verification | **Owner-confirmed 2026-12-05.** **Archive, not keep:** after Task 14 the QA building is set to `status = 'inactive'` ("Lưu trữ", stops the month-end scheduler) **and** hidden (`is_hidden = true`, removed from every list, search, dashboard and every data scope, including `qa`/`all`); nothing is deleted; both test accounts are disabled (Task 15). Wave 6 re-activates and un-hides the same building instead of cloning again. | Keep it visible as a sandbox (superseded); delete it (blocked by restrictive foreign keys, would orphan history). | Answered (archive). |
| R14 | Billing exception panel evidence | Open a new draft period for the next month in the QA building; never open the real 2024-08 draft (the workspace bootstrap is a `POST` and may write). | Use the real draft. | No. |
| R15 | Tenant portal provisioning in QA | Open the `?provision=` and `?q=` deep links and check the prefilled modal and filter; do not submit (submitting creates a tenant auth user). | Provision one portal account for a QA tenant at `@zenohouse.invalid`. | No. |
| R16 | Rollback-only fixtures instead of UI writes | Fixtures give the database evidence (V4: RLS, scope, RPC gating, over-payout, stale report); the browser gives V5/V7 evidence on the QA building. Fixtures never replace the QA browser run for UI states. | Fixtures only, no QA building. | No. |

**Owner answers received 2026-12-05:** R1, R2, R3, R5, R9, R10, R11 = yes; R4 = "best solution" → controller ruling A; R13 = archive. R6–R8, R12, R14–R16 apply as recommended. Migration files (Task 2, Task 8) still need the owner's approval of each specific file at apply time.

---

## Part A — source and database

### Task 1: AI telemetry logs the route without its query string (R-017)

**Files:**
- Modify: `server/utils/ai-telemetry.ts:22`
- Test: `tests/server/ai/telemetry.test.ts`

**Interfaces:**
- Consumes: `H3Event.path`.
- Produces: `emitAiTelemetry(event, value)` unchanged signature; the logged `route` never contains `?`.

**Step 1: Write the failing test** — append inside the existing `describe('AI telemetry', …)`:

```ts
  it('logs the route without its query string', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    emitAiTelemetry({ path: '/api/ai/chat?q=Nguy%E1%BB%85n&tenant_id=t-1' } as never, {
      event: 'ai.request',
      requestId: 'request-2',
      outcome: 'started',
    })

    const serialized = String(warning.mock.calls[0]?.[1])
    expect(JSON.parse(serialized).route).toBe('/api/ai/chat')
    expect(serialized).not.toContain('tenant_id')
    expect(serialized).not.toContain('Nguy')
    warning.mockRestore()
  })
```

**Step 2:** Run `npx vitest run tests/server/ai/telemetry.test.ts`. Expected: FAIL (`route` is `/api/ai/chat?q=…`).

**Step 3: Implement** — in `server/utils/ai-telemetry.ts` replace `route: event.path,` with:

```ts
    // Query values can carry search terms or tenant filters; log the path only (R-017).
    route: event.path.split('?')[0],
```

**Step 4:** Run `npx vitest run tests/server/ai`. Expected: PASS.

**Step 5:** Commit `fix(ai): drop the query string from AI telemetry routes (R-017)` with the trailer.

### Task 2: Audit RLS policies scoped to assigned buildings, no profit-sharing rows for managers (R-016, R1; RLS migration, separate approval)

**Files:**
- Create: `supabase/migrations/20261213080000_audit_policy_scope.sql`
- Create: `supabase/tests/r016-audit-policy-scope.sql`
- Create: `tests/server/audit/audit-policy-migration.test.ts`

**Interfaces:**
- Consumes: `public.audit_events`, `public.billing_audit_events`, `public.user_building_assignments (user_id, building_id)`, `auth.jwt()`, `auth.uid()`.
- Produces: policies `audit_events_manager_select_assigned` and `billing_audit_events_manager_select_assigned`; removes `audit_events_manager_select`, `audit_events_manager_insert`, `billing_audit_events_manager_select`, `billing_audit_events_manager_insert`. No grant, function, table or data change. App code is unaffected (service role bypasses RLS).

**Step 1: Write the failing structure test** `tests/server/audit/audit-policy-migration.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261213080000_audit_policy_scope.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/r016-audit-policy-scope.sql'), 'utf8').toLowerCase()
const PROFIT_TYPES = ['building_profit_share_plan', 'building_profit_allocation', 'building_profit_distribution']

describe('audit policy scope migration (R-016)', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('drops the unscoped manager policies, including both insert policies', () => {
    for (const policy of ['audit_events_manager_select', 'audit_events_manager_insert', 'billing_audit_events_manager_select', 'billing_audit_events_manager_insert']) {
      expect(raw).toContain(`drop policy if exists ${policy} on public.`)
    }
    expect(raw).not.toMatch(/create policy \w+_manager_insert/)
  })

  it('creates assigned-building select policies and hides profit-sharing types', () => {
    expect(raw.match(/create policy \w+_manager_select_assigned/g)).toHaveLength(2)
    expect(raw.match(/for select to authenticated/g)).toHaveLength(2)
    expect(raw.match(/assignment\.user_id = \(select auth\.uid\(\)\)/g)).toHaveLength(2)
    for (const type of PROFIT_TYPES) expect(raw).toContain(`'${type}'`)
  })

  it('changes no grant, function, table or data', () => {
    for (const forbidden of ['grant ', 'revoke ', 'create function', 'create or replace', 'alter table', 'disable row level security', 'insert into', 'update public.', 'delete from']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with negative controls', () => {
    expect(fixture).toContain('negative control')
    expect(fixture).toContain('set local role authenticated')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
```

**Step 2:** Run `npx vitest run tests/server/audit/audit-policy-migration.test.ts`. Expected: FAIL (files missing).

**Step 3: Write the migration** `supabase/migrations/20261213080000_audit_policy_scope.sql`:

```sql
-- R-016: least-privilege safety net for the two audit tables.
-- `anon` and `authenticated` hold no table privilege on either table (20260812150000 revoked them) and the app reads
-- audit only through the service-role API, so these policies matter only if a grant is ever re-added.
-- Managers: assigned buildings only, never profit-sharing rows, never direct inserts. Admin policies are unchanged.
-- Owners have no audit policy (they read through GET /api/audit). Rollback: wave-5-rollback.md, section R-016.
begin;
set local lock_timeout = '5s';

drop policy if exists audit_events_manager_insert on public.audit_events;
drop policy if exists audit_events_manager_select on public.audit_events;
create policy audit_events_manager_select_assigned
  on public.audit_events
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'manager'
    and building_id is not null
    and entity_type not in ('building_profit_share_plan', 'building_profit_allocation', 'building_profit_distribution')
    and exists (
      select 1 from public.user_building_assignments assignment
      where assignment.user_id = (select auth.uid())
        and assignment.building_id = audit_events.building_id
    )
  );

drop policy if exists billing_audit_events_manager_insert on public.billing_audit_events;
drop policy if exists billing_audit_events_manager_select on public.billing_audit_events;
create policy billing_audit_events_manager_select_assigned
  on public.billing_audit_events
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'manager'
    and building_id is not null
    and exists (
      select 1 from public.user_building_assignments assignment
      where assignment.user_id = (select auth.uid())
        and assignment.building_id = billing_audit_events.building_id
    )
  );

commit;
```

**Step 4: Write the fixture** `supabase/tests/r016-audit-policy-scope.sql`:

```sql
-- R-016 fixture. Run in ONE transaction after the body of 20261213080000_audit_policy_scope.sql
-- (without its begin/commit); this file ends with ROLLBACK. All rows are fictional and created here.
-- The table grant to authenticated exists only inside this transaction so the policies can be exercised.
-- Negative control 1: run WITHOUT the migration body; CHECK 3 must fail (unassigned building visible).
-- Negative control 2: migration body without the entity_type exclusion; CHECK 3 must fail (profit row visible).
-- Negative control 3: migration body that keeps audit_events_manager_insert; CHECK 4 must fail.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b1 uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  mgr uuid := gen_random_uuid();
  own uuid := gen_random_uuid();
begin
  -- CHECK 1: the real protection is still in place: no client privilege on either audit table.
  if has_table_privilege('authenticated', 'public.audit_events', 'select')
    or has_table_privilege('authenticated', 'public.billing_audit_events', 'select')
    or has_table_privilege('anon', 'public.audit_events', 'select')
    or has_table_privilege('anon', 'public.billing_audit_events', 'select') then
    raise exception 'CHECK 1 FAILED: a client role has a table privilege on an audit table';
  end if;
  raise notice 'CHECK 1 ok';

  insert into auth.users (id, aud, role, email, raw_app_meta_data) values
    (mgr, 'authenticated', 'authenticated', mgr || '@example.invalid', '{"role":"manager"}'),
    (own, 'authenticated', 'authenticated', own || '@example.invalid', '{"role":"owner"}');
  insert into public.buildings (id, name, address, code, slug) values
    (b1, 'R016 A', 'Fixture', 'r016-' || b1::text, 'r016-' || b1::text),
    (b2, 'R016 B', 'Fixture', 'r016-' || b2::text, 'r016-' || b2::text);
  insert into public.user_building_assignments (user_id, building_id) values (mgr, b1), (own, b1);
  insert into public.audit_events (building_id, action, entity_type) values
    (b1, 'r016.visible', 'room'),
    (b2, 'r016.foreign', 'room'),
    (b1, 'r016.profit', 'building_profit_distribution'),
    (null, 'r016.global', 'tenant');
  insert into public.billing_audit_events (building_id, action, entity_type) values
    (b1, 'r016.visible', 'invoice'),
    (b2, 'r016.foreign', 'invoice'),
    (null, 'r016.global', 'invoice');
  perform set_config('r016.manager', mgr::text, true);
  perform set_config('r016.owner', own::text, true);
end $$;

-- Exists only inside this transaction.
grant select, insert on public.audit_events, public.billing_audit_events to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('r016.manager'), 'role', 'authenticated',
  'app_metadata', json_build_object('role', 'manager'))::text, true);
set local role authenticated;
do $$
begin
  -- CHECK 2: a manager sees rows of an assigned building.
  if (select count(*) from public.audit_events where action = 'r016.visible') <> 1
    or (select count(*) from public.billing_audit_events where action = 'r016.visible') <> 1 then
    raise exception 'CHECK 2 FAILED: manager cannot see an assigned building row';
  end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3 (negative): unassigned building, profit-sharing type and building-less rows stay hidden.
  if exists (select 1 from public.audit_events where action in ('r016.foreign', 'r016.profit', 'r016.global'))
    or exists (select 1 from public.billing_audit_events where action in ('r016.foreign', 'r016.global')) then
    raise exception 'CHECK 3 FAILED: manager sees an unassigned, profit-sharing or building-less audit row';
  end if;
  raise notice 'CHECK 3 ok';

  -- CHECK 4 (negative): a manager cannot append audit rows directly.
  begin
    insert into public.audit_events (building_id, action, entity_type)
      select building_id, 'r016.forged', 'room' from public.audit_events where action = 'r016.visible';
    raise exception 'CHECK 4 FAILED: manager inserted an audit row';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.billing_audit_events (building_id, action, entity_type)
      select building_id, 'r016.forged', 'invoice' from public.billing_audit_events where action = 'r016.visible';
    raise exception 'CHECK 4 FAILED: manager inserted a billing audit row';
  exception when insufficient_privilege then null;
  end;
  raise notice 'CHECK 4 ok';
end $$;
reset role;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('r016.owner'), 'role', 'authenticated',
  'app_metadata', json_build_object('role', 'owner'))::text, true);
set local role authenticated;
do $$
begin
  -- CHECK 5 (negative): owners have no audit policy, even on their own building.
  if exists (select 1 from public.audit_events where action like 'r016.%')
    or exists (select 1 from public.billing_audit_events where action like 'r016.%') then
    raise exception 'CHECK 5 FAILED: owner reads audit rows directly';
  end if;
  raise notice 'CHECK 5 ok';
end $$;
reset role;
rollback;
```

**Step 5:** Run `npx vitest run tests/server/audit/audit-policy-migration.test.ts`. Expected: PASS.

**Step 6:** Commit `fix(audit): scope manager audit policies to assigned buildings (R-016)` with the trailer.

**Controller-only (after the owner approves R1 and this specific file):**
1. Read-only preflight: the three policies per table still match the facts table; `has_table_privilege` for `anon`/`authenticated` false on both tables; no policy named `*_assigned` exists; `auth_user_create_pending_access_request` trigger body skips users that already carry a role.
2. Fixture with the migration body inlined, one `BEGIN … ROLLBACK`: expect `CHECK 1 ok` … `CHECK 5 ok`. Run the three negative controls; each must fail at the documented CHECK. After every run: `has_table_privilege('authenticated', 'public.audit_events', 'select')` is false, no `r016-%` building exists, no `@example.invalid` user with a `r016` building assignment exists.
3. Apply the file. Post-check: `pg_policies` for both tables lists exactly `*_admin_all` and `*_manager_select_assigned`; grants unchanged; `audit_events` and `billing_audit_events` row counts unchanged; history row `20261213080000` recorded.
4. Re-run the fixture body (without the migration body) rolled back: all CHECKs pass.

### Task 3: Written rollback SQL for the Wave 5 migrations and the R-016 policies (R-018)

**Files:**
- Create: `docs/changes/zeno-house-v2-optimization/wave-5-rollback.md` (covers Wave 5 and the two Wave 5b migrations)
- Modify: `docs/changes/zeno-house-v2-optimization/index.md` (one link line)

**Interfaces:**
- Consumes: the object lists of `20261212080000`, `20261212090000`, `20261212100000`, `20261213080000`, `20261213090000` and the pre-Wave-5 `audit_events_entity_type_check` text (current definition minus the profit-sharing clause, captured 2026-12-05).
- Produces: reviewed, **not executed** rollback blocks, newest first, each in its own transaction.

**Step 1:** Create `wave-5-rollback.md` with front matter (`type: Change Design`, `title: "Wave 5 rollback SQL (not executed)"`, `status: draft`, `tags: [v2, rollback, recovery]`) and these sections:

1. **When to use and order.** Use only after an owner decision, one block per approval, newest first: `20261213090000` (list search) → R-016 policies (`20261213080000`) → `20261212100000` → `20261212090000` → `20261212080000`. Revert or redeploy the app first (or ship it with the profit-sharing section and search hidden): the API returns 500 when its functions are missing. R-013: no backups exist; dropping a table with rows destroys them, so the schema block refuses to run on non-empty tables. Forward-fix is preferred once real profit-sharing data exists. Removing a `supabase_migrations.schema_migrations` row is history repair and needs its own approval; without it, record the rollback in `verification.md` and re-apply under a new version.
2. **R-016 policies (`20261213080000`).** Restoring the old policies re-opens the defect; use only if the new policy blocks something legitimate:

```sql
begin;
set local lock_timeout = '5s';
drop policy if exists audit_events_manager_select_assigned on public.audit_events;
create policy audit_events_manager_select on public.audit_events
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager' and building_id is not null);
create policy audit_events_manager_insert on public.audit_events
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager' and building_id is not null);
drop policy if exists billing_audit_events_manager_select_assigned on public.billing_audit_events;
create policy billing_audit_events_manager_select on public.billing_audit_events
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
create policy billing_audit_events_manager_insert on public.billing_audit_events
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
commit;
```

3. **Profit-sharing RPCs (`20261212100000`).**

```sql
begin;
set local lock_timeout = '5s';
drop function if exists public.mutate_profit_distribution(text, uuid, jsonb, uuid);
drop function if exists public.lock_profit_allocation(uuid, jsonb);
drop function if exists public.save_profit_share_plan(uuid, jsonb);
drop function if exists public.profit_share_split(numeric, uuid);
commit;
```

4. **Profit-sharing schema (`20261212090000`).** Drop order follows the foreign keys. The audit check is restored `NOT VALID` so existing `building_profit_*` audit rows (history is never deleted) stay while new inserts are checked; `VALIDATE CONSTRAINT` would fail while such rows exist and must not be run.

```sql
begin;
set local lock_timeout = '5s';
do $$
begin
  if exists (select 1 from public.building_profit_shareholders)
    or exists (select 1 from public.building_profit_share_plans)
    or exists (select 1 from public.building_profit_allocations)
    or exists (select 1 from public.building_profit_distributions) then
    raise exception 'R018_TABLES_NOT_EMPTY: export the profit-sharing rows and get a separate approval before dropping';
  end if;
end $$;
drop table public.building_profit_distributions;
drop table public.building_profit_allocation_lines;
drop table public.building_profit_allocations;
drop table public.building_profit_share_plan_lines;
drop table public.building_profit_share_plans;
drop table public.building_profit_shareholders;
alter table public.audit_events drop constraint audit_events_entity_type_check;
alter table public.audit_events add constraint audit_events_entity_type_check check (
  (entity_type = any (array['building', 'room', 'tenant', 'contract', 'contract_amendment', 'contract_renewal',
    'building_service', 'contract_service', 'meter_device', 'user', 'building_expense', 'building_fixed_cost',
    'recurring_expense', 'prepaid_expense', 'support_request', 'contract_occupant', 'contract_payment',
    'service_catalog_item', 'shared_expense', 'reserve_fund', 'reserve_fund_rate', 'operations_report_period',
    'tenant_document']))
  or (entity_type = 'building_other_income')
) not valid;
commit;
```

5. **Search (`20261213090000`, then `20261212080000`).** Drop `public.search_match_ids(text, text, uuid[], uuid[], boolean)` first (it depends on `search_fold`); restore the Wave 5 palette gate in the app before or with it.

```sql
begin;
set local lock_timeout = '5s';
drop function if exists public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer);
drop function if exists public.search_fold(text);
commit;
```

6. **Post-rollback checks** (read-only): objects absent; `audit_events_entity_type_check` definition equals the text above with `NOT VALID` (`convalidated = false`); `audit_events` row count unchanged; `GET /api/search` and the profit-sharing section are hidden or return their documented error.

**Step 2:** Add `- [Wave 5 rollback SQL (not executed)](./wave-5-rollback.md)` to `docs/changes/zeno-house-v2-optimization/index.md` after the verification link.

**Step 3:** Run `npm run knowledge:check` and `git diff --check`. Expected: pass.

**Step 4:** Commit `docs(v2): wave 5 rollback SQL (R-018)` with the trailer.

**Controller-only (R3 approved 2026-12-05):** run each block with `commit;` replaced by `rollback;`, newest first, one at a time, through the rollback-only procedure. Expected: each block completes; the schema block completes because the tables are empty (if a QA allocation exists by then, expect `R018_TABLES_NOT_EMPTY` and record that the guard works). After each run: every Wave 5 object still exists, `audit_events_entity_type_check` still contains the profit-sharing clause, row counts unchanged.

### Task 4: Search fixture covers contract and invoice scope

**Files:**
- Modify: `supabase/tests/p08-3-global-search.sql` (declare block and two new CHECKs before `end $$;`)
- Modify: `tests/server/search/search-migration.test.ts` (one assertion)

**Interfaces:**
- Consumes: `public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer)` (applied), `public.contract_browse_rows`, `public.invoice_browse_rows`.
- Produces: CHECK 8 (contracts) and CHECK 9 (invoices), each with in-scope, foreign-scope and empty-scope assertions.

**Step 1: Write the failing test** — append to the fixture `it(...)` block in `tests/server/search/search-migration.test.ts`:

```ts
  it('fixture asserts contract and invoice scope', () => {
    expect(fixture).toContain('check 8')
    expect(fixture).toContain('check 9')
    expect(fixture).toContain('insert into public.contracts')
    expect(fixture).toContain('insert into public.invoices')
  })
```

**Step 2:** Run `npx vitest run tests/server/search/search-migration.test.ts`. Expected: FAIL.

**Step 3: Extend the fixture.** Add to the `declare` block:

```sql
  c uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  bp uuid := gen_random_uuid();
  bp2 uuid := gen_random_uuid();
  inv uuid := gen_random_uuid();
  inv2 uuid := gen_random_uuid();
```

Insert before `end $$;`:

```sql
  -- Contracts and invoices for both buildings (fictional, draft invoices: no issue-time side effects).
  insert into public.contracts (id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    (c, 'P083-HD-' || c::text, b, r, t, '2099-01-01', '2099-12-31', 3000000, 0, 5, 1),
    (c2, 'P083-HD-' || c2::text, b2, r2, t2, '2099-01-01', '2099-12-31', 3000000, 0, 5, 1);
  insert into public.billing_periods (id, building_id, period_year, period_month, status) values
    (bp, b, 2099, 1, 'draft'), (bp2, b2, 2099, 1, 'draft');
  insert into public.invoices (id, invoice_code, billing_period_id, contract_id, room_id, tenant_id, status) values
    (inv, 'P083-INV-' || inv::text, bp, c, r, t, 'draft'),
    (inv2, 'P083-INV-' || inv2::text, bp2, c2, r2, t2, 'draft');

  -- CHECK 8: contracts only inside the passed building ids; accent-less tenant name; no phone in the row.
  j := public.search_core_entities('p083-hd', all_types, array[b], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'contract') <> 1 or j->'contract'->0->>'id' <> c::text then
    raise exception 'CHECK 8 FAILED: in-scope contract: %', j->'contract';
  end if;
  if (j->'contract'->0) ?| array['tenant_phone', 'phone', 'monthly_rent'] then
    raise exception 'CHECK 8 FAILED: contract row exposes %', j->'contract'->0;
  end if;
  j := public.search_core_entities('p083-hd', all_types, array[b2], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'contract') <> 1 or j->'contract'->0->>'id' <> c2::text then
    raise exception 'CHECK 8 FAILED: foreign contract returned: %', j->'contract';
  end if;
  j := public.search_core_entities('p083-hd', all_types, array[]::uuid[], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'contract') <> 0 then raise exception 'CHECK 8 FAILED: empty scope returned contracts'; end if;
  j := public.search_core_entities('nguyen thi hang p083 khac', array['contract'], array[b2], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'contract') <> 1 or j->'contract'->0->>'id' <> c2::text then
    raise exception 'CHECK 8 FAILED: accent-less tenant name did not find the contract: %', j->'contract';
  end if;
  j := public.search_core_entities('nguyen thi hang p083 khac', array['contract'], array[b], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'contract') <> 0 then raise exception 'CHECK 8 FAILED: tenant name leaked across buildings'; end if;
  raise notice 'CHECK 8 ok';

  -- CHECK 9: invoices only inside the passed building ids and only by invoice code.
  j := public.search_core_entities('p083-inv', all_types, array[b], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'invoice') <> 1 or j->'invoice'->0->>'id' <> inv::text then
    raise exception 'CHECK 9 FAILED: in-scope invoice: %', j->'invoice';
  end if;
  if (j->'invoice'->0) ?| array['tenant_phone', 'total_amount', 'balance_amount'] then
    raise exception 'CHECK 9 FAILED: invoice row exposes %', j->'invoice'->0;
  end if;
  j := public.search_core_entities('p083-inv', all_types, array[b2], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'invoice') <> 1 or j->'invoice'->0->>'id' <> inv2::text then
    raise exception 'CHECK 9 FAILED: foreign invoice returned: %', j->'invoice';
  end if;
  j := public.search_core_entities('p083-inv', all_types, null, null, null, 6);
  if jsonb_array_length(j->'invoice') <> 0 then raise exception 'CHECK 9 FAILED: null scope returned invoices'; end if;
  j := public.search_core_entities('nguyen thi hang p083', array['invoice'], array[b, b2], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'invoice') <> 0 then raise exception 'CHECK 9 FAILED: invoice matched on tenant name'; end if;
  raise notice 'CHECK 9 ok';
```

Update the header comment: "CHECKs 3–9 contain inline expected-empty assertions". Add two negative controls to the header: "Mutation 4: contract branch with `c.building_id = any(p_building_ids)` replaced by `true` must fail at CHECK 8. Mutation 5: invoice branch with the building filter replaced by `true` must fail at CHECK 9."

**Step 4:** Run `npx vitest run tests/server/search`. Expected: PASS.

**Step 5:** Commit `test(search): contract and invoice scope checks in the search fixture` with the trailer.

**Controller-only:** run the fixture body (function already applied) in one `BEGIN … ROLLBACK`: `CHECK 1 ok` … `CHECK 9 ok`. Run mutations 4 and 5 by inlining the function body with the mutation under a temporary name is **not** possible (`create or replace` is forbidden); instead inline the full migration body with the mutation **after** `drop function public.search_core_entities(...)` inside the same rolled-back transaction. Expected: CHECK 8 / CHECK 9 fail respectively. Afterwards: no `p083-%` building, no `P083-HD-%` contract, the function definition `md5(prosrc)` equals the value captured before the runs.

### Task 5: Plan modal defaults to the first month the ratio RPC accepts (R6)

**Files:**
- Create: `app/utils/profit-sharing/period.ts`
- Modify: `app/types/profit-sharing.ts` (`ProfitSharingPeriod`)
- Modify: `server/repositories/profit-sharing.ts` (new `findLatestAllocatedPeriod`)
- Modify: `server/services/profit-sharing/period.ts`, `server/services/profit-sharing/index.ts:31-42`
- Modify: `app/components/operations-report/OperationsProfitSharePlanModal.vue`, `app/components/operations-report/OperationsProfitSharePanel.vue:163`
- Test: `tests/utils/profit-sharing-period.test.ts` (new), `tests/components/operations-report/OperationsProfitSharePlanModal.test.ts:22-27`, `tests/server/profit-sharing/period.test.ts`, `tests/server/profit-sharing/service.test.ts`

**Interfaces:**
- Produces:
  - `export interface YearMonth { year: number, month: number }` and `export function defaultPlanStart(viewed: YearMonth, latestAllocated: YearMonth | null): YearMonth` in `app/utils/profit-sharing/period.ts`.
  - `ProfitSharingPeriod.latestAllocatedPeriod: YearMonth | null` — the newest month of the building with an active (not superseded) allocation, any month.
  - `ProfitSharingRepository.findLatestAllocatedPeriod(event, buildingId): Promise<YearMonth | null>`.
  - Modal prop `latestAllocatedPeriod?: YearMonth | null` replaces `periodAllocated?: boolean`.

**Step 1: Write the failing helper test** `tests/utils/profit-sharing-period.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { defaultPlanStart } from '~/utils/profit-sharing/period'

const nov = { year: 2026, month: 11 }

describe('defaultPlanStart', () => {
  it('keeps the viewed month when nothing is allocated', () => {
    expect(defaultPlanStart(nov, null)).toEqual(nov)
  })

  it('keeps the viewed month when the latest allocation is earlier', () => {
    expect(defaultPlanStart(nov, { year: 2026, month: 9 })).toEqual(nov)
  })

  it('starts the month after the viewed month when the viewed month is allocated', () => {
    expect(defaultPlanStart(nov, nov)).toEqual({ year: 2026, month: 12 })
  })

  it('starts after a later allocation, never on or before it', () => {
    expect(defaultPlanStart({ year: 2026, month: 10 }, nov)).toEqual({ year: 2026, month: 12 })
  })

  it('rolls December over to January of the next year', () => {
    expect(defaultPlanStart({ year: 2026, month: 3 }, { year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 })
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/profit-sharing-period.test.ts`. Expected: FAIL (module missing).

**Step 3: Implement the helper** `app/utils/profit-sharing/period.ts`:

```ts
export interface YearMonth { year: number, month: number }

const index = (value: YearMonth) => value.year * 12 + (value.month - 1)

/**
 * First month a new ratio can start: `save_profit_share_plan` rejects a month that has, or is followed by,
 * an active allocation (PROFIT_SHARE_PERIOD_ALLOCATED). So start at the viewed month, or the month after the
 * latest allocation when that is later.
 */
export function defaultPlanStart(viewed: YearMonth, latestAllocated: YearMonth | null): YearMonth {
  if (!latestAllocated) return viewed
  const next = latestAllocated.month === 12
    ? { year: latestAllocated.year + 1, month: 1 }
    : { year: latestAllocated.year, month: latestAllocated.month + 1 }
  return index(next) > index(viewed) ? next : viewed
}
```

**Step 4:** Run the helper test. Expected: PASS.

**Step 5: Server — write the failing tests.**
- In `tests/server/profit-sharing/period.test.ts` pass `latestAllocatedPeriod: { year: 2026, month: 12 }` into one `buildProfitSharingPeriod` call and expect `view.latestAllocatedPeriod` to equal it; existing calls pass `latestAllocatedPeriod: null`.
- In `tests/server/profit-sharing/service.test.ts` add `findLatestAllocatedPeriod: vi.fn()` to `m.repo`, and:

```ts
  it('returns the latest allocated month of the building with the period', async () => {
    m.repo.findLatestAllocatedPeriod.mockResolvedValue({ year: 2026, month: 12 })
    const view = await ProfitSharingService.getPeriod(event, owner, query)
    expect(m.repo.findLatestAllocatedPeriod).toHaveBeenCalledWith(event, B)
    expect(view.latestAllocatedPeriod).toEqual({ year: 2026, month: 12 })
  })
```

(Use the file's existing assignment/scope setup for `owner`; if the file's owner tests stub `assertBuildingScope`, reuse that.) Run `npx vitest run tests/server/profit-sharing`. Expected: FAIL.

**Step 6: Server — implement.**
- `app/types/profit-sharing.ts`: `import type { YearMonth } from '~/utils/profit-sharing/period'` and add `latestAllocatedPeriod: YearMonth | null` to `ProfitSharingPeriod`.
- Repository, after `listAllocations`:

```ts
  async findLatestAllocatedPeriod(event: H3Event, buildingId: string): Promise<{ year: number, month: number } | null> {
    const { data, error } = await client(event).from('building_profit_allocations')
      .select('period_year, period_month')
      .eq('building_id', buildingId)
      .is('superseded_at', null)
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throwDbError(error, 'profitSharing.findLatestAllocatedPeriod')
    return data ? { year: data.period_year, month: data.period_month } : null
  },
```

- `server/services/profit-sharing/period.ts`: add `latestAllocatedPeriod: YearMonth | null` to `PeriodInput` and return it unchanged.
- `server/services/profit-sharing/index.ts` `getPeriod`: add `ProfitSharingRepository.findLatestAllocatedPeriod(event, building.id)` to the `Promise.all` and pass `latestAllocatedPeriod` to `buildProfitSharingPeriod`.

Run `npx vitest run tests/server/profit-sharing`. Expected: PASS.

**Step 7: Modal — rewrite the failing test.** Replace the first test in `OperationsProfitSharePlanModal.test.ts`:

```ts
  it('starts a new ratio after the latest allocated month, rolling over the year', () => {
    const selects = (p: Record<string, unknown>) => mount(OperationsProfitSharePlanModal, { props: { ...props, ...p }, global: { stubs } }).findAll('select').slice(0, 2).map(select => select.element.value)
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 11 }, periodMonth: 11 })).toEqual(['12', '2026'])
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 12 }, periodMonth: 12 })).toEqual(['1', '2027'])
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 11 }, periodMonth: 10 })).toEqual(['12', '2026'])
    expect(selects({ latestAllocatedPeriod: null, periodMonth: 12 })).toEqual(['12', '2026'])
  })

  it('explains why the start month moved', () => {
    const wrapper = mount(OperationsProfitSharePlanModal, { props: { ...props, periodMonth: 10, latestAllocatedPeriod: { year: 2026, month: 11 } }, global: { stubs } })
    expect(wrapper.text()).toContain('Đã chốt số chia đến tháng 11/2026 nên tỷ lệ mới bắt đầu từ tháng 12/2026.')
  })
```

Run `npx vitest run tests/components/operations-report/OperationsProfitSharePlanModal.test.ts`. Expected: FAIL.

**Step 8: Modal — implement.**
- Props: replace `periodAllocated?: boolean` with `latestAllocatedPeriod?: YearMonth | null` (import the type and `defaultPlanStart` from `~/utils/profit-sharing/period`).
- Declare these two computeds **above `seed()`** (the immediate `open` watcher calls `seed()` during setup): `const start = computed(() => defaultPlanStart({ year: props.periodYear, month: props.periodMonth }, props.latestAllocatedPeriod ?? null))` and `const startMoved = computed(() => start.value.year !== props.periodYear || start.value.month !== props.periodMonth)`.
- In `seed()` replace the `shiftMonth` lines with `effectiveYear.value = start.value.year` and `effectiveMonth.value = start.value.month`.
- `yearOptions`: `[...new Set([props.periodYear - 1, props.periodYear, props.periodYear + 1, start.value.year])].sort((a, b) => a - b)` so a far allocation never selects a year outside the list.
- Hint (line 149): `<template v-if="startMoved && latestAllocatedPeriod">Đã chốt số chia đến tháng {{ latestAllocatedPeriod.month }}/{{ latestAllocatedPeriod.year }} nên tỷ lệ mới bắt đầu từ tháng {{ start.month }}/{{ start.year }}.</template>`.
- Panel (`OperationsProfitSharePanel.vue:163`): replace `:period-allocated="Boolean(view?.allocation)"` with `:latest-allocated-period="view?.latestAllocatedPeriod ?? null"`.
- Update any panel/section test fixtures that build a `ProfitSharingPeriod` to include `latestAllocatedPeriod: null`.

**Step 9:** Run `npx vitest run tests/components/operations-report tests/server/profit-sharing tests/utils/profit-sharing-period.test.ts` and `npx vue-tsc -b --noEmit`. Expected: PASS, 0 errors.

**Step 10:** Commit `fix(profit-sharing): default a new ratio to the month after the latest allocation` with the trailer.

### Task 6: Operations report header renders the same building on server and client (R8)

**Root cause (diagnosed from source):** `useOperationsReport` picks the default building in a `watch(scopedBuildings, …, { immediate: true })`. During SSR the immediate callback runs once in setup while `/api/buildings` is still pending (`buildingsData` is `null`, so it returns early), and Vue never runs watchers on the server after `useFetch` resolves. The server therefore renders `buildingId = null` and `contextLabel` = `Tháng 11/2026`. On the client the payload already contains the buildings, so the same immediate callback selects the first building and the header renders `Nguyen Thanh Tung · Tháng 11/2026` → hydration mismatch (the building `UiSelect` value differs the same way).

**Files:**
- Modify: `app/composables/operations-report/useOperationsReport.ts:28,43-51`
- Test: `tests/composables/operations-report-deep-link.test.ts`

**Interfaces:**
- Produces: `buildingId` stays a writable ref-like (`WritableComputedRef<string | null>`) with the same read/write semantics for the page, `useRouteContextSync` and the v-model.

**Step 1: Write the failing test** — append to `describe('useOperationsReport deep link', …)`:

```ts
  it('resolves the building as soon as the list exists, without a watcher flush (SSR)', async () => {
    buildingsData.value = null
    const state = await setup({})
    buildingsData.value = { data: [{ id: 'b-1', name: 'A', isQa: false }] }
    // No nextTick: the server renders before any watcher runs.
    expect(state.buildingId.value).toBe('b-1')
  })
```

**Step 2:** Run `npx vitest run tests/composables/operations-report-deep-link.test.ts`. Expected: the new test FAILS (`null`), the six existing tests pass.

**Step 3: Implement.** In `useOperationsReport.ts`:
- Replace `const buildingId = ref<string | null>(initial.buildingId ?? null)` with `const requestedBuildingId = ref<string | null>(initial.buildingId ?? null)`.
- Remove the `watch(scopedBuildings, …)` block and, after `scopedBuildings`/`hasQaBuildings`, add:

```ts
  // A computed, not a watcher: SSR never re-runs watchers after `useFetch` resolves, so a watcher left the
  // server without a building while the hydrated client had one (header/selector hydration mismatch).
  // Keep a linked building until the list has loaded; then keep it while in scope, else fall back to the first.
  const buildingId = computed<string | null>({
    get: () => buildingsData.value
      ? nextBuildingForScope(requestedBuildingId.value, scopedBuildings.value)
      : requestedBuildingId.value,
    set: (value) => {
      requestedBuildingId.value = value
    },
  })
```

- The `query` computed, `reload`, `exportXlsx` and the `[query, buildingsLoaded]` watcher keep reading `buildingId.value`; the return object still exposes `buildingId`.

**Step 4:** Run `npx vitest run tests/composables/operations-report-deep-link.test.ts tests/composables/operations-report-scope.test.ts tests/pages` and `npx vue-tsc -b --noEmit`. Expected: PASS, 0 errors. If `useRouteContextSync` is typed `Ref<string | null>`, a `WritableComputedRef` is assignable; do not cast.

**Step 5:** Commit `fix(operations-report): resolve the building without a watcher so SSR and hydration agree` with the trailer.

**Controller-only browser check:** reload `/dashboard/operations-report` and `/dashboard/operations-report?building_id=<Đào Duy Anh id>&period_year=2026&period_month=11` as admin; the console shows no `Hydration … mismatch` warning and the header reads `<building> · Tháng 11/2026` before and after hydration (view-only).

### Task 7: `UiConfirmModal` optional non-danger confirm (R5, owner-confirmed 2026-12-05)

**Files:**
- Modify: `app/components/ui/UiConfirmModal.vue`
- Modify: `app/components/operations-report/OperationsProfitSharePanel.vue:173-179`
- Modify: `docs/ui-patterns/design-system.md` (the confirm-modal primitive contract: one sentence on `confirmVariant`)
- Test: `tests/components/ui/UiConfirmModal.test.ts` (new), `tests/components/operations-report/OperationsProfitSharePanel.test.ts`

**Interfaces:**
- Produces: `confirmVariant?: 'danger' | 'primary'`, default `'danger'`. Every existing caller (28 files) renders exactly as before.

**Step 1: Write the failing test** `tests/components/ui/UiConfirmModal.test.ts`:

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import UiConfirmModal from '~/components/ui/UiConfirmModal.vue'

const stubs = {
  UiModal: { props: ['open', 'title'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['variant', 'loading'], template: '<button type="button" :data-variant="variant"><slot /></button>' },
}
const base = { open: true, title: 'Xác nhận', message: 'Tiếp tục?' }

describe('UiConfirmModal', () => {
  it('keeps the danger confirm by default', () => {
    const wrapper = mount(UiConfirmModal, { props: base, global: { stubs } })
    expect(wrapper.findAll('button').at(-1)!.attributes('data-variant')).toBe('danger')
  })

  it('uses the primary confirm when asked', () => {
    const wrapper = mount(UiConfirmModal, { props: { ...base, confirmVariant: 'primary' }, global: { stubs } })
    expect(wrapper.findAll('button').at(-1)!.attributes('data-variant')).toBe('primary')
  })
})
```

In `OperationsProfitSharePanel.test.ts` add `'confirmVariant'` to the `UiConfirmModal` stub props and render `:data-variant="confirmVariant"` on its root; add a test that opening the lock confirm renders `data-variant="primary"` and opening the void confirm renders no `primary`.

**Step 2:** Run `npx vitest run tests/components/ui/UiConfirmModal.test.ts tests/components/operations-report/OperationsProfitSharePanel.test.ts`. Expected: FAIL.

**Step 3: Implement.** `UiConfirmModal.vue`: add `confirmVariant?: 'danger' | 'primary'` to the props with default `'danger'`, and render `<UiButton :variant="confirmVariant" :loading="loading" @click="emit('confirm')">`. In the panel's lock `UiConfirmModal` add `confirm-variant="primary"` after `confirm-label`. Update the design-system doc sentence: "`UiConfirmModal` confirms with `danger` by default; pass `confirmVariant="primary"` only for a deliberate, non-destructive commit (for example locking a profit split)."

**Step 4:** Run the two test files plus `npx vitest run tests/components` and `npx vue-tsc -b --noEmit`. Expected: PASS.

**Step 5:** Commit `feat(ui): optional primary confirm for non-destructive confirmations` with the trailer.

**Controller-only:** view the lock confirm on the QA building in dark and light theme (Task 13 step 6) and record the screenshot.

### Task 8: Accent-insensitive list search (R4 = A, owner-confirmed 2026-12-05; mandatory)

**Why a migration is needed.** PostgREST filters (`ilike`, `or`, `in`) cannot call `unaccent` or `public.search_fold`, and `search_fold` is executable by `service_role` only through RPC. A folded generated column is not possible either: `unaccent` is `STABLE`, so a generated column would need an `IMMUTABLE` wrapper over a dictionary lookup (a known foot-gun), new columns on five hot tables and a recreated `contract_browse_rows` / `invoice_browse_rows` view (replacing an existing object). The least invasive option is **one additive, read-only RPC that returns matching ids**, which list services pass to the unchanged list queries as an extra `id in (…)` filter. Sorting, pagination, status filters and scope stay in the existing queries.

**Design rules:**
- **Same columns as today's lists.** Buildings: name, address, code. Rooms: room number, code, description. Tenants: full name, phone, code; email and ID number only for full-access ids (admin: all). Contracts: contract code (kept as `ilike`, codes are ASCII), tenant full name, room number. Invoices (`tenant_search`): tenant full name and phone. No list gains or loses a column.
- **Scope can only narrow.** The RPC receives explicit building ids (the admin's unscoped `null` becomes the visible id list; `include_hidden=true` adds the hidden ids, admin only) and returns `{}` for a null or empty array. The list query keeps every existing scope filter, so the returned ids are always intersected with the caller's scope again (defense in depth).
- **PII:** the RPC returns ids only. Tenant email/ID matching only for `p_sensitive_tenant_ids` or `p_sensitive_all = true` (admin), exactly the current `sensitive_search_ids` rule.
- **URL budget.** `.in('id', ids)` is sent in the GET query string; each uuid costs ~37 bytes. The RPC returns at most 401 ids; when more than 400 match, the service falls back to the current accent-sensitive `ilike` filter for that request (never a wider scope, only less folding). Today's largest set is 64 tenants.
- **Terms:** trimmed, `,()` stripped as today; one character or more (lists accept short terms); `%`, `_` and `\` are literal (`position`, no `like`).
- **Palette:** "Xem tất cả" is shown again whenever a group has more results and a list target (buildings, rooms, tenants, contracts); invoices keep no target (the invoice list searches tenants, not invoice codes).

**Files:**
- Create: `supabase/migrations/20261213090000_list_search_match_ids.sql`, `supabase/tests/r4-list-search-match-ids.sql`, `tests/server/search/list-match-migration.test.ts`, `server/services/search/list-match.ts`, `tests/server/search/list-match.test.ts`
- Modify: `server/repositories/search.ts` (`matchIds`), `server/repositories/buildings/index.ts:231-236,260-265`, `server/repositories/rooms/index.ts:66-71`, `server/repositories/tenants/index.ts:404-414`, `server/repositories/contracts/index.ts:136-153`, `server/repositories/invoices.ts:190-195` (each: a `match_ids` / `match_tenant_ids` / `match_room_ids` filter that replaces the `ilike` branch when present), `server/services/buildings/index.ts:36-48`, `server/services/rooms/index.ts:25-41`, `server/services/tenants/index.ts:146-170`, `server/services/contracts/index.ts:83-121`, `server/services/billing/invoice-query.ts:40-…`, `app/components/app/AppGlobalSearch.vue:22-30`
- Test: the five list service suites (new cases below), `tests/components/app/AppGlobalSearch.test.ts`

**Interfaces:**
- `public.search_match_ids(p_type text, p_term text, p_building_ids uuid[], p_sensitive_tenant_ids uuid[], p_sensitive_all boolean) returns uuid[]` — `language sql stable security invoker set search_path = ''`; `revoke all … from public, anon, authenticated`; `grant execute … to service_role`. `p_type` ∈ `building | room | tenant | contract_tenant | contract_room | invoice_tenant`; any other value returns `{}`.
- `SearchRepository.matchIds(event, { type, term, buildingIds, sensitiveTenantIds, sensitiveAll }): Promise<string[]>`.
- `listMatchIds(event, user, type, rawTerm, opts?: { includeHidden?: boolean, buildingIds?: string[] | null, sensitiveTenantIds?: string[] }): Promise<string[] | null>` in `server/services/search/list-match.ts` — `null` means "no folding for this request" (blank term or more than 400 matches): the caller keeps today's `ilike` branch.

**Step 1: Write the failing structure test** `tests/server/search/list-match-migration.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(resolve(__dirname, '../../../supabase/migrations/20261213090000_list_search_match_ids.sql'), 'utf8').toLowerCase()
const fixture = readFileSync(resolve(__dirname, '../../../supabase/tests/r4-list-search-match-ids.sql'), 'utf8').toLowerCase()
const SIGNATURE = 'public.search_match_ids(text, text, uuid[], uuid[], boolean)'

describe('list search match ids migration (R4)', () => {
  it('is one transaction with a lock timeout and one hardened read-only function', () => {
    expect(raw).toContain('\nbegin;')
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
    expect(raw.match(/create function public\./g)).toHaveLength(1)
    expect(raw).toContain("language sql stable security invoker set search_path = ''")
    expect(raw).toContain(`revoke all on function ${SIGNATURE} from public, anon, authenticated;`)
    expect(raw).toContain(`grant execute on function ${SIGNATURE} to service_role;`)
  })

  it('reuses search_fold, never like patterns, and anchors every building-scoped type', () => {
    expect(raw).toContain('public.search_fold(')
    expect(raw).not.toMatch(/\bi?like\b/)
    expect(raw.match(/= any\(p_building_ids\)/g)?.length).toBeGreaterThanOrEqual(5)
    expect(raw).toContain('limit 401')
  })

  it('changes no data or existing object', () => {
    for (const forbidden of ['create or replace', 'insert into', 'update public.', 'delete from', 'drop ', 'alter table', 'create extension']) {
      expect(raw).not.toContain(forbidden)
    }
  })

  it('ships a rollback-only fixture with negative controls', () => {
    expect(fixture).toContain('negative control')
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true)
    expect(fixture).not.toContain('commit')
  })
})
```

**Step 2:** Run `npx vitest run tests/server/search/list-match-migration.test.ts`. Expected: FAIL.

**Step 3: Write the migration** `supabase/migrations/20261213090000_list_search_match_ids.sql`:

```sql
-- R4 (owner ruling 2026-12-05): accent-insensitive list `q` filters, consistent with the header search.
-- Additive: one read-only function returning matching ids; list queries keep their own scope, sort and paging.
-- Same columns as the existing list filters. A null or empty building array returns nothing.
begin;
set local lock_timeout = '5s';

create function public.search_match_ids(
  p_type text,
  p_term text,
  p_building_ids uuid[],
  p_sensitive_tenant_ids uuid[],
  p_sensitive_all boolean
) returns uuid[]
language sql stable security invoker set search_path = ''
as $$
  with ok as (
    select public.search_fold(btrim(p_term)) as term
    where length(public.search_fold(btrim(p_term))) >= 1 and cardinality(p_building_ids) > 0
  )
  select coalesce(array_agg(m.id), '{}'::uuid[]) from (
    select b.id from public.buildings b, ok
     where p_type = 'building' and b.id = any(p_building_ids)
       and (position(ok.term in public.search_fold(b.name)) > 0
         or position(ok.term in public.search_fold(b.address)) > 0
         or position(ok.term in public.search_fold(b.code)) > 0)
    union all
    select r.id from public.rooms r, ok
     where p_type = 'room' and r.building_id = any(p_building_ids)
       and (position(ok.term in public.search_fold(r.room_number)) > 0
         or position(ok.term in public.search_fold(r.code)) > 0
         or position(ok.term in public.search_fold(r.description)) > 0)
    union all
    -- Tenants are global; the tenant list intersects these ids with its own scope (assignments, unassigned, created-by).
    select t.id from public.tenants t, ok
     where p_type = 'tenant'
       and (position(ok.term in public.search_fold(t.full_name)) > 0
         or position(ok.term in public.search_fold(t.phone)) > 0
         or position(ok.term in public.search_fold(t.code)) > 0
         or ((coalesce(p_sensitive_all, false) or t.id = any(p_sensitive_tenant_ids))
           and (position(ok.term in public.search_fold(t.email)) > 0
             or position(ok.term in public.search_fold(t.id_number)) > 0)))
    union all
    select t.id from public.tenants t, ok
     where p_type = 'contract_tenant'
       and exists (select 1 from public.contracts c where c.tenant_id = t.id and c.building_id = any(p_building_ids))
       and position(ok.term in public.search_fold(t.full_name)) > 0
    union all
    select r.id from public.rooms r, ok
     where p_type = 'contract_room' and r.building_id = any(p_building_ids)
       and position(ok.term in public.search_fold(r.room_number)) > 0
    union all
    select t.id from public.tenants t, ok
     where p_type = 'invoice_tenant'
       and exists (select 1 from public.contracts c where c.tenant_id = t.id and c.building_id = any(p_building_ids))
       and (position(ok.term in public.search_fold(t.full_name)) > 0
         or position(ok.term in public.search_fold(t.phone)) > 0)
    limit 401
  ) m
$$;

revoke all on function public.search_match_ids(text, text, uuid[], uuid[], boolean) from public, anon, authenticated;
grant execute on function public.search_match_ids(text, text, uuid[], uuid[], boolean) to service_role;

commit;
```

**Step 4: Write the fixture** `supabase/tests/r4-list-search-match-ids.sql` (pattern of `p08-3-global-search.sql`, one `do $$` block, ends with `rollback;`): fictional buildings `b` (in scope) and `b2` (foreign) named `Tòa Ánh Dương R4` / `… khác`, rooms `R4-101` in each, tenants `Nguyễn Thị Hằng R4` (email `hang.r4@example.test`, ID `R4ID0001`) and `… khác`, one contract per building. CHECKs:
1. `search_match_ids('building', 'anh duong r4', array[b], null, false)` = `{b}` (accent-less finds accented; foreign `b2` absent).
2. `'room', 'r4-10', array[b]` = the room of `b` only; `array[b2]` = the other room only.
3. Negative: null and empty building arrays return `{}` for every type; an unknown type returns `{}`.
4. Negative: `'tenant', 'hang.r4@example'` with `p_sensitive_all = false` and empty sensitive ids returns `{}`; with `array[t]` returns `{t}`; with `p_sensitive_all = true` returns `{t}`. Phone `0999…` always matches.
5. `'contract_tenant', 'nguyen thi hang r4 khac', array[b]` = `{}` (that tenant only has a contract in `b2`); with `array[b2]` = `{t2}`. `'contract_room'` mirrors CHECK 2.
6. `'invoice_tenant'` by accent-less name and by phone, scoped like CHECK 5.
7. Negative: `'%%'` and `'_'` return `{}`; 402 fictional rooms in `b` matching `r4-x` return exactly 401 ids (cap).

Header documents the negative controls: (a) run without the migration body → fails at CHECK 1 (`function public.search_match_ids… does not exist`); (b) migration body with `b.id = any(p_building_ids)` replaced by `true` → CHECK 1 fails (foreign building returned); (c) sensitive condition replaced by `true` → CHECK 4 fails.

**Step 5:** Run the structure test. Expected: PASS. Commit `feat(search): list match ids RPC for accent-insensitive list filters (R4)` with the trailer.

**Step 6: Service helper — failing tests** `tests/server/search/list-match.test.ts` (mock `SearchRepository.matchIds`, `getVisibleBuildingIds`, `BuildingVisibilityRepository`):

```ts
  it('passes explicit visible ids for an unscoped admin and returns the matched ids', async () => {
    m.visible.mockResolvedValue(null)
    m.findVisibleIds.mockResolvedValue(['b-1', 'b-2'])
    m.matchIds.mockResolvedValue(['r-1'])
    await expect(listMatchIds(event, admin, 'room', ' nguyen ')).resolves.toEqual(['r-1'])
    expect(m.matchIds).toHaveBeenCalledWith(event, { type: 'room', term: 'nguyen', buildingIds: ['b-1', 'b-2'], sensitiveTenantIds: [], sensitiveAll: false })
  })

  it('adds hidden ids only when an admin lists hidden buildings', async () => { /* includeHidden → findVisibleIds ∪ findHiddenIds */ })
  it('returns [] without calling the RPC when the caller sees no building', async () => { /* visible [] → [] , matchIds not called */ })
  it('returns null for a blank term and when more than 400 ids match (caller keeps ilike)', async () => { /* '  ' → null; 401 ids → null */ })
  it('marks sensitive matching as all only for admins', async () => { /* admin tenant → sensitiveAll true; owner → false + given ids */ })
```

Run `npx vitest run tests/server/search/list-match.test.ts`. Expected: FAIL. Then implement `server/services/search/list-match.ts`:

```ts
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { BuildingVisibilityRepository } from '../../repositories/buildings/visibility'
import { SearchRepository, type ListMatchType } from '../../repositories/search'
import { getVisibleBuildingIds } from '../../utils/scope'

export const LIST_MATCH_CAP = 400

/** Accent-insensitive ids for a list `q`; null = keep the legacy ilike filter (blank term or too many matches). */
export async function listMatchIds(
  event: H3Event,
  user: AuthUser,
  type: ListMatchType,
  rawTerm: string | undefined,
  opts: { includeHidden?: boolean, sensitiveTenantIds?: string[] } = {},
): Promise<string[] | null> {
  const term = (rawTerm ?? '').replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!term) return null
  const visible = await getVisibleBuildingIds(event, user)
  let buildingIds = visible ?? await BuildingVisibilityRepository.findVisibleIds(event)
  if (opts.includeHidden && visible === null) {
    buildingIds = [...buildingIds, ...await BuildingVisibilityRepository.findHiddenIds(event)]
  }
  if (buildingIds.length === 0) return []
  const sensitiveAll = type === 'tenant' && user.app_metadata.role === 'admin'
  const ids = await SearchRepository.matchIds(event, {
    type, term, buildingIds, sensitiveTenantIds: opts.sensitiveTenantIds ?? [], sensitiveAll,
  })
  return ids.length > LIST_MATCH_CAP ? null : ids
}
```

`SearchRepository.matchIds` calls `rpc('search_match_ids', { p_type, p_term, p_building_ids, p_sensitive_tenant_ids, p_sensitive_all })` (generated types after Task 9; until then the existing typed local client gains the function) and maps errors with `throwDbError(error, 'search.matchIds')`. Run the test. Expected: PASS.

**Step 7: Wire the five lists (one failing test per service, then the change):**
- Buildings: `list` computes `match_ids = await listMatchIds(event, user, 'building', opts.q, { includeHidden: opts.include_hidden })`; repository: when `match_ids` is an array, apply `.in('id', match_ids)` (return `{ items: [], total: 0 }` for `[]`) **instead of** the `ilike` `or`; when `null`, keep the `ilike` branch. Both `findAll` branches (rooms-count sort and normal).
- Rooms: same with `'room'`.
- Tenants: non-admin computes `sensitiveSearchIds` as today and passes them as `sensitiveTenantIds`; `match_ids` replaces the `safeSearch`/`sensitiveSearch` `or` (the `.in('id', scopedTenantIds)` scope filter stays, so a match outside scope never shows).
- Contracts: `match_tenant_ids = listMatchIds(…, 'contract_tenant', q)`, `match_room_ids = listMatchIds(…, 'contract_room', q)`; repository keeps `contract_code.ilike` and uses these ids instead of the two `ilike` lookups (fallback to the lookups when either is `null`).
- Invoices: `match_tenant_ids = listMatchIds(…, 'invoice_tenant', query.tenant_search)`; repository uses `tenant_id.in.(…)` instead of `tenant_name/tenant_phone ilike` (fallback when `null`).

Service test shape (rooms; repeat per list with its type):

```ts
  it('filters by accent-insensitive match ids and keeps the scope filter', async () => {
    m.listMatchIds.mockResolvedValue(['r-1'])
    await RoomService.list(event, owner, { q: 'phong dong', page: 1, limit: 20 } as never)
    expect(m.listMatchIds).toHaveBeenCalledWith(event, owner, 'room', 'phong dong', expect.anything())
    expect(m.findAll).toHaveBeenCalledWith(event, expect.objectContaining({ match_ids: ['r-1'], buildingIds: ['b-1'] }))
  })
```

Repository tests (one per list, with the existing query-builder mock): `match_ids: []` returns an empty page without `.or`; `match_ids: ['x']` calls `.in('id', ['x'])` and no `ilike`; `match_ids: null` keeps the exact legacy `or` string.

**Step 8: Palette.** `AppGlobalSearch.vue`: delete `listCanMatchTerm` and its comment; `moreGroups = indexedGroups.filter(group => group.hasMore && group.moreHref)`. Test: "Xem tất cả" renders for the accent-less term `nguyen` when `hasMore`.

**Step 9:** Run `npx vitest run tests/server/search tests/server/buildings tests/server/rooms tests/server/tenants tests/server/contracts tests/server/billing tests/components/app` and `npx vue-tsc -b --noEmit`. Expected: PASS. Commit `feat(search): accent-insensitive list filters (R4)` with the trailer.

**Controller-only:** read-only preflight (`search_fold` present and unchanged, no `search_match_ids`); fixture with the body inlined in one `BEGIN … ROLLBACK`: CHECK 1–7 ok; negative controls (a)–(c) fail as documented; owner approval of this file; apply; post-check (function, `security invoker`, `search_path=""`, execute `service_role` only, history row `20261213090000`); `explain analyze` per type under `set local role service_role` in a rolled-back transaction (< 200 ms each). Browser (Task 10 step 8): `/dashboard/tenants?q=nguyen` equals `?q=Nguyễn`, rooms/contracts/buildings likewise, invoices `tenant_search=nguyen`; an owner never sees another building's row.

### Task 9: Regenerate database types and drop the Waves 2b–5 workarounds (R7)

**Files:**
- Modify: `app/types/database.types.ts` (generated only)
- Modify: `server/repositories/search.ts`, `server/repositories/profit-sharing.ts`, `server/repositories/contracts/move-in-status.ts`, `server/repositories/contracts/deposit-reconciliation.ts`, `server/repositories/operations-report/report.ts`

**Interfaces:**
- Consumes: the applied production schema (after Tasks 2 and 8).
- Produces: generated `Tables<'building_profit_*'>`, `Functions['search_core_entities' | 'save_profit_share_plan' | 'lock_profit_allocation' | 'mutate_profit_distribution' | 'operations_report_finance_snapshot' | 'contract_deposit_received' | 'contract_deposit_reconcile']`. Repository signatures unchanged.

**Step 1 (controller-only):** generate and format, exactly as in `53c3780f`:

```bash
supabase gen types typescript --linked --schema public > app/types/database.types.ts
npx prettier --parser typescript --no-semi --write app/types/database.types.ts
git --no-pager diff --stat app/types/database.types.ts
```

Review the diff: additions for the objects listed above are expected; any removed or retyped existing column or function stops the task (report it as schema drift, R-013). Run `npx vue-tsc -b --noEmit` and `npx vitest run` before any cast change; both must pass. Commit `chore(types): regenerate database types after Wave 5` with the trailer.

**Step 2 (subagent):** remove casts one file at a time; after each file run `npx vue-tsc -b --noEmit` and that file's tests:
- `search.ts`: drop the local `SearchDatabase` type and `as unknown as SupabaseClient<SearchDatabase>`; call `db(event).rpc('search_core_entities', { … })`. Tests: `npx vitest run tests/server/search`.
- `profit-sharing.ts`: drop `ProfitSharingDatabase`, `Table<Row>` and the `client()` cast; use `db(event)`. Keep the mapper row types. If a payload such as `ProfitSharePlanSaveInput` is not assignable to the generated `Json`, cast that argument to `Json` (imported from `~/types/database.types`), never `as never`. Tests: `npx vitest run tests/server/profit-sharing`.
- `move-in-status.ts`, `deposit-reconciliation.ts` (the `RECONCILE_RPC` call only), `operations-report/report.ts` (the `FINANCE_RPC` call only): drop `as never` on the RPC name and arguments. Keep the `'contract_browse_rows' as never` and `operations_report_snapshot` casts unless the generated types make them compile without a cast. Tests: `npx vitest run tests/server/contracts tests/server/operations-report`.

**Step 3:** Run the full `npx vitest run` and `npx vue-tsc -b --noEmit`. Expected: same test count as before plus the tasks' new tests, 0 errors.

**Step 4:** Update `docs/architecture/database.md:266` ("has not been regenerated …") to state the regeneration date and that the profit-sharing and search repositories use generated types. Commit `refactor(db): use generated types for Wave 3–5 tables and RPCs` with the trailer.

---

## Part B — verification

All Part B tasks are **controller-only**: they use the browser against production (`https://localhost:3000`, dev server on the shared database) and/or production SQL. Evidence goes to the session workspace. Each step lists *page → action → expected result → evidence*. A failed expectation stops the task and is recorded; it is never "fixed" by editing data.

### Task 10: Read-only checks that need no QA building

**Preconditions:** Tasks 1, 5, 6 and 8 merged locally (Task 8 migration applied); dev server running; admin signed in. No write in this task.

1. **Palette widths and theme.** `/dashboard` → `Ctrl/⌘ K` → type `dao duy`, then `Đào`, then a contract code and an invoice code copied from the lists → expected: grouped results, keyboard arrows + Enter navigate, focus returns to the trigger on Escape; "Xem tất cả" shown for every term with more results (after Task 8), including `dao duy`. Repeat at 375 px and 768 px (`resize_page`) in dark and light theme. Evidence: 8 screenshots (2 widths × 2 themes × idle/results).
2. **Search with and without diacritics.** Type a tenant surname without diacritics (for example `nguyen`) and with them (`Nguyễn`) → same tenant group; tenant rows show name and code only, never phone/email. Evidence: screenshot + the `GET /api/search` response body with names redacted (keep only `type`, counts and keys).
3. **Profit section empty state.** `/dashboard/operations-report?building_id=<real id>&period_year=2026&period_month=11` → "Chia lợi nhuận · Tạm tính" with "Chưa có tỷ lệ chia cho tháng này"; open "Thiết lập tỷ lệ", then Cancel (never Save) at 375 px, 768 px, light and dark. Expected: no horizontal scroll, modal fits, focus returns to the trigger. Evidence: screenshots.
4. **Hydration.** As in Task 6's controller check; console has no hydration warning on the operations report and the dashboard. Evidence: console log export.
5. **Building page links.** `/dashboard/buildings/<real slug>` → "Xem phòng" and "Xem hợp đồng" open the lists filtered by `building_id`; Back returns; a copied operations-report link with `period_year`/`period_month` restores the month. Evidence: URL list.
6. **Wave 3 Excel export (read-only download).** Operations report of a real **closed** month → "Xuất Excel" → open the file: the finance section (D-07 metrics: issued revenue, cash collection, cash flow, deposits, other income) exists with values equal to the on-screen finance block; the file name has no `qa`. Evidence: screenshot of the sheet section; numbers compared in the note, not pasted.
7. **Search performance (pending from Wave 5).** Rollback-only procedure: `begin; set local role service_role; explain (analyze, buffers) select public.search_core_entities('nguyen', array['building','room','tenant','contract','invoice'], <4 building ids>, <tenant ids>, array[]::uuid[], 6); rollback;` → expected execution time < 500 ms. Evidence: plan text with ids redacted.
8. **Accent-insensitive lists (Task 8).** `/dashboard/tenants?q=nguyen` lists the same rows as `?q=Nguyễn`; rooms, contracts and buildings likewise; `/dashboard/billing/invoices?tenant_search=nguyen` equals the accented search; "Xem tất cả" from the palette for `nguyen` opens a non-empty list. Evidence: row counts per pair.

**Pass:** all 8 steps as expected. Record in `verification.md` under "Wave 5b — read-only".

### Task 11: Create the QA sandbox building (R9, R10 — owner approval required)

**Preconditions:** R9, R10, R13 answered (2026-12-05). Admin signed in. Extra guard: the local dev server is not `deploymentEnv = production`, so `assertPhase01WriteAllowed` rejects writes to any non-QA building with `NONPROD_WRITE_BLOCKED` (confirm once in Task 11 step 2 by reading `server/utils/phase01-write-guard.ts`; never test it with a real write).

1. **Baseline (read-only SQL).** Capture: building count 4, QA count 0; for each real building and the last three months, the operations report totals that the dashboard shows in `real` scope (`GET /api/operations-report?building_id=…&data_scope=real` for 2026-10/11/12, keep only `metrics` totals); counts of rooms, tenants, contracts, invoices, invoice payments, contract payments, audit rows. Evidence: one JSON note in the session workspace.
2. **Outbound guard preflight (read-only).** Confirm in source that `QaOutboundRepository`/the tenant-facing write guard blocks email and push for `is_qa` buildings, and in SQL that `building_invoice_email_settings.auto_send_enabled` defaults to the clone's `false`. If either is not true, stop.
3. **Clone.** `/dashboard/buildings/<Phan Tây Hồ slug>/settings` → Nâng cao → Bản sao QA → name `QA Phan Tây Hồ 5b` → confirm. Expected: success toast with counts; a new building with the `· QA` label. Evidence: screenshot of the result counts.
4. **Post-clone SQL (read-only).** QA count 1; the QA building has `is_qa = true`, `qa_source_building_id` = Phan Tây Hồ, address `Địa chỉ QA (dữ liệu giả)`; every QA tenant name starts with `QA Người thuê`, phone `01%`, email `%@zenohouse.invalid`, `id_number is null`; the contract profile lessor is `QA Bên cho thuê`; no invoice profile row for the QA building; real counts from step 1 unchanged except the global tenant count (+ QA tenants). Evidence: query results (aggregates only).
5. **Remove the copied real-owner assignment (R10).** Settings › Quản lý → the Phan Tây Hồ owner → untick `QA Phan Tây Hồ 5b` → save. Expected: the owner keeps their real buildings; SQL shows 0 assignments of that owner to the QA building; one `user` audit row. Evidence: screenshot + count.
6. **Fictional configuration for DOCX and billing.** In the QA building settings fill the invoice profile with fictional bank data (bank `Ngân hàng QA`, holder `QA ZENO HOUSE`, account `0000000000`) and the lessor with fictional identity (`QA Bên cho thuê`, ID `000000000000`, address `Địa chỉ QA`). Expected: setup readiness shows ready for contract and DOCX. Evidence: readiness screenshot.
7. **Real-scope invariance.** Re-run step 1's report totals for the real buildings: identical. The dashboard in `real` scope is identical; in `qa` scope only the QA building appears. Evidence: diff of the two JSON notes (must be empty for real buildings).

**Pass:** steps 1–7 as expected. Record the QA building id (not its data) in `verification.md`.

### Task 12: Test accounts (R11 — owner approval required)

**Preconditions:** Task 11 passed; Task 2 applied (R11: no manager account before that).

1. Settings › Quản lý → create owner `qa-owner-5b@zenohouse.invalid`, name `QA Chủ nhà 5b`, building `QA Phan Tây Hồ 5b` only, random password (owner's password manager). Expected: success; no email sent (`email_confirm: true`).
2. Create manager `qa-manager-5b@zenohouse.invalid`, name `QA Quản lý 5b`, building `QA Phan Tây Hồ 5b` only.
3. SQL (read-only): both users exist with the right `app_metadata.role`; each has exactly one assignment, to the QA building; two `user` audit rows.

**Pass:** 1–3. Record user ids only.

### Task 13: Admin business run on the QA building

**Rule for every write step:** the URL `building_id` equals the QA id and the header shows `· QA` before clicking. Use a separate browser profile from Task 14.

1. **QA scope end to end.** `/dashboard/operations-report?data_scope=qa` → only the QA building is selectable; `real` hides it; `all` shows both. Export in `qa` scope → the file is marked QA. Dashboard `qa` scope shows the QA building only.
2. **Close a QA month.** Operations report, QA building, the latest month whose cloned billing period is `closed` (expected 2026-11; check in SQL first) → review → close. Expected: closed; reserve accrual applied to the QA reserve fund only.
3. **Save a ratio plan.** "Thiết lập tỷ lệ" → `QA Cổ đông A` 60 %, `QA Cổ đông B` 40 %, remainder A, effective 2026-11 → save. Expected: preview lines match the split rule (floor + remainder to A); one `building_profit_share_plan` audit row.
4. **Lock.** "Chốt số chia" → confirm (with Task 7, the confirm is primary, not red). Expected: allocation with Σ lines = distributable; lock button gone; history empty.
5. **Record, over-pay, void.** "Ghi nhận đã chi" for A with half of A's share → balance updates; again with more than A's remaining → 409 copy "Số tiền vượt phần còn lại của người nhận."; double-click save on a valid payout → one row (SQL count). Void the partial payout with reason `QA kiểm tra hủy` → shown as voided, balance restored.
6. **Re-lock path.** Reopen the QA report → recording now shows `PROFIT_SHARE_REPORT_OPEN` copy; close again → `reopenedAfterAllocation` notice → "Chốt lại số chia" with reason → new allocation, old one in history. Screenshots of the lock confirm in light and dark, 375 px and 768 px.
7. **Default start month (Task 5).** View 2026-10 of the QA building → "Thiết lập tỷ lệ" → the modal defaults to 12/2026 with the "Đã chốt số chia đến tháng 11/2026 …" hint → Cancel.
8. **Wave 4 Done screen and DOCX.** Create one vacant room `QA-501` in the QA building; `/dashboard/contracts/create?building_id=<QA>&room_id=<QA-501>` → quick-create tenant `QA Người thuê mới` phone `0100000501` → partial deposit received → create. Expected: Done screen lists deposit (partial), DOCX, portal account, handover with the right states; links go to `#payments`, `#documents`, tenant accounts `?provision=`/`?q=`, `#meter-readings`. Issue the DOCX and download it (fictional lessor and bank data appear). Open the `?provision=` link → modal prefilled, Cancel (R15); open `?q=` → filtered list.
9. **R-008 two-tab quick create.** Two tabs on the same create URL for another vacant room `QA-502`; quick-create the same name and phone `0100000502` in both, submit tab 1 then tab 2. Expected: tab 2 gets the duplicate/identity conflict copy with a link to the existing tenant; SQL `count(*) where phone = '0100000502'` = 1; one contract at most.
10. **Billing exception panel (R14).** Billing → QA building → open the draft period for the next unbilled month → exception review lists blockers then warnings with human labels and one action each; widen-filter and mobile focus behaviors at 375 px.
11. **Audit visibility as admin.** Building history of the QA building shows the plan, allocation and distribution events.

**Pass:** every step as expected; Task 11 step 7 re-run afterwards shows real-scope totals unchanged.

### Task 14: Owner and manager two-account checks

**Preconditions:** Tasks 12 and 13 done. Separate browser profiles per account.

**Owner (`qa-owner-5b`):**
1. `/dashboard` and building list → only `QA Phan Tây Hồ 5b`; no real building anywhere (lists, selectors, search).
2. Search `QA Người thuê`, `phan tay ho`, a real building name, a real contract code → only QA rows; real names return nothing.
3. Open an admin link `/dashboard/operations-report?building_id=<QA>&data_scope=qa` → scope falls back to `real`; the QA building is not reportable (D-12) → empty/no-building state, no request with `data_scope=qa` in the network log. Direct `GET /api/operations-report?…&data_scope=qa` → 403 "Chỉ quản trị viên được xem dữ liệu QA.". `GET /api/profit-sharing?building_id=<QA>&…` → 403 (Wave 5 R16; R12 default).
4. `GET /api/audit?building_id=<QA>` → events of the QA building only (owners hold `profit-sharing.read`, so profit events are listed).

**Manager (`qa-manager-5b`):**
5. Same as 1–2 (QA only).
6. Operations report → profit-sharing section absent; `GET /api/profit-sharing?…` → 403.
7. `GET /api/audit?building_id=<QA>` → no `building_profit_*` entity types.
8. **Direct PostgREST probes (read-only, curl with the manager's access token and the public anon key):** `GET /rest/v1/audit_events?select=id&limit=1` → error `42501` permission denied (R-016 holds live); `GET /rest/v1/building_profit_allocations?select=id&limit=1` → `42501`; `GET /rest/v1/buildings?select=id` → record only the **row count** (R-019 evidence: > 1 means the unscoped manager policy is live). Never call a write method.

**Pass:** 1–8 as expected (step 8's buildings count is recorded as R-019 evidence, not a pass/fail).

### Task 15: Archive the QA building and disable the test accounts (R13, owner-confirmed 2026-12-05)

**How "archive" works in this app (verified in source):** two independent, admin-only, audited switches exist, and an archived QA building uses **both**:
- **Hide** — `PATCH /api/buildings/:id/visibility { is_hidden: true }` (`buildings.visibility.manage`, admin only; audit `BUILDING_VISIBILITY_CHANGED`). `getVisibleBuildingIds` drops hidden buildings, so they disappear from every list, the header search (Wave 5 passes visible ids only), the dashboard and every reporting data scope including `qa` and `all` (`building-visibility.md`: "Hidden buildings stay excluded in every data scope"). Direct links still resolve for the admin, so history stays inspectable.
- **Archive status** — the building list "Lưu trữ" action (bulk `archive`, or `DELETE /api/buildings/:id?force=true`) sets `status = 'inactive'` (audit `BUILDING_ARCHIVED`). `runMonthEndClose` only iterates `status = 'active'` buildings, so the month-end scheduler stops closing QA billing periods and reports (no further reserve accruals).
- Nothing is deleted: tenants, contracts, invoices, allocations, distributions and audit stay as history. Real-scope reports already excluded QA (`getReportingScope` filters `is_qa`); hiding additionally removes it from `qa`/`all`.

**Steps (controller-only):**
1. **Close out writes.** Void any active QA profit distribution with reason `QA lưu trữ 5b` (never delete); leave the draft billing period from Task 13 as draft (it is never issued: email auto-send is off and the outbound guard blocks QA). No contract is terminated (that would write settlement rows); contracts stay `active` inside an inactive, hidden building.
2. **Disable test accounts.** Settings › Quản lý → delete `qa-owner-5b` and `qa-manager-5b`. Expected: `deactivated` (soft delete, because audit rows reference them) or `deleted`; sign-in fails. SQL: 0 non-deactivated managers.
3. **Archive.** Buildings list → select `QA Phan Tây Hồ 5b` → "Lưu trữ" → confirm. Expected: status "Lưu trữ"; one `BUILDING_ARCHIVED` audit row.
4. **Hide.** Settings › Tòa nhà (`/dashboard/settings/buildings`, admin) → turn off visibility of the QA building → confirm. Expected: `isHidden: true`; one `BUILDING_VISIBILITY_CHANGED` audit row.
5. **Exclusion checks (read-only):**
   - SQL: QA building `is_qa = true, status = 'inactive', is_hidden = true`; 0 assignments to it.
   - Admin: `/dashboard/buildings` omits it (shown only with `include_hidden=true`); `Ctrl/⌘ K` for `QA Phan` and `QA Người thuê` returns nothing; dashboard and operations report in `real`, `qa` and `all` show no QA building and the data-scope selector is hidden (no visible QA building); export in `all` scope contains no QA rows.
   - Real totals: Task 11 step 1 JSON re-captured → identical for every real building.
   - Scheduler: the next month-end run result (`buildingsProcessed`) does not include the QA id (record at the next run; until then cite `month-end-close.ts:40-43`).
6. **Record** in `verification.md`: QA building id, archive + hide audit ids, the exclusion checks, the account deactivation results. Wave 6 reuse: an admin re-activates ("Kích hoạt") and un-hides the same building (both audited) instead of cloning again; new test accounts per wave.

### Task 16: Docs, verification and checklist

**Files:**
- Modify: `docs/changes/zeno-house-v2-optimization/verification.md` (new section "Wave 5b — follow-ups and QA verification")
- Modify: `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-016 remediated with migration and evidence; R-017 remediated; R-018 remediated by `wave-5-rollback.md`; R-008 result; new **R-019** "unscoped manager RLS on tables granted to `authenticated`" with owner, containment from R2 and exit "Wave 6 revokes unused grants")
- Modify: `docs/changes/zeno-house-v2-optimization/implementation-plan.md` (Wave roadmap row "5b" with a link to this plan; Decision Register: append the owner answers to D-14 or add D-15 for R1–R16 of this plan)
- Modify: `docs/capabilities/entity-audit-log.md` (manager RLS safety net scope), `docs/capabilities/operations-report.md` (plan start month rule), `docs/capabilities/admin-shell.md` (R4: accent-insensitive list filters, "Xem tất cả" for every term), the list capabilities that describe `q` (buildings, rooms, tenants, contracts, invoice list) one sentence each, `docs/capabilities/building-visibility.md` (archived QA building = inactive + hidden), `docs/ui-patterns/design-system.md` (Task 7), `docs/architecture/database.md` (policy names, regenerated types)

**Steps:**
1. **Verification.** Per task: commands and pass counts, full `npx vitest run` count, `npx vue-tsc -b --noEmit`, `npm run knowledge:check`; the Task 2 and Task 4 fixture runs with their negative controls; the R3 dry run (if approved); the migration apply and post-checks; Part B results step by step with evidence locations; "CI pending" until the owner pushes.
2. **Checklist.** In `implementation-plan.md`, mark only what passed; anything not run stays "pending" with the reason.
3. Run `npm run knowledge:check` and `git diff --check`.
4. Commit `docs(v2): record wave 5b follow-ups and QA verification` with the trailer.

## Execution order and dependencies

| Task | Depends on | Owner answer | Who |
|---|---|---|---|
| 1, 4, 5, 6 | — | — | subagent (+ controller checks) |
| 3 | — (SQL text includes Task 2's policies) | R3 for the dry run only | subagent; controller dry run |
| 2 | — | R1 | subagent; controller apply |
| 7 | — | R5 (yes) | subagent |
| 8 | — | R4 = A (controller ruling) + file approval | subagent; controller apply |
| 9 | 2 and 8 applied | — | controller (generate) → subagent (casts) |
| 10 | 1, 5, 6, 8 | — | controller |
| 11 | 10 | R9, R10, R13 | controller |
| 12 | 11, 2 | R11 (and R2) | controller |
| 13 | 11 (7 for the primary-confirm screenshot) | — | controller |
| 14 | 12, 13 | R12 optional | controller |
| 15 | 14 | R13 (archive) | controller |
| 16 | all | — | controller |
