-- R-016 fixture. Run in ONE transaction after the body of 20261213080000_audit_policy_scope.sql
-- (without its transaction wrapper); this file ends with ROLLBACK. All rows are fictional and created here.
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
    (mgr, 'authenticated', 'authenticated', mgr::text || '@example.invalid', '{"role":"manager"}'),
    (own, 'authenticated', 'authenticated', own::text || '@example.invalid', '{"role":"owner"}');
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
