-- PR 05 (MM-04A/06) Task 31, D2 (design §13.5): dashboard_source_snapshot_v2.
-- FILE ONLY in PR 05: do not apply, no `db push`, no database.types.ts regeneration until the owner rolls it out.
-- Code calls it only when NUXT_DASHBOARD_SNAPSHOT_V2=true and falls back to v1 (PGRST202 / 42883) while it is
-- missing, so applying this file before or after the deploy is safe in either order.
--
-- Why: v1 (supabase/sql-editor/phase-3-final-dashboard-billing-rpcs.sql) keeps only `period_year = p_current_year`,
-- so in January the December debt disappears from the overdue alerts (count and amount).
-- What changes against v1 (same arguments, same top-level JSON keys):
--   * periods  = periods of the current year UNION periods of earlier years that still carry a payable invoice
--                (status issued/partial/overdue, balance_amount > 0).
--   * invoices = invoices of the current year UNION those payable invoices of earlier years. Each row carries only
--                billing_period_id, total_amount, paid_amount, balance_amount, status, overdue_date and
--                invoice_charges (charge_type, amount); earlier-year rows have invoice_charges = [] because the
--                revenue chart and breakdown stay within the year (MM-G20: no to_jsonb(i), no invoice_profile_snapshot).
--   * buildings, rooms, tenant and contract counters are identical to v1.
-- v1 is not changed. Rollback: `drop function if exists public.dashboard_source_snapshot_v2(uuid[], integer, integer,
-- date, date, date);` after setting NUXT_DASHBOARD_SNAPSHOT_V2=false.
-- Fixture: supabase/tests/mm05-dashboard-snapshot-v2.sql (rollback-only).
begin;
set local lock_timeout = '5s';

create or replace function public.dashboard_source_snapshot_v2(
  p_building_ids uuid[],
  p_current_year integer,
  p_current_month integer,
  p_today date,
  p_expiring_soon date,
  p_expiring_urgent date
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with scoped_buildings as (
    select b.id, b.slug, b.name from public.buildings b
    where p_building_ids is null or b.id = any(p_building_ids)
  ), scoped_contracts as (
    select c.* from public.contracts c join scoped_buildings b on b.id = c.building_id
  ), year_periods as (
    select bp.* from public.billing_periods bp join scoped_buildings b on b.id = bp.building_id
    where bp.period_year = p_current_year
  ), carried_invoices as (
    -- Earlier-year invoices that still owe money; the overdue rule itself stays in TypeScript.
    select i.billing_period_id, i.total_amount, i.paid_amount, i.balance_amount, i.status, i.overdue_date
    from public.invoices i
    join public.billing_periods bp on bp.id = i.billing_period_id
    join scoped_buildings b on b.id = bp.building_id
    where bp.period_year < p_current_year
      and i.status in ('issued', 'partial', 'overdue')
      and i.balance_amount > 0
  ), periods as (
    select yp.* from year_periods yp
    union all
    select bp.* from public.billing_periods bp
    where bp.id in (select ci.billing_period_id from carried_invoices ci)
  ), invoice_rows as (
    select jsonb_build_object(
      'billing_period_id', i.billing_period_id,
      'total_amount', i.total_amount,
      'paid_amount', i.paid_amount,
      'balance_amount', i.balance_amount,
      'status', i.status,
      'overdue_date', i.overdue_date,
      'invoice_charges', coalesce((
        select jsonb_agg(jsonb_build_object('charge_type', c.charge_type, 'amount', c.amount))
        from public.invoice_charges c where c.invoice_id = i.id
      ), '[]'::jsonb)
    ) as value
    from public.invoices i join year_periods yp on yp.id = i.billing_period_id
    union all
    select jsonb_build_object(
      'billing_period_id', ci.billing_period_id,
      'total_amount', ci.total_amount,
      'paid_amount', ci.paid_amount,
      'balance_amount', ci.balance_amount,
      'status', ci.status,
      'overdue_date', ci.overdue_date,
      'invoice_charges', '[]'::jsonb
    )
    from carried_invoices ci
  ), tenant_ids as (
    select tenant_id as id from scoped_contracts
    union
    select co.tenant_id from public.contract_occupants co join scoped_contracts c on c.id = co.contract_id
  )
  select jsonb_build_object(
    'buildings', coalesce((select jsonb_agg(to_jsonb(b) order by b.name) from scoped_buildings b), '[]'::jsonb),
    'rooms', coalesce((select jsonb_agg(to_jsonb(r)) from public.rooms r join scoped_buildings b on b.id = r.building_id), '[]'::jsonb),
    'tenant_count', case when p_building_ids is null
      then (select count(*) from public.tenants)
      else (select count(*) from tenant_ids)
    end,
    'active_contract_count', (select count(*) from scoped_contracts where status = 'active'),
    'expiring_contract_count', (select count(*) from scoped_contracts where status = 'active' and end_date between p_today and p_expiring_soon),
    'urgent_contract_count', (select count(*) from scoped_contracts where status = 'active' and end_date between p_today and p_expiring_urgent),
    'periods', coalesce((select jsonb_agg(to_jsonb(p)) from periods p), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(value) from invoice_rows), '[]'::jsonb)
  );
$$;

-- R-019: EXECUTE to PUBLIC is a global default the per-schema revoke does not cover; revoke it here.
revoke all on function public.dashboard_source_snapshot_v2(uuid[], integer, integer, date, date, date) from public, anon, authenticated;
grant execute on function public.dashboard_source_snapshot_v2(uuid[], integer, integer, date, date, date) to service_role;

commit;
