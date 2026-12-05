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
  -- The same shareholder twice in one plan, a ratio outside 1-10000, or a malformed number/uuid in the payload.
  when unique_violation or check_violation or data_exception then raise exception 'PROFIT_SHARE_INVALID';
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
    or jsonb_typeof(p_payload->'basis') is distinct from 'object'
    or jsonb_typeof(p_payload->'expected_closed_at') is distinct from 'string' then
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
  v_alloc_closed timestamptz;
  v_alloc_reserve numeric;
  v_live_reserve numeric;
  v_paid numeric;
  v_period public.operations_report_periods%rowtype;
  v_audit public.audit_events%rowtype;
  v_before public.building_profit_distributions%rowtype;
  v_row public.building_profit_distributions%rowtype;
  v_action text;
begin
  if p_action is null or p_action not in ('create', 'void') or jsonb_typeof(p_payload) is distinct from 'object'
    or (p_action = 'create') <> (p_distribution_id is null)
    or p_payload - (case p_action
      when 'create' then array['building_id', 'period_year', 'period_month', 'shareholder_id', 'amount', 'paid_date',
        'operation_id', 'method', 'reference', 'note']
      else array['void_reason'] end) <> '{}'::jsonb then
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

  -- Recording takes the report lock first (same key and order as lock_profit_allocation) so a close/reopen
  -- cannot interleave. Voiding a mistaken record stays allowed on a reopened month, so it skips it.
  if p_action = 'create' then
    perform pg_advisory_xact_lock(hashtextextended(format('operations-report:%s:%s:%s', v_building, v_year, v_month), 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('profit-share:' || v_building::text, 0));

  if p_action = 'create' then
    -- A replay of an already recorded operation returns the original row even if the report changed since.
    select * into v_audit from public.audit_events where operation_id = v_operation;
    if found then
      if v_audit.action <> 'building_profit_distribution.recorded' or v_audit.actor_id is distinct from p_actor_id
        or v_audit.building_id is distinct from v_building then
        raise exception 'PROFIT_SHARE_OPERATION_CONFLICT';
      end if;
      return v_audit.after_data;
    end if;

    select l.amount, a.report_closed_at, a.reserve_accrual into v_allocated, v_alloc_closed, v_alloc_reserve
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

    select * into v_period from public.operations_report_periods
    where building_id = v_building and period_year = v_year and period_month = v_month;
    if not found or v_period.status <> 'closed' then raise exception 'PROFIT_SHARE_REPORT_OPEN'; end if;
    if v_period.closed_at is distinct from v_alloc_closed then raise exception 'PROFIT_SHARE_REPORT_CHANGED'; end if;

    -- Refreshing the reserve accrual changes the figures without reopening the report.
    select coalesce(sum(t.amount), 0) into v_live_reserve
    from public.reserve_fund_transactions t
    join public.reserve_funds f on f.id = t.fund_id
    where f.building_id = v_building and t.source = 'monthly_accrual' and t.voided_at is null
      and t.period_year = v_year and t.period_month = v_month;
    if v_live_reserve is distinct from v_alloc_reserve then raise exception 'PROFIT_SHARE_REPORT_CHANGED'; end if;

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
