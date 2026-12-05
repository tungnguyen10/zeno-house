-- P06-2 fixture (D-07): operations_report_finance_snapshot sums.
-- Run in ONE transaction after the migration body 20261211090000_operations_report_finance_snapshot.sql
-- (without its begin/commit); this file ends with ROLLBACK, so nothing persists.
-- All rows are fictional and created inside the transaction; no existing row is modified.
-- Only auth.users is read to pick an actor.
-- Negative control: run this file once WITHOUT the migration body. It must fail with
-- `function public.operations_report_finance_snapshot(uuid, integer, integer) does not exist`,
-- which proves the checks exercise the new function and not a leftover.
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
  bp1 uuid := gen_random_uuid();
  bp2 uuid := gen_random_uuid();
  bp2b uuid := gen_random_uuid();
  inv1 uuid := gen_random_uuid();
  inv2 uuid := gen_random_uuid();
  inv1b uuid := gen_random_uuid();
  checkout uuid := gen_random_uuid();
  statement uuid := gen_random_uuid();
  void_id uuid := gen_random_uuid();
  deleted_pay uuid := gen_random_uuid();
  actor uuid;
  src uuid;
  j jsonb;
  v numeric;
begin
  select id into actor from auth.users order by created_at, id limit 1;
  if actor is null then raise exception 'Fixture requires an existing auth user'; end if;

  insert into public.buildings(id, name, address, code, slug) values
    (b, 'P06-2 fixture', 'Fixture', 'p062-' || b::text, 'p062-' || b::text),
    (b2, 'P06-2 fixture 2', 'Fixture', 'p062-' || b2::text, 'p062-' || b2::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r, b, '101', 'p062-' || r::text, 'p062-' || r::text),
    (r2, b2, '101', 'p062-' || r2::text, 'p062-' || r2::text);
  insert into public.tenants(id, full_name, phone, code) values
    (t, 'P06-2 tenant 1', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p062-' || t::text),
    (t2, 'P06-2 tenant 2', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'p062-' || t2::text);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    (c, 'p062-' || c::text, b, r, t, '2099-01-01', '2099-12-31', 3000000, 5000000, 5, 1),
    (c2, 'p062-' || c2::text, b2, r2, t2, '2099-01-01', '2099-12-31', 3000000, 5000000, 5, 1);

  select id into src from public.contract_checkout_sources
   where contract_id = c and source_type = 'deposit' and payment_id is null;
  if src is null then raise exception 'CHECK 0 FAILED: deposit source was not created'; end if;

  -- Deposit receipts must precede the statement (receipts are rejected afterwards).
  insert into public.contract_payments(contract_id, payment_type, amount, paid_at) values
    (c, 'deposit', 5000000, '2099-01-03'),
    (c2, 'deposit', 5000000, '2099-01-03');

  insert into public.billing_periods(id, building_id, period_year, period_month, status) values
    (bp1, b, 2099, 1, 'issued'), (bp2, b, 2099, 2, 'issued'), (bp2b, b2, 2099, 1, 'issued');
  insert into public.invoices(id, invoice_code, billing_period_id, contract_id, room_id, tenant_id, status,
    due_date, subtotal_amount, total_amount, balance_amount) values
    (inv1, 'p062-' || inv1::text, bp1, c, r, t, 'issued', '2099-01-05', 3000000, 3000000, 3000000),
    (inv2, 'p062-' || inv2::text, bp2, c, r, t, 'issued', '2099-02-05', 800000, 800000, 800000),
    (inv1b, 'p062-' || inv1b::text, bp2b, c2, r2, t2, 'issued', '2099-01-05', 3000000, 3000000, 3000000);

  insert into public.invoice_payments(invoice_id, amount, paid_at, payment_method, recorded_by) values
    (inv1, 1000000, '2099-01-10', 'cash', actor),
    (inv2, 800000, '2099-01-28', 'cash', actor),
    (inv1b, 1000000, '2099-01-10', 'cash', actor);
  insert into public.invoice_payments(id, invoice_id, amount, paid_at, payment_method, recorded_by)
    values (deleted_pay, inv1, 400000, '2099-01-11', 'cash', actor);
  update public.invoice_payments
     set deleted_at = now(), deleted_by = actor, delete_reason = 'P06-2 fixture'
   where id = deleted_pay;
  update public.invoices set paid_amount = 1000000, balance_amount = 2000000, status = 'partial' where id = inv1;
  update public.invoices set paid_amount = 800000, balance_amount = 0, status = 'paid' where id = inv2;
  update public.invoices set paid_amount = 1000000, balance_amount = 2000000, status = 'partial' where id = inv1b;

  insert into public.contract_checkouts(id, contract_id, building_id, actual_return_date, reason, status, financial_mode)
    values (checkout, c, b, '2099-01-31', 'P06-2 fixture', 'returned', 'settlement');
  insert into public.contract_checkout_statements(id, checkout_id, operation_id, snapshot_hash, preview, code, confirmed_by)
    values (statement, checkout, gen_random_uuid(), 'p062', '{}'::jsonb, 'P062-' || upper(substr(replace(checkout::text, '-', ''), 1, 16)), actor);

  insert into public.invoice_payments(invoice_id, amount, paid_at, payment_method, note, recorded_by,
    funding_source, checkout_source_id, checkout_statement_id)
    values (inv1, 1500000, '2099-01-31', 'checkout_allocation', 'P06-2 fixture', actor, 'deposit', src, statement);
  update public.invoices set paid_amount = 2500000, balance_amount = 500000, status = 'partial' where id = inv1;

  insert into public.contract_checkout_refunds(statement_id, source_id, operation_id, amount, paid_at, payment_method, recorded_by)
    values (statement, src, gen_random_uuid(), 2000000, '2099-01-31', 'cash', actor);
  set constraints all immediate;

  insert into public.building_other_incomes(operation_id, building_id, period_year, period_month, name, amount,
    received_date, allocation_target, created_by) values
    (gen_random_uuid(), b, 2099, 1, 'P06-2 profit', 300000, '2099-01-15', 'profit', actor),
    (gen_random_uuid(), b, 2099, 1, 'P06-2 reserve', 200000, '2099-01-16', 'reserve_fund', actor),
    (void_id, b, 2099, 1, 'P06-2 voided', 999000, '2099-01-17', 'profit', actor),
    (gen_random_uuid(), b2, 2099, 1, 'P06-2 other building', 700000, '2099-01-15', 'profit', actor);
  update public.building_other_incomes
     set voided_at = now(), voided_by = actor, void_reason = 'P06-2 fixture'
   where operation_id = void_id;

  j := public.operations_report_finance_snapshot(b, 2099, 1);

  -- 1. January cash includes the February invoice paid early; the soft-deleted payment is excluded.
  if (j->>'cash_invoice_payments')::numeric <> 1800000 then
    raise exception 'CHECK 1 FAILED: cash_invoice_payments=%', j->>'cash_invoice_payments'; end if;
  raise notice 'CHECK 1 ok';

  -- 2. Period offsets.
  if (j->>'period_deposit_offset')::numeric <> 1500000 or (j->>'period_credit_offset')::numeric <> 0 then
    raise exception 'CHECK 2 FAILED: %', j; end if;
  raise notice 'CHECK 2 ok';

  -- 3. Deposit offset by transaction date, and never counted as cash.
  if (j->>'cash_deposit_offsets')::numeric <> 1500000
     or (j->>'cash_invoice_payments')::numeric <> 1800000 then
    raise exception 'CHECK 3 FAILED: %', j; end if;
  raise notice 'CHECK 3 ok';

  -- 4. Contract receipts.
  if (j->>'deposit_receipts')::numeric <> 5000000 or (j->>'other_contract_receipts')::numeric <> 0 then
    raise exception 'CHECK 4 FAILED: %', j; end if;
  raise notice 'CHECK 4 ok';

  -- 5. Other income: profit + reserve, voided row excluded.
  if (j->>'other_income_received')::numeric <> 500000 then
    raise exception 'CHECK 5 FAILED: other_income_received=%', j->>'other_income_received'; end if;
  raise notice 'CHECK 5 ok';

  -- 6. Refunds.
  if (j->>'refunds_total')::numeric <> 2000000 or (j->>'deposit_refunds')::numeric <> 2000000 then
    raise exception 'CHECK 6 FAILED: %', j; end if;
  raise notice 'CHECK 6 ok';

  -- 7. Held deposit = least(5,000,000, 5,000,000) - 1,500,000 - 2,000,000 = D-11 balance.
  v := public.contract_checkout_source_balance(src);
  if (j->>'deposit_held_now')::numeric <> 1500000 or v <> 1500000 then
    raise exception 'CHECK 7 FAILED: held=% balance=%', j->>'deposit_held_now', v; end if;
  raise notice 'CHECK 7 ok';

  -- 8. Period isolation, building scope and the collection invariant of period (2099, 1).
  if (public.operations_report_finance_snapshot(b, 2099, 2)->>'cash_invoice_payments')::numeric <> 0 then
    raise exception 'CHECK 8 FAILED: February cash is not 0'; end if;
  if (j->>'deposit_receipts')::numeric <> 5000000 then
    raise exception 'CHECK 8 FAILED: other building leaked into deposit_receipts'; end if;
  select coalesce(sum(p.amount), 0) into v
    from public.invoice_payments p join public.invoices i on i.id = p.invoice_id
   where i.billing_period_id = bp1 and p.deleted_at is null and p.funding_source = 'cash';
  v := v + (j->>'period_deposit_offset')::numeric + (j->>'period_credit_offset')::numeric
      + (select coalesce(sum(balance_amount), 0) from public.invoices where billing_period_id = bp1);
  if v <> (select coalesce(sum(total_amount), 0) from public.invoices where billing_period_id = bp1) or v <> 3000000 then
    raise exception 'CHECK 8 FAILED: collection invariant got %', v; end if;
  raise notice 'CHECK 8 ok';
end $$;

rollback;
