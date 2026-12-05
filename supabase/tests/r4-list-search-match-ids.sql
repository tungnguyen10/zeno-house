-- R4 list search fixture. Run in ONE transaction after the body of
-- 20261213090000_list_search_match_ids.sql (without its transaction statements); this file ends with ROLLBACK.
-- Requires public.search_fold from 20261212080000. All rows are fictional and created here.
-- Negative control (a): run this file once WITHOUT the migration body. It must fail at CHECK 1 with
-- `function public.search_match_ids(unknown, unknown, uuid[], unknown, boolean) does not exist`.
-- Negative control (b): migration body with `b.id = any(p_building_ids)` replaced by `true` must fail at CHECK 1
-- (the foreign building is returned).
-- Negative control (c): the sensitive condition `(coalesce(p_sensitive_all, false) or t.id = any(p_sensitive_tenant_ids))`
-- replaced by `true` must fail at CHECK 4 (email matched without full access).
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  t2 uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  none uuid[] := array[]::uuid[];
  n integer;
begin
  insert into public.buildings(id, name, address, code, slug) values
    (b, 'Tòa Ánh Dương R4', 'Số 1 Đường Giả Lập', 'r4-' || b::text, 'r4-' || b::text),
    (b2, 'Tòa Ánh Dương R4 khác', 'Fixture', 'r4-' || b2::text, 'r4-' || b2::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r, b, 'R4-101', 'r4-' || r::text, 'r4-' || r::text),
    (r2, b2, 'R4-102', 'r4-' || r2::text, 'r4-' || r2::text);
  insert into public.tenants(id, full_name, phone, code, email, id_number) values
    (t, 'Nguyễn Thị Hằng R4', '0999040001', 'r4-' || t::text, 'hang.r4@example.test', 'R4ID0001'),
    (t2, 'Nguyễn Thị Hằng R4 khác', '0999040002', 'r4-' || t2::text, null, null);
  insert into public.contracts (id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    (c, 'R4-HD-' || c::text, b, r, t, '2099-01-01', '2099-12-31', 3000000, 0, 5, 1),
    (c2, 'R4-HD-' || c2::text, b2, r2, t2, '2099-01-01', '2099-12-31', 3000000, 0, 5, 1);

  -- CHECK 1: accent-less input finds the accented building; the foreign building is never returned.
  if public.search_match_ids('building', 'anh duong r4', array[b], null, false) <> array[b] then
    raise exception 'CHECK 1 FAILED: %', public.search_match_ids('building', 'anh duong r4', array[b], null, false);
  end if;
  raise notice 'CHECK 1 ok';

  -- CHECK 2: rooms are found only inside the passed building ids, in both directions.
  if public.search_match_ids('room', 'r4-10', array[b], null, false) <> array[r] then raise exception 'CHECK 2 FAILED: in-scope room'; end if;
  if public.search_match_ids('room', 'r4-10', array[b2], null, false) <> array[r2] then raise exception 'CHECK 2 FAILED: foreign room returned'; end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3 (negative): null and empty building arrays return nothing for every type; unknown types return nothing.
  if public.search_match_ids('building', 'r4', null, null, true) <> none
    or public.search_match_ids('room', 'r4', null, null, true) <> none
    or public.search_match_ids('tenant', 'r4', null, null, true) <> none
    or public.search_match_ids('contract_tenant', 'r4', null, null, true) <> none
    or public.search_match_ids('contract_room', 'r4', null, null, true) <> none
    or public.search_match_ids('invoice_tenant', 'r4', null, null, true) <> none then
    raise exception 'CHECK 3 FAILED: null building array returned rows';
  end if;
  if public.search_match_ids('building', 'r4', none, null, true) <> none
    or public.search_match_ids('room', 'r4', none, null, true) <> none
    or public.search_match_ids('tenant', 'r4', none, null, true) <> none
    or public.search_match_ids('contract_tenant', 'r4', none, null, true) <> none
    or public.search_match_ids('contract_room', 'r4', none, null, true) <> none
    or public.search_match_ids('invoice_tenant', 'r4', none, null, true) <> none then
    raise exception 'CHECK 3 FAILED: empty building array returned rows';
  end if;
  if public.search_match_ids('unknown', 'r4', array[b, b2], array[t], true) <> none then
    raise exception 'CHECK 3 FAILED: unknown type returned rows';
  end if;
  raise notice 'CHECK 3 ok';

  -- CHECK 4 (negative): email and ID number match only for sensitive tenants; phone always matches.
  if public.search_match_ids('tenant', 'hang.r4@example', array[b], none, false) <> none then
    raise exception 'CHECK 4 FAILED: email matched without full access';
  end if;
  if public.search_match_ids('tenant', 'r4id0001', array[b], none, false) <> none then
    raise exception 'CHECK 4 FAILED: ID number matched without full access';
  end if;
  if public.search_match_ids('tenant', 'hang.r4@example', array[b], array[t2], false) <> none then
    raise exception 'CHECK 4 FAILED: email matched for another tenant''s access';
  end if;
  if public.search_match_ids('tenant', 'hang.r4@example', array[b], array[t], false) <> array[t] then
    raise exception 'CHECK 4 FAILED: email not matched for a sensitive tenant';
  end if;
  if public.search_match_ids('tenant', 'r4id0001', array[b], null, true) <> array[t] then
    raise exception 'CHECK 4 FAILED: ID number not matched with sensitive_all';
  end if;
  if public.search_match_ids('tenant', '0999040001', array[b], none, false) <> array[t] then
    raise exception 'CHECK 4 FAILED: phone not matched';
  end if;
  raise notice 'CHECK 4 ok';

  -- CHECK 5: contract tenants and rooms follow the passed building ids.
  if public.search_match_ids('contract_tenant', 'nguyen thi hang r4 khac', array[b], null, false) <> none then
    raise exception 'CHECK 5 FAILED: tenant leaked across buildings';
  end if;
  if public.search_match_ids('contract_tenant', 'nguyen thi hang r4 khac', array[b2], null, false) <> array[t2] then
    raise exception 'CHECK 5 FAILED: tenant not found in its building';
  end if;
  if public.search_match_ids('contract_room', 'r4-10', array[b], null, false) <> array[r]
    or public.search_match_ids('contract_room', 'r4-10', array[b2], null, false) <> array[r2] then
    raise exception 'CHECK 5 FAILED: contract rooms';
  end if;
  raise notice 'CHECK 5 ok';

  -- CHECK 6: invoice tenants by accent-less name and by phone, scoped like CHECK 5.
  if public.search_match_ids('invoice_tenant', 'nguyen thi hang r4 khac', array[b], null, false) <> none
    or public.search_match_ids('invoice_tenant', '0999040002', array[b], null, false) <> none then
    raise exception 'CHECK 6 FAILED: tenant leaked across buildings';
  end if;
  if public.search_match_ids('invoice_tenant', 'nguyen thi hang r4 khac', array[b2], null, false) <> array[t2]
    or public.search_match_ids('invoice_tenant', '0999040002', array[b2], null, false) <> array[t2] then
    raise exception 'CHECK 6 FAILED: tenant not found in its building';
  end if;
  if public.search_match_ids('invoice_tenant', 'hang.r4@example', array[b], array[t], true) <> none then
    raise exception 'CHECK 6 FAILED: invoice tenants matched on email';
  end if;
  raise notice 'CHECK 6 ok';

  -- CHECK 7 (negative): wildcards are literal; the result is capped at 401 ids.
  if public.search_match_ids('building', '%%', array[b, b2], null, false) <> none
    or public.search_match_ids('tenant', '_', array[b, b2], array[t, t2], true) <> none then
    raise exception 'CHECK 7 FAILED: wildcard matched';
  end if;
  insert into public.rooms(id, building_id, room_number, code, slug)
    select gen_random_uuid(), b, 'R4-X' || g::text, 'r4x-' || b::text || '-' || g::text, 'r4x-' || b::text || '-' || g::text
    from generate_series(1, 402) g;
  n := cardinality(public.search_match_ids('room', 'r4-x', array[b], null, false));
  if n <> 401 then raise exception 'CHECK 7 FAILED: cap returned % ids', n; end if;
  raise notice 'CHECK 7 ok';
end $$;
rollback;
