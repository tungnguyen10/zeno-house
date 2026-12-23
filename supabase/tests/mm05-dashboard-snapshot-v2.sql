-- PR 05 Task 31 fixture (D2): dashboard_source_snapshot_v2 keeps prior-year debt.
-- Run in ONE transaction after the body of 20261221090000_dashboard_source_snapshot_v2.sql (without its
-- begin/commit); this file ends with ROLLBACK, so nothing persists. All rows are fictional and created here;
-- no existing row is read or modified. Not run in PR 05 (migration is file only).
-- Negative control (a): run this file once WITHOUT the migration body. It must fail at CHECK 1 with
-- `function public.dashboard_source_snapshot_v2(uuid[], integer, integer, unknown, unknown, unknown) does not exist`.
-- Negative control (b): migration body with the `union all` branch of `invoice_rows` (carried_invoices) removed
-- must FAIL at CHECK 1 (the unpaid 11/2098 invoice is missing in 01/2099).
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
  bp_paid uuid := gen_random_uuid();   -- 10/2098, paid in full
  bp_debt uuid := gen_random_uuid();   -- 11/2098, still owes
  bp_void uuid := gen_random_uuid();   -- 12/2098, void with a balance
  bp_now uuid := gen_random_uuid();    -- 01/2099, current year
  bp_other uuid := gen_random_uuid();  -- 12/2098, other building, still owes
  snap jsonb;
  row_ids text[];
  bad text[];
begin
  insert into public.buildings(id, name, address, code, slug) values
    (b, 'Tòa MM05 D2', 'Số 1 Đường Giả Lập', 'mm05-' || b::text, 'mm05-' || b::text),
    (b2, 'Tòa MM05 D2 khác', 'Số 2 Đường Giả Lập', 'mm05-' || b2::text, 'mm05-' || b2::text);
  insert into public.rooms(id, building_id, room_number, code, slug) values
    (r, b, 'MM05-101', 'mm05-' || r::text, 'mm05-' || r::text),
    (r2, b2, 'MM05-201', 'mm05-' || r2::text, 'mm05-' || r2::text);
  insert into public.tenants(id, full_name, phone, code) values
    (t, 'Người thuê MM05 một', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'mm05-' || t::text),
    (t2, 'Người thuê MM05 hai', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'mm05-' || t2::text);
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    (c, 'mm05-' || c::text, b, r, t, '2098-01-01', '2099-12-31', 3000000, 0, 5, 1),
    (c2, 'mm05-' || c2::text, b2, r2, t2, '2098-01-01', '2099-12-31', 3000000, 0, 5, 1);
  insert into public.billing_periods(id, building_id, period_year, period_month, status) values
    (bp_paid, b, 2098, 10, 'issued'), (bp_debt, b, 2098, 11, 'issued'), (bp_void, b, 2098, 12, 'issued'),
    (bp_now, b, 2099, 1, 'issued'), (bp_other, b2, 2098, 12, 'issued');
  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status,
    due_date, subtotal_amount, total_amount, paid_amount, balance_amount, void_reason, paid_at) values
    ('mm05-paid-' || bp_paid::text, bp_paid, c, r, t, 'paid', '2098-10-05', 3000000, 3000000, 3000000, 0, null, '2098-10-05T03:00:00Z'),
    ('mm05-debt-' || bp_debt::text, bp_debt, c, r, t, 'partial', '2098-11-05', 3000000, 3000000, 1000000, 2000000, null, null),
    ('mm05-void-' || bp_void::text, bp_void, c, r, t, 'void', '2098-12-05', 3000000, 3000000, 0, 3000000, 'MM05 fixture voided', null),
    ('mm05-now-' || bp_now::text, bp_now, c, r, t, 'issued', '2099-01-05', 3000000, 3000000, 0, 3000000, null, null),
    ('mm05-other-' || bp_other::text, bp_other, c2, r2, t2, 'issued', '2098-12-05', 3000000, 3000000, 0, 3000000, null, null);
  insert into public.invoice_charges(invoice_id, charge_type, label, unit_price, amount)
    select i.id, 'rent', 'Tiền phòng', 3000000, 3000000 from public.invoices i
    where i.billing_period_id in (bp_paid, bp_debt, bp_void, bp_now, bp_other);

  snap := public.dashboard_source_snapshot_v2(array[b], 2099, 1, '2099-01-10', '2099-02-09', '2099-01-17');
  select coalesce(array_agg(v->>'billing_period_id'), array[]::text[]) into row_ids
    from jsonb_array_elements(snap->'invoices') v;

  -- CHECK 1: the prior-year invoice that still owes money is present, with its period and no charges.
  if not (bp_debt::text = any(row_ids))
    or not exists (select 1 from jsonb_array_elements(snap->'periods') p where p->>'id' = bp_debt::text) then
    raise exception 'CHECK 1 FAILED: unpaid 11/2098 invoice or its period missing: %', row_ids;
  end if;
  if (select v->'invoice_charges' from jsonb_array_elements(snap->'invoices') v
      where v->>'billing_period_id' = bp_debt::text) <> '[]'::jsonb then
    raise exception 'CHECK 1 FAILED: prior-year invoice carries charges';
  end if;
  if not (bp_now::text = any(row_ids)) then raise exception 'CHECK 1 FAILED: current-year invoice missing'; end if;
  raise notice 'CHECK 1 ok';

  -- CHECK 2 (negative): a prior-year invoice paid in full is absent, and so is its period.
  if bp_paid::text = any(row_ids)
    or exists (select 1 from jsonb_array_elements(snap->'periods') p where p->>'id' = bp_paid::text) then
    raise exception 'CHECK 2 FAILED: paid 10/2098 invoice returned';
  end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3 (negative): a void prior-year invoice is absent even with a balance.
  if bp_void::text = any(row_ids) then raise exception 'CHECK 3 FAILED: void 12/2098 invoice returned'; end if;
  raise notice 'CHECK 3 ok';

  -- CHECK 4 (negative): a building outside p_building_ids is absent.
  if bp_other::text = any(row_ids)
    or exists (select 1 from jsonb_array_elements(snap->'buildings') x where x->>'id' = b2::text) then
    raise exception 'CHECK 4 FAILED: foreign building returned';
  end if;
  raise notice 'CHECK 4 ok';

  -- CHECK 5: every invoice row has exactly the seven keys the dashboard reads.
  select array_agg(distinct keys) into bad from (
    select (select string_agg(k, ',' order by k) from jsonb_object_keys(v) k) as keys
    from jsonb_array_elements(snap->'invoices') v
  ) s
  where keys <> 'balance_amount,billing_period_id,invoice_charges,overdue_date,paid_amount,status,total_amount';
  if bad is not null then raise exception 'CHECK 5 FAILED: invoice row keys %', bad; end if;
  if exists (select 1 from jsonb_array_elements(snap->'invoices') v, jsonb_array_elements(v->'invoice_charges') ch
      where (select string_agg(k, ',' order by k) from jsonb_object_keys(ch) k) <> 'amount,charge_type') then
    raise exception 'CHECK 5 FAILED: charge keys';
  end if;
  raise notice 'CHECK 5 ok';
end $$;
rollback;
