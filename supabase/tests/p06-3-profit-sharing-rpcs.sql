-- P06-3 RPC fixture (D-08). Run in ONE transaction after BOTH migration bodies
-- (20261212090000_profit_sharing_schema.sql, then 20261212100000_profit_sharing_rpcs.sql, without their
-- transaction wrappers); this file ends with ROLLBACK. Fictional building, period 2099, operation ids generated here.
-- Reads auth.users to pick one admin, one owner and one tenant-role user; the owner's assignment is created inside the transaction.
-- Negative control: run this file once with ONLY the schema body. It must fail at CHECK 1 with
-- `function public.save_profit_share_plan(uuid, jsonb) does not exist`. CHECKs 2, 3, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15 and 16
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
  manager_id uuid;
  stranger uuid;
  dist2_payload jsonb;
  dist2 jsonb;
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
  select id into manager_id from auth.users where raw_app_meta_data->>'role' = 'manager' order by created_at limit 1;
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
  insert into public.reserve_funds(building_id) values (b)
    on conflict (building_id) do update set building_id = excluded.building_id returning id into fund;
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

  -- CHECK 12 (R9, negative): users without access cannot record or void distributions.
  -- The owner's assignment is removed inside the transaction; a manager is only tested when one exists.
  dist2_payload := dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1000);
  dist2 := public.mutate_profit_distribution('create', null, dist2_payload, owner_id);
  delete from public.user_building_assignments where user_id = owner_id and building_id = b;
  foreach stranger in array array[owner_id, tenant_user_id, coalesce(manager_id, tenant_user_id)] loop
    begin
      perform public.mutate_profit_distribution('create', null,
        dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1), stranger);
      raise exception 'CHECK 12 FAILED: create accepted';
    exception when raise_exception then
      if sqlerrm <> 'PROFIT_SHARE_FORBIDDEN' then raise exception 'CHECK 12 FAILED: create %', sqlerrm; end if;
    end;
    begin
      perform public.mutate_profit_distribution('void', (dist2->>'id')::uuid, jsonb_build_object('void_reason', 'Không có quyền'), stranger);
      raise exception 'CHECK 12 FAILED: void accepted';
    exception when raise_exception then
      if sqlerrm <> 'PROFIT_SHARE_FORBIDDEN' then raise exception 'CHECK 12 FAILED: void %', sqlerrm; end if;
    end;
  end loop;
  insert into public.user_building_assignments(user_id, building_id) values (owner_id, b);
  if (select voided_at from public.building_profit_distributions where id = (dist2->>'id')::uuid) is not null then
    raise exception 'CHECK 12 FAILED: distribution voided by an unauthorized user';
  end if;
  raise notice 'CHECK 12 ok';

  -- CHECK 13: after the report is reopened, recording is rejected, a replay still returns the original row,
  -- and voiding a mistaken record is still allowed.
  update public.operations_report_periods
    set status = 'open', close_source = null, closed_at = null, closed_by = null,
      reopened_at = now(), reopened_by = admin_id
    where building_id = b and period_year = 2099 and period_month = 1;
  begin
    perform public.mutate_profit_distribution('create', null,
      dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1), owner_id);
    raise exception 'CHECK 13 FAILED: recorded against a reopened report';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_REPORT_OPEN' then raise exception 'CHECK 13 FAILED: %', sqlerrm; end if;
  end;
  if public.mutate_profit_distribution('create', null, dist2_payload, owner_id)->>'id' <> dist2->>'id' then
    raise exception 'CHECK 13 FAILED: replay changed after reopen';
  end if;
  perform public.mutate_profit_distribution('void', (dist2->>'id')::uuid, jsonb_build_object('void_reason', 'Nhập nhầm'), owner_id);
  if (select voided_at from public.building_profit_distributions where id = (dist2->>'id')::uuid) is null then
    raise exception 'CHECK 13 FAILED: void rejected on a reopened month';
  end if;
  raise notice 'CHECK 13 ok';

  -- CHECK 14: a report re-closed with a different close time rejects recording (figures may have changed).
  update public.operations_report_periods
    set status = 'closed', close_source = 'manual', closed_at = closed + interval '1 day', closed_by = admin_id
    where building_id = b and period_year = 2099 and period_month = 1;
  begin
    perform public.mutate_profit_distribution('create', null,
      dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1), owner_id);
    raise exception 'CHECK 14 FAILED: recorded against a re-closed report';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_REPORT_CHANGED' then raise exception 'CHECK 14 FAILED: %', sqlerrm; end if;
  end;
  raise notice 'CHECK 14 ok';

  -- CHECK 16 (negative, then positive): a refreshed reserve accrual under an unchanged close time makes the locked
  -- allocation stale, so recording is rejected until the figures match again.
  update public.operations_report_periods
    set closed_at = closed
    where building_id = b and period_year = 2099 and period_month = 1;
  update public.reserve_fund_transactions set amount = 90000
    where fund_id = fund and source = 'monthly_accrual' and period_year = 2099 and period_month = 1;
  begin
    perform public.mutate_profit_distribution('create', null,
      dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1), owner_id);
    raise exception 'CHECK 16 FAILED: recorded against a changed reserve accrual';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_REPORT_CHANGED' then raise exception 'CHECK 16 FAILED: %', sqlerrm; end if;
  end;
  update public.reserve_fund_transactions set amount = 100000
    where fund_id = fund and source = 'monthly_accrual' and period_year = 2099 and period_month = 1;
  perform public.mutate_profit_distribution('create', null,
    dist_payload || jsonb_build_object('operation_id', gen_random_uuid(), 'amount', 1), owner_id);
  raise notice 'CHECK 16 ok';

  -- CHECK 15 (negative): a lock without expected_closed_at is malformed, not a stale report.
  begin
    perform public.lock_profit_allocation(admin_id, (lock_payload - 'expected_closed_at') || jsonb_build_object('operation_id', gen_random_uuid()));
    raise exception 'CHECK 15 FAILED: lock without expected_closed_at accepted';
  exception when raise_exception then
    if sqlerrm <> 'PROFIT_SHARE_INVALID' then raise exception 'CHECK 15 FAILED: %', sqlerrm; end if;
    raise notice 'CHECK 15 ok';
  end;
end $$;
rollback;
