-- P08-3 search fixture (D-10, R5). Run in ONE transaction after the body of
-- 20261212080000_global_search_unaccent.sql (without its transaction statements); this file ends with ROLLBACK.
-- All rows are fictional and created here; no existing row is read or modified.
-- Negative control: run this file once WITHOUT the migration body. It must fail at CHECK 1 with
-- `function public.search_fold(text) does not exist`. CHECKs 3–9 contain inline
-- expected-empty assertions that would fail if scope or access gating were widened.
-- Mutation 4: contract branch with `c.building_id = any(p_building_ids)` replaced by `true` must fail at CHECK 8.
-- Mutation 5: invoice branch with the building filter replaced by `true` must fail at CHECK 9.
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
  bp uuid := gen_random_uuid();
  bp2 uuid := gen_random_uuid();
  inv uuid := gen_random_uuid();
  inv2 uuid := gen_random_uuid();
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
  insert into public.rooms(id, building_id, room_number, code, slug) values (r2, b2, 'P083-102', 'p083-' || r2::text, 'p083-' || r2::text);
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

  -- CHECK 7: rooms are found only inside the passed building ids, in both directions.
  j := public.search_core_entities('p083-10', all_types, array[b], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'room') <> 1 or j->'room'->0->>'id' <> r::text then raise exception 'CHECK 7 FAILED: in-scope room: %', j->'room'; end if;
  j := public.search_core_entities('p083-10', all_types, array[b2], array[]::uuid[], array[]::uuid[], 6);
  if jsonb_array_length(j->'room') <> 1 or j->'room'->0->>'id' <> r2::text then raise exception 'CHECK 7 FAILED: foreign room returned: %', j->'room'; end if;
  raise notice 'CHECK 7 ok';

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
end $$;
rollback;
