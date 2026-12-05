-- P03-4 fixture (D-11): bulk deposit reconciliation and deposit received at contract create.
-- Run in ONE transaction after the migration body 20261210110000_deposit_reconcile_and_create_receipt.sql
-- (without its begin/commit); this file ends with ROLLBACK, so nothing persists.
-- All rows are fictional and created inside the transaction (building, rooms, tenants,
-- contracts); no existing row is read for templates or modified. Only auth.users is read
-- to pick an actor.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  r3 uuid := gen_random_uuid();
  r4 uuid := gen_random_uuid();
  r5 uuid := gen_random_uuid();
  r6 uuid := gen_random_uuid();
  r7 uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid();
  t2 uuid := gen_random_uuid();
  t3 uuid := gen_random_uuid();
  t4 uuid := gen_random_uuid();
  t5 uuid := gen_random_uuid();
  t6 uuid := gen_random_uuid();
  t7 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  c3 uuid := gen_random_uuid();
  new_contract uuid;
  checkout uuid := gen_random_uuid();
  statement uuid := gen_random_uuid();
  actor uuid;
  src uuid;
  op1 uuid := gen_random_uuid();
  op2 uuid := gen_random_uuid();
  op3 uuid := gen_random_uuid();
  req uuid := gen_random_uuid();
  res jsonb;
  res2 jsonb;
  v numeric;
  n bigint;
  failed boolean;
  msg text;
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  insert into public.buildings(id, name, address, code, slug)
    values (b, 'P03-4 fixture', 'Fixture', 'p034-' || b::text, 'p034-' || b::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r1, b, '101', 'p034-' || r1::text, 'p034-' || r1::text),
    (r2, b, '102', 'p034-' || r2::text, 'p034-' || r2::text),
    (r3, b, '103', 'p034-' || r3::text, 'p034-' || r3::text),
    (r4, b, '104', 'p034-' || r4::text, 'p034-' || r4::text),
    (r5, b, '105', 'p034-' || r5::text, 'p034-' || r5::text),
    (r6, b, '106', 'p034-' || r6::text, 'p034-' || r6::text),
    (r7, b, '107', 'p034-' || r7::text, 'p034-' || r7::text);
  insert into public.tenants(id, full_name, phone, code) values
    (t1, 'P03-4 tenant 1', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t1::text),
    (t2, 'P03-4 tenant 2', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t2::text),
    (t3, 'P03-4 tenant 3', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t3::text),
    (t4, 'P03-4 tenant 4', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t4::text),
    (t5, 'P03-4 tenant 5', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t5::text),
    (t6, 'P03-4 tenant 6', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t6::text),
    (t7, 'P03-4 tenant 7', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p034-' || t7::text);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    (c1, 'p034-' || c1::text, b, r1, t1, '2026-01-01', '2026-12-31', 3000000, 5000000, 5, 1),
    (c2, 'p034-' || c2::text, b, r2, t2, '2026-01-01', '2026-12-31', 3000000, 3000000, 5, 1),
    (c3, 'p034-' || c3::text, b, r3, t3, '2026-01-01', '2026-12-31', 3000000, 2000000, 5, 1);

  if (select count(*) from public.contract_checkout_sources
       where contract_id in (c1, c2, c3) and source_type = 'deposit' and payment_id is null) <> 3 then
    raise exception 'CHECK 0 FAILED: deposit sources were not created';
  end if;

  -- 1. Reconcile two contracts for their full agreed deposits.
  res := public.contract_deposit_reconcile(actor, op1, jsonb_build_array(
    jsonb_build_object('contract_id', c1, 'amount', 5000000, 'paid_at', '2026-01-02'),
    jsonb_build_object('contract_id', c2, 'amount', 3000000, 'paid_at', '2026-01-03')
  ), null);
  if (res->>'replayed')::boolean or jsonb_array_length(res->'created') <> 2 then
    raise exception 'CHECK 1 FAILED: unexpected result %', res;
  end if;
  select count(*) into n from public.contract_payments
   where contract_id in (c1, c2) and payment_type = 'deposit';
  if n <> 2 then raise exception 'CHECK 1 FAILED: expected 2 receipts got %', n; end if;
  select id into src from public.contract_checkout_sources
   where contract_id = c1 and source_type = 'deposit' and payment_id is null;
  if public.contract_deposit_received(c1) <> 5000000 or public.contract_checkout_source_balance(src) <> 5000000 then
    raise exception 'CHECK 1 FAILED: c1 received/held mismatch';
  end if;
  if public.contract_deposit_received(c2) <> 3000000 then
    raise exception 'CHECK 1 FAILED: c2 received mismatch';
  end if;
  raise notice 'CHECK 1 ok';

  -- 2. One audit row per contract.
  select count(*) into n from public.audit_events
   where correlation_id = op1 and action = 'contract.deposit_receipt.reconciled'
     and entity_type = 'contract' and entity_id in (c1, c2);
  if n <> 2 then raise exception 'CHECK 2 FAILED: expected 2 audit rows got %', n; end if;
  raise notice 'CHECK 2 ok';

  -- 3. Replay with the same operation id and payload creates nothing.
  res2 := public.contract_deposit_reconcile(actor, op1, jsonb_build_array(
    jsonb_build_object('contract_id', c1, 'amount', 5000000, 'paid_at', '2026-01-02'),
    jsonb_build_object('contract_id', c2, 'amount', 3000000, 'paid_at', '2026-01-03')
  ), null);
  select count(*) into n from public.contract_payments
   where contract_id in (c1, c2) and payment_type = 'deposit';
  if not (res2->>'replayed')::boolean or n <> 2 or res2->'created' <> res->'created' then
    raise exception 'CHECK 3 FAILED: replay result % receipts %', res2, n;
  end if;
  raise notice 'CHECK 3 ok';

  -- 4. Same operation id with a different amount is a conflict.
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, op1, jsonb_build_array(
      jsonb_build_object('contract_id', c1, 'amount', 4000000, 'paid_at', '2026-01-02'),
      jsonb_build_object('contract_id', c2, 'amount', 3000000, 'paid_at', '2026-01-03')
    ), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_CONFLICT' then
    raise exception 'CHECK 4 FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 4 ok';

  -- 5. Above the remaining shortfall (now 0) is rejected; a mixed batch writes nothing.
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, op2, jsonb_build_array(
      jsonb_build_object('contract_id', c1, 'amount', 1, 'paid_at', '2026-01-04')
    ), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL' then
    raise exception 'CHECK 5a FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, op3, jsonb_build_array(
      jsonb_build_object('contract_id', c3, 'amount', 2000000, 'paid_at', '2026-01-04'),
      jsonb_build_object('contract_id', c1, 'amount', 1, 'paid_at', '2026-01-04')
    ), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL' then
    raise exception 'CHECK 5b FAILED: failed=% message=%', failed, msg;
  end if;
  -- The failing call above ran inside this block's sub-transaction, so its writes were rolled back.
  select count(*) into n from public.contract_payments where contract_id = c3;
  if n <> 0 or exists (select 1 from public.audit_operations where idempotency_key = 'contracts.deposit_reconcile:' || op3::text) then
    raise exception 'CHECK 5 FAILED: mixed batch wrote data';
  end if;
  raise notice 'CHECK 5 ok';

  -- 6. Invalid item lists.
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('contract_id', c3, 'amount', 1000000, 'paid_at', '2026-01-04'),
      jsonb_build_object('contract_id', c3, 'amount', 1000000, 'paid_at', '2026-01-04')
    ), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6a FAILED: duplicate failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), '[]'::jsonb, null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6b FAILED: empty failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('contract_id', c3, 'amount', 0, 'paid_at', '2026-01-04')
    ), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6c FAILED: amount failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('contract_id', c3, 'amount', 1000000)), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6d FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('contract_id', c3, 'paid_at', '2026-01-04')), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6e FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('amount', 1000000, 'paid_at', '2026-01-04')), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_ITEMS_INVALID' then
    raise exception 'CHECK 6f FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('contract_id', gen_random_uuid(), 'amount', 1000000, 'paid_at', '2026-01-04')), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND' then
    raise exception 'CHECK 6g FAILED: failed=% message=%', failed, msg;
  end if;
  update public.contracts set status = 'renewed' where id = c3;
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('contract_id', c3, 'amount', 1000000, 'paid_at', '2026-01-04')), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_CONTRACT_LOCKED' then
    raise exception 'CHECK 6h FAILED: failed=% message=%', failed, msg;
  end if;
  -- A settlement statement locks the contract even when it is not renewed.
  update public.contracts set status = 'active' where id = c3;
  insert into public.contract_checkouts(id, contract_id, building_id, actual_return_date, reason, status, financial_mode)
    values (checkout, c3, b, '2026-06-30', 'P03-4 fixture', 'returned', 'settlement');
  insert into public.contract_checkout_statements(id, checkout_id, operation_id, snapshot_hash, preview, code, confirmed_by)
    values (statement, checkout, gen_random_uuid(), 'p034', '{}'::jsonb, 'P034-' || upper(substr(replace(checkout::text, '-', ''), 1, 16)), actor);
  failed := false;
  begin
    perform public.contract_deposit_reconcile(actor, gen_random_uuid(), jsonb_build_array(jsonb_build_object('contract_id', c3, 'amount', 1000000, 'paid_at', '2026-01-04')), null);
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'DEPOSIT_RECONCILE_CONTRACT_LOCKED' then
    raise exception 'CHECK 6i FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 6 ok';

  -- 7. create_contract_full with deposit received equal to the deposit.
  res := public.create_contract_full(
    jsonb_build_object(
      'room_id', r4, 'tenant_id', t4, 'building_id', b,
      'start_date', '2026-03-01', 'end_date', '2027-02-28',
      'monthly_rent', 3000000, 'deposit', 4000000, 'deposit_received', 4000000,
      'payment_due_day', 5, 'occupant_count', 1,
      'discount_amount', 0, 'surcharge_amount', 0, 'status', 'active', 'notes', null,
      'handover_electricity_reading', 0, 'handover_water_reading', 0,
      'handover_reading_date', '2026-03-01', 'recorded_by', actor
    ),
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, actor, req);
  new_contract := (res->>'contract_id')::uuid;
  select count(*), coalesce(sum(amount), 0) into n, v from public.contract_payments
   where contract_id = new_contract and payment_type = 'deposit'
     and paid_at = '2026-03-01' and note = 'Thu cọc khi ký hợp đồng';
  if n <> 1 or v <> 4000000 then raise exception 'CHECK 7 FAILED: receipts % amount %', n, v; end if;
  select id into src from public.contract_checkout_sources
   where contract_id = new_contract and source_type = 'deposit' and payment_id is null;
  if public.contract_checkout_source_balance(src) <> 4000000 then
    raise exception 'CHECK 7 FAILED: held is not the agreed deposit';
  end if;
  raise notice 'CHECK 7 ok';

  -- 9. Replay with the same request id adds no second receipt.
  res2 := public.create_contract_full(
    jsonb_build_object(
      'room_id', r4, 'tenant_id', t4, 'building_id', b,
      'start_date', '2026-03-01', 'end_date', '2027-02-28',
      'monthly_rent', 3000000, 'deposit', 4000000, 'deposit_received', 4000000,
      'payment_due_day', 5, 'occupant_count', 1,
      'discount_amount', 0, 'surcharge_amount', 0, 'status', 'active', 'notes', null,
      'handover_electricity_reading', 0, 'handover_water_reading', 0,
      'handover_reading_date', '2026-03-01', 'recorded_by', actor
    ),
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, actor, req);
  select count(*) into n from public.contract_payments where contract_id = new_contract and payment_type = 'deposit';
  if not (res2->>'replayed')::boolean or n <> 1 then
    raise exception 'CHECK 9 FAILED: replayed % receipts %', res2, n;
  end if;
  raise notice 'CHECK 9 ok';

  -- 8. deposit_received 0 or absent creates no receipt; 10. above the deposit is rejected.
  res := public.create_contract_full(
    jsonb_build_object(
      'room_id', r5, 'tenant_id', t5, 'building_id', b,
      'start_date', '2026-03-01', 'end_date', '2027-02-28',
      'monthly_rent', 3000000, 'deposit', 4000000, 'deposit_received', 0,
      'payment_due_day', 5, 'occupant_count', 1,
      'discount_amount', 0, 'surcharge_amount', 0, 'status', 'active', 'notes', null,
      'handover_electricity_reading', 0, 'handover_water_reading', 0,
      'handover_reading_date', '2026-03-01', 'recorded_by', actor
    ),
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, actor, gen_random_uuid());
  select count(*) into n from public.contract_payments where contract_id = (res->>'contract_id')::uuid;
  if n <> 0 then raise exception 'CHECK 8 FAILED: deposit_received 0 created % receipts', n; end if;
  res := public.create_contract_full(
    jsonb_build_object(
      'room_id', r6, 'tenant_id', t6, 'building_id', b,
      'start_date', '2026-03-01', 'end_date', '2027-02-28',
      'monthly_rent', 3000000, 'deposit', 4000000,
      'payment_due_day', 5, 'occupant_count', 1,
      'discount_amount', 0, 'surcharge_amount', 0, 'status', 'active', 'notes', null,
      'handover_electricity_reading', 0, 'handover_water_reading', 0,
      'handover_reading_date', '2026-03-01', 'recorded_by', actor
    ),
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, actor, gen_random_uuid());
  select count(*) into n from public.contract_payments where contract_id = (res->>'contract_id')::uuid;
  if n <> 0 then raise exception 'CHECK 8 FAILED: absent deposit_received created % receipts', n; end if;
  raise notice 'CHECK 8 ok';

  failed := false;
  begin
    perform public.create_contract_full(
      jsonb_build_object(
        'room_id', r7, 'tenant_id', t7, 'building_id', b,
        'start_date', '2026-03-01', 'end_date', '2027-02-28',
        'monthly_rent', 3000000, 'deposit', 4000000, 'deposit_received', 4000001,
        'payment_due_day', 5, 'occupant_count', 1,
        'discount_amount', 0, 'surcharge_amount', 0, 'status', 'active', 'notes', null,
        'handover_electricity_reading', 0, 'handover_water_reading', 0,
        'handover_reading_date', '2026-03-01', 'recorded_by', actor
      ),
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, actor, gen_random_uuid());
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CONTRACT_DEPOSIT_RECEIVED_INVALID' then
    raise exception 'CHECK 10 FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 10 ok';
end $$;

rollback;
