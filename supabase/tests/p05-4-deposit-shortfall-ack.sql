-- P05-4 fixture (D-11): deposit shortfall acknowledgement and preview reconciliation blocker.
-- Run in ONE transaction after the Task 2 migration body (20261210090000_deposit_held_received_funds.sql)
-- and the Task 3 migration body (20261210100000_deposit_shortfall_ack.sql), both without their
-- begin/commit; this file ends with ROLLBACK, so nothing persists.
-- All rows are fictional and created inside the transaction. Only auth.users is read to pick an actor.
--
-- Draft path: the checkout draft is created through the live contract_checkout_save RPC (a draft
-- needs only a return date and reason). Preview is always called via contract_checkout_preview.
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
  r3 uuid := gen_random_uuid();
  t3 uuid := gen_random_uuid();
  c3 uuid := gen_random_uuid();
  actor uuid;
  op1 uuid := gen_random_uuid();
  p jsonb;
  bundle jsonb;
  failed boolean;
  msg text;
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  insert into public.buildings(id, name, address, code, slug)
    values (b, 'P05-4 ack fixture', 'Fixture', 'p054a-' || b::text, 'p054a-' || b::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r1, b, '101', 'p054a-' || r1::text, 'p054a-' || r1::text),
    (r2, b, '102', 'p054a-' || r2::text, 'p054a-' || r2::text),
    (r3, b, '103', 'p054a-' || r3::text, 'p054a-' || r3::text);
  insert into public.tenants(id, full_name, phone, code) values
    (t1, 'P05-4 ack tenant 1', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p054a-' || t1::text),
    (t2, 'P05-4 ack tenant 2', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p054a-' || t2::text),
    (t3, 'P05-4 ack tenant 3', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p054a-' || t3::text);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (c1, 'p054a-' || c1::text, b, r1, t1, '2026-01-01', '2026-12-31', 3000000, 5000000, 5, 1);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (c2, 'p054a-' || c2::text, b, r2, t2, '2026-01-01', '2026-12-31', 3000000, 3000000, 5, 1);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (c3, 'p054a-' || c3::text, b, r3, t3, '2026-01-01', '2026-12-31', 3000000, 1000000, 5, 1);

  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c1, 'deposit', 2000000, '2026-01-01');
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c2, 'deposit', 3000000, '2026-01-01');

  perform public.contract_checkout_save(c1, actor,
    jsonb_build_object('actual_return_date', '2026-06-30', 'reason', 'P05-4 ack fixture'));
  perform public.contract_checkout_save(c2, actor,
    jsonb_build_object('actual_return_date', '2026-06-30', 'reason', 'P05-4 ack fixture'));
  perform public.contract_checkout_save(c3, actor,
    jsonb_build_object('actual_return_date', '2026-06-30', 'reason', 'P05-4 ack fixture'));
  -- The reconciliation blocker applies to settlement mode only: c1/c2 settlement, c3 standard.
  update public.contract_checkouts set financial_mode = 'settlement' where contract_id in (c1, c2);
  update public.contract_checkouts set financial_mode = 'standard' where contract_id = c3;

  -- 1. Shortfall is reported and blocks the preview.
  p := public.contract_checkout_preview(c1);
  if (p->>'depositAgreed')::numeric <> 5000000 or (p->>'depositReceived')::numeric <> 2000000
     or (p->>'depositShortfall')::numeric <> 3000000
     or not (p->'blockers' ? 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED')
     or p->'depositShortfallAck' <> 'null'::jsonb then
    raise exception 'CHECK 1 FAILED: %', p;
  end if;
  raise notice 'CHECK 1 ok';

  -- 2. Wrong amount and blank reason are rejected.
  failed := false;
  begin
    perform public.contract_checkout_ack_deposit_shortfall(c1, actor, gen_random_uuid(), 2999999, 'Tenant will pay later');
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_SHORTFALL_CHANGED' then
    raise exception 'CHECK 2a FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    perform public.contract_checkout_ack_deposit_shortfall(c1, actor, gen_random_uuid(), 3000000, '   ');
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED' then
    raise exception 'CHECK 2b FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 2 ok';

  -- 3. A correct acknowledgement clears the blocker.
  bundle := public.contract_checkout_ack_deposit_shortfall(c1, actor, op1, 3000000, 'Tenant will pay later');
  if (bundle->>'depositShortfall')::numeric <> 3000000 or (bundle->'depositShortfallAck'->>'amount')::numeric <> 3000000 then
    raise exception 'CHECK 3 FAILED: get did not report the ack: %', bundle;
  end if;
  p := public.contract_checkout_preview(c1);
  if p->'blockers' ? 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED'
     or (p->'depositShortfallAck'->>'amount')::numeric <> 3000000
     or p->'depositShortfallAck'->>'reason' <> 'Tenant will pay later'
     or p->'depositShortfallAck'->>'acknowledgedBy' <> actor::text then
    raise exception 'CHECK 3 FAILED: %', p;
  end if;
  raise notice 'CHECK 3 ok';

  -- 4. Replay is idempotent; a changed payload with the same operation id conflicts.
  perform public.contract_checkout_ack_deposit_shortfall(c1, actor, op1, 3000000, 'Tenant will pay later');
  if (select count(*) from public.contract_deposit_shortfall_acks where contract_id = c1) <> 1 then
    raise exception 'CHECK 4 FAILED: replay created another row';
  end if;
  failed := false;
  begin
    perform public.contract_checkout_ack_deposit_shortfall(c1, actor, op1, 3000000, 'A different reason');
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_ACK_CONFLICT' then
    raise exception 'CHECK 4 FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 4 ok';

  -- 5. A top-up receipt makes the acknowledgement stale.
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at)
    values (c1, 'deposit', 1000000, '2026-01-02');
  p := public.contract_checkout_preview(c1);
  if (p->>'depositShortfall')::numeric <> 2000000
     or not (p->'blockers' ? 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED') then
    raise exception 'CHECK 5 FAILED: %', p;
  end if;
  raise notice 'CHECK 5 ok';

  -- 6. Acknowledgements are append-only.
  failed := false;
  begin
    update public.contract_deposit_shortfall_acks set reason = 'edited' where contract_id = c1;
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_ACK_IMMUTABLE' then
    raise exception 'CHECK 6a FAILED: failed=% message=%', failed, msg;
  end if;
  failed := false;
  begin
    delete from public.contract_deposit_shortfall_acks where contract_id = c1;
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_ACK_IMMUTABLE' then
    raise exception 'CHECK 6b FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 6 ok';

  -- 7. Fully received deposit: no shortfall, no blocker, nothing to acknowledge.
  p := public.contract_checkout_preview(c2);
  if (p->>'depositShortfall')::numeric <> 0
     or p->'blockers' ? 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED' then
    raise exception 'CHECK 7 FAILED: %', p;
  end if;
  failed := false;
  begin
    perform public.contract_checkout_ack_deposit_shortfall(c2, actor, gen_random_uuid(), 1, 'Nothing owed');
  exception when others then msg := sqlerrm; failed := true; end;
  if not failed or msg is distinct from 'CHECKOUT_DEPOSIT_SHORTFALL_NONE' then
    raise exception 'CHECK 7 FAILED: failed=% message=%', failed, msg;
  end if;
  raise notice 'CHECK 7 ok';

  -- 8. Standard mode with a shortfall reports it but adds no reconciliation blocker.
  p := public.contract_checkout_preview(c3);
  if (p->>'depositShortfall')::numeric <> 1000000
     or p->'blockers' ? 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED' then
    raise exception 'CHECK 8 FAILED: %', p;
  end if;
  raise notice 'CHECK 8 ok';
end $$;

rollback;
