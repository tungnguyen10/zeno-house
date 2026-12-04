-- P05-4 fixture (D-11): held deposit follows received deposit funds.
-- Run in ONE transaction after the migration body 20261210090000_deposit_held_received_funds.sql
-- (without its begin/commit); this file ends with ROLLBACK, so nothing persists.
-- All rows are fictional and created inside the transaction (building, rooms, tenants,
-- contracts); no existing row is read for templates or modified. Only auth.users is read
-- to pick an actor for renewal.
--
-- Check 6 path: the deferred ledger guard (contract_checkout_ledger_guard) is triggered by
-- inserting a contract_checkout_refunds row directly, backed by the minimum checkout +
-- statement rows built in this fixture (not the return -> confirm flow), then
-- `set constraints all immediate` inside a sub-transaction block.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid();
  t2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  succ uuid;
  actor uuid;
  src uuid;
  src2 uuid;
  checkout uuid := gen_random_uuid();
  statement uuid := gen_random_uuid();
  pay_2m uuid;
  pay_3m uuid;
  pay_1m uuid;
  v numeric;
  failed boolean;
  msg text;
  start_payments bigint;
  start_sources bigint;
  start_refunds bigint;
  fixture_contracts uuid[];
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  select count(*) into start_payments from public.contract_payments;
  select count(*) into start_sources from public.contract_checkout_sources;
  select count(*) into start_refunds from public.contract_checkout_refunds;

  insert into public.buildings(id, name, address, code, slug)
    values (b, 'P05-4 fixture', 'Fixture', 'p054-' || b::text, 'p054-' || b::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r1, b, '101', 'p054-' || r1::text, 'p054-' || r1::text),
    (r2, b, '102', 'p054-' || r2::text, 'p054-' || r2::text);
  insert into public.tenants(id, full_name, phone, code) values
    (t1, 'P05-4 tenant 1', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p054-' || t1::text),
    (t2, 'P05-4 tenant 2', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p054-' || t2::text);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (c1, 'p054-' || c1::text, b, r1, t1, '2026-01-01', '2026-12-31', 3000000, 5000000, 5, 1);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (c2, 'p054-' || c2::text, b, r2, t2, '2026-01-01', '2026-12-31', 3000000, 3000000, 5, 1);
  insert into public.contract_occupants(contract_id, tenant_id, role, billing_counted, move_in_date)
    values (c2, t2, 'primary', true, '2026-01-01');

  select id into src from public.contract_checkout_sources
   where contract_id = c1 and source_type = 'deposit' and payment_id is null;
  select id into src2 from public.contract_checkout_sources
   where contract_id = c2 and source_type = 'deposit' and payment_id is null;
  if src is null or src2 is null then raise exception 'CHECK 0 FAILED: deposit sources were not created'; end if;

  -- 1. No receipt: nothing held.
  v := public.contract_checkout_source_balance(src);
  if v <> 0 then raise exception 'CHECK 1 FAILED: expected 0 got %', v; end if;
  raise notice 'CHECK 1 ok';

  -- 2. First receipt.
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c1, 'deposit', 2000000, '2026-01-01') returning id into pay_2m;
  v := public.contract_checkout_source_balance(src);
  if v <> 2000000 then raise exception 'CHECK 2 FAILED: expected 2000000 got %', v; end if;
  raise notice 'CHECK 2 ok';

  -- 3. Top-up reaches the agreed deposit.
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c1, 'deposit', 3000000, '2026-01-02') returning id into pay_3m;
  v := public.contract_checkout_source_balance(src);
  if v <> 5000000 then raise exception 'CHECK 3 FAILED: expected 5000000 got %', v; end if;
  raise notice 'CHECK 3 ok';

  -- 4. Extra receipt above the agreed deposit is capped.
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c1, 'deposit', 1000000, '2026-01-03') returning id into pay_1m;
  v := public.contract_checkout_source_balance(src);
  if v <> 5000000 then raise exception 'CHECK 4 FAILED: expected 5000000 got %', v; end if;
  raise notice 'CHECK 4 ok';

  -- 5. Received funds are uncapped.
  v := public.contract_deposit_received(c1);
  if v <> 6000000 then raise exception 'CHECK 5 FAILED: expected 6000000 got %', v; end if;
  raise notice 'CHECK 5 ok';

  -- Minimal checkout + statement so refunds are in scope of the ledger guard.
  insert into public.contract_checkouts(id, contract_id, building_id, actual_return_date, reason, status, financial_mode)
    values (checkout, c1, b, '2026-06-30', 'P05-4 fixture', 'returned', 'settlement');
  insert into public.contract_checkout_statements(id, checkout_id, operation_id, snapshot_hash, preview, code, confirmed_by)
    values (statement, checkout, gen_random_uuid(), 'p054', '{}'::jsonb, 'P054-' || upper(substr(replace(checkout::text, '-', ''), 1, 16)), actor);

  -- 6. A refund larger than the held balance is rejected by the deferred ledger guard.
  failed := false;
  begin
    insert into public.contract_checkout_refunds(statement_id, source_id, operation_id, amount, paid_at, payment_method, recorded_by)
      values (statement, src, gen_random_uuid(), 5000001, '2026-06-30', 'cash', actor);
    set constraints all immediate;
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CHECKOUT_SOURCE_BALANCE_INVALID' then
    raise exception 'CHECK 6 FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 6 ok';

  -- 7. After a valid refund, receipt edits cannot undercut the amount already used.
  insert into public.contract_checkout_refunds(statement_id, source_id, operation_id, amount, paid_at, payment_method, recorded_by)
    values (statement, src, gen_random_uuid(), 4500000, '2026-06-30', 'cash', actor);
  set constraints all immediate;
  failed := false;
  begin
    delete from public.contract_payments where id = pay_3m;
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED' then
    raise exception 'CHECK 7a FAILED: failed=% message=%', failed, msg;
  end if;
  -- 7b. Once a statement exists, any deposit receipt delete, update or insert is rejected.
  failed := false;
  begin
    delete from public.contract_payments where id = pay_1m;
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED' then
    raise exception 'CHECK 7b FAILED: delete failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    update public.contract_payments set amount = amount + 1 where id = pay_1m;
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED' then
    raise exception 'CHECK 7c FAILED: update failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
      values (c1, 'deposit', 1000, '2026-07-01');
  exception when others then
    msg := sqlerrm;
    failed := true;
  end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED' then
    raise exception 'CHECK 7d FAILED: insert failed=% message=%', failed, msg;
  end if;
  if not exists (select 1 from public.contract_payments where id = pay_3m)
     or not exists (select 1 from public.contract_payments where id = pay_1m) then
    raise exception 'CHECK 7e FAILED: receipts changed';
  end if;
  raise notice 'CHECK 7 ok';

  -- 8. Renewal moves the deposit source; held = least(agreed, predecessor + successor receipts).
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c2, 'deposit', 1000000, '2026-01-02');
  perform public.renew_contract_atomic(c2, 'new_contract', '2027-12-31', 3500000,
    'P05-4 fixture', actor, gen_random_uuid(), gen_random_uuid());
  select id into succ from public.contracts where previous_contract_id = c2;
  if succ is null then raise exception 'CHECK 8 FAILED: no successor contract'; end if;
  if not exists (select 1 from public.contract_checkout_sources where id = src2 and contract_id = succ) then
    raise exception 'CHECK 8 FAILED: deposit source did not move to successor';
  end if;
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (succ, 'deposit', 1500000, '2027-01-01');
  v := public.contract_checkout_source_balance(src2);
  if v <> least(3000000, 1000000 + 1500000) then raise exception 'CHECK 8 FAILED: expected 2500000 got %', v; end if;
  raise notice 'CHECK 8 ok';

  -- 9. Nothing outside the fixture contracts changed.
  fixture_contracts := array[c1, c2, succ];
  if (select count(*) from public.contract_payments) - (select count(*) from public.contract_payments where contract_id = any(fixture_contracts)) <> start_payments
     or (select count(*) from public.contract_checkout_sources) - (select count(*) from public.contract_checkout_sources where contract_id = any(fixture_contracts)) <> start_sources
     or (select count(*) from public.contract_checkout_refunds) - (select count(*) from public.contract_checkout_refunds where source_id in (select id from public.contract_checkout_sources where contract_id = any(fixture_contracts))) <> start_refunds then
    raise exception 'CHECK 9 FAILED: rows outside the fixture changed';
  end if;
  raise notice 'CHECK 9 ok';
end $$;

rollback;
