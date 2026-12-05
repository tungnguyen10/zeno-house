-- P06-3 schema fixture (D-08). Run in ONE transaction after the body of
-- 20261212090000_profit_sharing_schema.sql (without its own transaction statements); this file ends with ROLLBACK.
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
