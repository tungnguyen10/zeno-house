-- P05-3 fixture: same-month turnover settlement (verification only, no migration).
-- Run in ONE transaction on production; this file ends with ROLLBACK, so nothing persists.
-- All rows are fictional and created inside the transaction (building, room, tenants,
-- contracts, readings, billing period, invoice); no existing row is read for templates or
-- modified. Only auth.users is read to pick an actor for the checkout draft.
--
-- Scenario: room electricity baseline 1200 (contract A handover_in). A moves out on day 15
-- with a final reading of 1280; B moves into the same room the same day with handover_in 1280.
-- The preview charges A only the 80 kWh departing segment and keeps A's unpaid invoice.
--
-- B's draft usage of 120 (month-end reading 1400 - baseline 1280) is produced by the
-- TypeScript billing draft engine (server/services/billing/drafts.ts), which is not reachable
-- from SQL. It is pinned by tests/server/billing/draft-service.test.ts (Wave 1 Task 6); this
-- fixture asserts the SQL side of that hand-off: B's baseline row is exactly 1280.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

do $$
declare
  b uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  ta uuid := gen_random_uuid();
  tb uuid := gen_random_uuid();
  ca uuid := gen_random_uuid();
  cb uuid := gen_random_uuid();
  bp uuid := gen_random_uuid();
  inv uuid := gen_random_uuid();
  actor uuid;
  preview jsonb;
  bundle jsonb;
  hash_before text;
  charge jsonb;
  base_b numeric;
  start_invoices bigint;
  start_readings bigint;
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  select count(*) into start_invoices from public.invoices;
  select count(*) into start_readings from public.meter_readings;

  insert into public.buildings(id, name, address, code, slug, electricity_pricing_type, water_pricing_type,
    default_electricity_rate, default_water_rate)
    values (b, 'P05-3 fixture', 'Fixture', 'p053-' || b::text, 'p053-' || b::text, 'per_kwh', 'per_m3', 3000, 3000);
  insert into public.rooms(id, building_id, room_number, code, slug)
    values (r, b, '101', 'p053-' || r::text, 'p053-' || r::text);
  insert into public.tenants(id, full_name, phone, code) values
    (ta, 'P05-3 tenant A', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p053-' || ta::text),
    (tb, 'P05-3 tenant B', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p053-' || tb::text);

  -- Contract A: monthly electricity baseline 1200, water baseline 0.
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count, status)
    values (ca, 'p053-' || ca::text, b, r, ta, '2026-04-01', '2026-12-31', 3000000, 0, 5, 1, 'expired');
  insert into public.meter_readings(contract_id, room_id, building_id, meter_type, reading_type,
    period_year, period_month, reading_date, reading_value) values
    (ca, r, b, 'electricity', 'handover_in', 2026, 4, '2026-04-01', 1200),
    (ca, r, b, 'water', 'handover_in', 2026, 4, '2026-04-01', 0);

  -- Existing unpaid invoice for A (April).
  insert into public.billing_periods(id, building_id, period_year, period_month, status)
    values (bp, b, 2026, 4, 'issued');
  insert into public.invoices(id, invoice_code, billing_period_id, contract_id, room_id, tenant_id, status,
    due_date, subtotal_amount, total_amount, balance_amount)
    values (inv, 'p053-' || inv::text, bp, ca, r, ta, 'issued', '2026-04-05', 200000, 200000, 200000);
  insert into public.invoice_charges(invoice_id, charge_type, label, unit_price, amount)
    values (inv, 'adjustment', 'Prior balance', 200000, 200000);

  -- 1. A leaves on day 15 with final reading 1280: only the 80 kWh segment is charged.
  -- The pricing snapshot and final charges exist only after the return step, so drive it
  -- like supabase/tests/contract-checkout-settlement.sql. Rent is waived to isolate utilities.
  bundle := public.contract_checkout_save(ca, actor, jsonb_build_object(
    'actual_return_date', '2026-05-15', 'reason', 'P05-3 fixture',
    'electricity', jsonb_build_object('reading', 1280),
    'water', jsonb_build_object('reading', 0)));
  bundle := public.contract_checkout_return(ca, actor, gen_random_uuid(),
    (bundle->'checkout'->>'updatedAt')::timestamptz, 'standard');
  bundle := public.contract_checkout_save_charge_modes(ca, actor,
    (bundle->'checkout'->>'updatedAt')::timestamptz,
    jsonb_build_object('rent', jsonb_build_object('mode', 'waived', 'reason', 'P05-3 fixture')));
  preview := public.contract_checkout_preview(ca);
  if jsonb_array_length(preview->'blockers') <> 0 then
    raise exception 'CHECK 1 FAILED: unexpected blockers %', preview->'blockers';
  end if;
  select q into charge from jsonb_array_elements(preview->'charges') q where q->>'key' = 'electricity';
  if charge is null
     or (charge->>'quantity')::numeric <> 80
     or (charge->>'amount')::numeric <> 240000
     or (charge->'metadata'->>'previous_reading_value')::numeric <> 1200
     or (charge->'metadata'->>'current_reading_value')::numeric <> 1280 then
    raise exception 'CHECK 1 FAILED: electricity segment %', charge;
  end if;
  if (preview->>'finalChargesTotal')::numeric <> 240000 then
    raise exception 'CHECK 1 FAILED: final charges total %', preview->>'finalChargesTotal';
  end if;
  hash_before := preview->>'snapshotHash';
  raise notice 'CHECK 1 ok';

  -- 2. A's unpaid invoice stays on A and is counted as existing debt.
  if (preview->>'existingDebt')::numeric <> 200000
     or jsonb_array_length(preview->'invoices') <> 1
     or (preview->'invoices'->0->>'id')::uuid <> inv
     or (preview->>'totalDue')::numeric <> 440000 then
    raise exception 'CHECK 2 FAILED: debt not preserved %', preview;
  end if;
  if not exists (select 1 from public.invoices
                  where id = inv and contract_id = ca and status = 'issued' and balance_amount = 200000) then
    raise exception 'CHECK 2 FAILED: invoice changed';
  end if;
  raise notice 'CHECK 2 ok';

  -- 3. B moves in on day 15 with baseline 1280 (A's final reading); B's 120 usage at 1400
  -- is pinned by tests/server/billing/draft-service.test.ts.
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count)
    values (cb, 'p053-' || cb::text, b, r, tb, '2026-05-15', '2026-12-31', 3000000, 0, 5, 1);
  insert into public.meter_readings(contract_id, room_id, building_id, meter_type, reading_type,
    period_year, period_month, reading_date, reading_value)
    values (cb, r, b, 'electricity', 'handover_in', 2026, 5, '2026-05-15', 1280);
  select reading_value into base_b from public.meter_readings
   where contract_id = cb and meter_type = 'electricity' and reading_type = 'handover_in';
  if base_b is distinct from 1280
     or base_b <> (select (electricity->>'reading')::numeric from public.contract_checkouts where contract_id = ca) then
    raise exception 'CHECK 3 FAILED: B baseline % does not start at A final reading', base_b;
  end if;
  if (select reading_value from public.meter_readings
       where contract_id = ca and meter_type = 'electricity' and reading_type = 'handover_in') <> 1200 then
    raise exception 'CHECK 3 FAILED: A baseline was overwritten';
  end if;
  raise notice 'CHECK 3 ok';

  -- 4. A's returned preview is unaffected by B's baseline row (B reads belong to cb only).
  preview := public.contract_checkout_preview(ca);
  if preview->>'finalChargesTotal' <> '240000' or preview->>'snapshotHash' is distinct from hash_before then
    raise exception 'CHECK 4 FAILED: preview changed after B move-in';
  end if;
  raise notice 'CHECK 4 ok';

  -- 5. Nothing outside the fixture changed.
  if (select count(*) from public.invoices) - 1 <> start_invoices
     or (select count(*) from public.meter_readings) - 5 <> start_readings then
    raise exception 'CHECK 5 FAILED: rows outside the fixture changed';
  end if;
  raise notice 'CHECK 5 ok';
end $$;

rollback;
