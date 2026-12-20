---
type: Change Design
title: "Wave 5 rollback SQL (not executed)"
status: draft
tags: [v2, rollback, recovery]
---

# Wave 5 rollback SQL (not executed)

Reviewed rollback blocks for the Wave 5 migrations and the two Wave 5b migrations (R-018). Nothing here has been applied. Each block is self-contained, runs in its own transaction and is written with `commit;`. A dry run replaces `commit;` with `rollback;` and runs inside the rollback-only procedure.

## 1. When to use and order

Use only after an owner decision, one block per approval, newest first:

0. R-019 client grants (`20261220150000`, not applied yet; see section 9)
1. `20261213090000` list search (`search_match_ids`)
2. R-016 policies (`20261213080000`)
3. Profit-sharing RPCs (`20261212100000`)
4. Profit-sharing schema (`20261212090000`)
5. Palette search (`20261212080000`)

Rules:

- Revert or redeploy the app first, or ship it with the profit-sharing section and search hidden: the API returns 500 when its functions are missing.
- R-013: no backups exist. Dropping a table with rows destroys them, so the schema block refuses to run on non-empty tables. Forward-fix is preferred once real profit-sharing data exists.
- Removing a `supabase_migrations.schema_migrations` row is history repair and needs its own approval. Without it, record the rollback in `verification.md` and re-apply under a new version.
- Every block is `drop ... if exists` or restores a captured definition, so it is safe to run when `20261213090000` has not been applied yet.

## 2. List search (`20261213090000`)

Restore the Wave 5 palette gate in the app before or with this block. The function depends on `search_fold`, so it is dropped first.

```sql
begin;
set local lock_timeout = '5s';
drop function if exists public.search_match_ids(text, text, uuid[], uuid[], boolean);
commit;
```

Dry run (controller evidence): this block was dry-run on 2026-12-05 after `20261213090000` was applied, inside `BEGIN … ROLLBACK`. It succeeded and nothing persisted.

## 3. R-016 policies (`20261213080000`)

Restoring the old policies re-opens the defect; use only if the new policy blocks something legitimate. The restored text is the original from `20260630100000_audit_events.sql` and `20260611000000_billing_runtime.sql`.

```sql
begin;
set local lock_timeout = '5s';
drop policy if exists audit_events_manager_select_assigned on public.audit_events;
drop policy if exists audit_events_manager_select on public.audit_events;
create policy audit_events_manager_select on public.audit_events
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager' and building_id is not null);
drop policy if exists audit_events_manager_insert on public.audit_events;
create policy audit_events_manager_insert on public.audit_events
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager' and building_id is not null);
drop policy if exists billing_audit_events_manager_select_assigned on public.billing_audit_events;
drop policy if exists billing_audit_events_manager_select on public.billing_audit_events;
create policy billing_audit_events_manager_select on public.billing_audit_events
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
drop policy if exists billing_audit_events_manager_insert on public.billing_audit_events;
create policy billing_audit_events_manager_insert on public.billing_audit_events
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'manager');
commit;
```

## 4. Profit-sharing RPCs (`20261212100000`)

```sql
begin;
set local lock_timeout = '5s';
drop function if exists public.mutate_profit_distribution(text, uuid, jsonb, uuid);
drop function if exists public.lock_profit_allocation(uuid, jsonb);
drop function if exists public.save_profit_share_plan(uuid, jsonb);
drop function if exists public.profit_share_split(numeric, uuid);
commit;
```

## 5. Profit-sharing schema (`20261212090000`)

Drop order follows the foreign keys. The audit check is restored `NOT VALID` so existing `building_profit_*` audit rows (history is never deleted) stay while new inserts are checked; `VALIDATE CONSTRAINT` would fail while such rows exist and must not be run. The pre-Wave-5 definition is the current one minus the profit-sharing clause, captured 2026-12-05.

```sql
begin;
set local lock_timeout = '5s';
lock table public.building_profit_shareholders, public.building_profit_share_plans, public.building_profit_allocations, public.building_profit_distributions in access exclusive mode;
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

## 6. Palette search (`20261212080000`)

Run only after block 2 (`search_match_ids` depends on `search_fold`).

```sql
begin;
set local lock_timeout = '5s';
drop function if exists public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer);
drop function if exists public.search_fold(text);
commit;
```

## 7. Post-rollback checks (read-only)

- Objects are absent: `search_match_ids`, `search_core_entities`, `search_fold`, the four profit functions, the six `building_profit_*` tables, `audit_events_manager_select_assigned`, `billing_audit_events_manager_select_assigned`.
- `audit_events_entity_type_check` has `convalidated = false` and the same entity type list as section 5 (compare the flag and the type list, not the definition text).
- After block 3 the four restored policies exist: `audit_events_manager_select`, `audit_events_manager_insert`, `billing_audit_events_manager_select`, `billing_audit_events_manager_insert`.
- `audit_events` row count is unchanged.
- `GET /api/search` and the profit-sharing section are hidden or return their documented error.

## 8. Dry-run checks (controller)

After each block with `commit;` replaced by `rollback;`, run from section 7 the opposite expectations: every Wave 5 object still exists, `audit_events_entity_type_check` still contains the profit-sharing clause, `has_table_privilege('authenticated', 'public.audit_events', 'select') = false`, and row counts are unchanged. If a QA allocation exists, the schema block must stop with `R018_TABLES_NOT_EMPTY`; record that the guard works.

## 9. R-019 client grants (`20261220150000`)

Status: file only, not applied (W5b-4 awaits the owner's approval). Revoking grants destroys no data, but it does lose the exact previous grant set, so the rollback input is captured first.

Before applying:

1. Run `supabase/verification/r019_client_grants_snapshot.sql` (read-only) and store its full output outside the repository, for example as `r019-grants-before.csv`. Do not commit it.
2. Run `supabase/tests/r019-client-grants.sql` with the migration body in a rolled-back transaction on a suitable database, then its negative control (without the body: CHECK 2 must fail).

Rollback restores exactly the captured rows, nothing wider. Load the stored snapshot into a temporary table and generate the statements; review the generated text before running it:

```sql
begin;
set local lock_timeout = '5s';
create temporary table r019_before (
  object_kind text, object text, grantee text, privilege_type text, is_grantable boolean, owner text
) on commit drop;
-- \copy r019_before from 'r019-grants-before.csv' with (format csv, header true)
select case
  when object_kind in ('table', 'sequence') then format('grant %s on %s %s to %s;', privilege_type, object_kind, object, grantee)
  when object_kind = 'function' then format('grant %s on function %s to %s;', privilege_type, object, grantee)
  else format('alter default privileges for role %s in schema public grant %s on %s to %s;',
    owner, privilege_type, split_part(split_part(object_kind, ': ', 2), ' ', 1), grantee)
end as statement
from r019_before
where grantee in ('anon', 'authenticated', 'public')
order by object_kind, object, grantee, privilege_type;
rollback;
```

Run the generated statements in one `begin; set local lock_timeout = '5s'; … commit;` block. `service_role` rows need no restore because the migration never revokes from `service_role`.

Post-rollback check: run the snapshot again; the `anon`, `authenticated` and `public` rows must match the stored "before" output row for row. Still open after R-019, outside this migration: shorter token lifetime and session revocation on user delete (W5b-4).
