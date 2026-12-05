-- S2 fixture for public.record_bulk_payments_idempotent. Allowed on the shared
-- production database only as written: one transaction ending in ROLLBACK,
-- short lock/statement timeouts, fictional year 2099 rows using an existing
-- contract only as FK template. record_bulk_payments only inserts payments and
-- audit rows (no AFTER INSERT email/notification triggers on those tables),
-- so inserted invoices are rolled back before any worker can read them.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temporary table s2_result (check_name text, passed boolean, detail text) on commit drop;

do $$
declare
  template public.contracts%rowtype;
  actor uuid;
  other_actor uuid := gen_random_uuid();
  period_id uuid;
  c1 uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  inv1 uuid;
  inv2 uuid;
  op1 uuid := gen_random_uuid();
  op3 uuid := gen_random_uuid();
  payload1 jsonb;
  payload1b jsonb;
  payload2 jsonb;
  payment_row public.invoice_payments%rowtype;
  payment_id_1 uuid;
  payment_id_2 uuid;
  payment_count integer;
  row_count integer;
  failed text;
begin
  select * into template from public.contracts order by id limit 1;
  select id into actor from auth.users order by id limit 1;
  if template.id is null or actor is null then raise exception 'Need one template contract and one actor'; end if;

  insert into public.contracts(id, contract_code, room_id, building_id, tenant_id, start_date, end_date, monthly_rent, status)
  select id, 's2-pay-' || id, template.room_id, template.building_id, template.tenant_id, '2099-09-01', '2099-09-30', 1000000, 'expired'
    from unnest(array[c1, c2]) as id;

  insert into public.billing_periods(building_id, period_year, period_month, status)
  values (template.building_id, 2099, 9, 'issued') returning id into period_id;

  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s2-pay-inv1-' || c1, period_id, c1, template.room_id, template.tenant_id, 'issued', '2099-09-15', 100000, 100000, 100000)
  returning id into inv1;
  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s2-pay-inv2-' || c2, period_id, c2, template.room_id, template.tenant_id, 'issued', '2099-09-15', 100000, 100000, 100000)
  returning id into inv2;

  payload1 := jsonb_build_array(jsonb_build_object(
    'invoice_id', inv1, 'amount', 1000, 'payment_date', '2099-09-10', 'payment_method', 'cash'));

  -- 1. First call records one payment and leaves a completed operation marker.
  row_count := 0;
  for payment_row in select * from public.record_bulk_payments_idempotent(actor, payload1, op1) loop
    row_count := row_count + 1;
    payment_id_1 := payment_row.id;
  end loop;
  insert into s2_result values ('first call records one payment',
    row_count = 1
      and (select paid_amount from public.invoices where id = inv1) = 1000
      and exists (
        select 1 from public.audit_operations
         where idempotency_key = 'billing.payments:' || op1::text and status = 'completed'
      ),
    format('row_count=%s payment_id=%s', row_count, payment_id_1));

  -- 2. Replay with the same actor, payload and operation id returns the original
  --    payment without recording a second one.
  row_count := 0;
  for payment_row in select * from public.record_bulk_payments_idempotent(actor, payload1, op1) loop
    row_count := row_count + 1;
    payment_id_2 := payment_row.id;
  end loop;
  select count(*) into payment_count from public.invoice_payments where invoice_id = inv1;
  insert into s2_result values ('replay returns the same payment without new writes',
    row_count = 1 and payment_id_2 = payment_id_1
      and (select paid_amount from public.invoices where id = inv1) = 1000
      and payment_count = 1,
    format('payment_id_2=%s payment_count=%s', payment_id_2, payment_count));

  -- 3. Same operation id, different payload (amount changed) is a conflict, not a replay.
  payload1b := jsonb_build_array(jsonb_build_object(
    'invoice_id', inv1, 'amount', 2000, 'payment_date', '2099-09-10', 'payment_method', 'cash'));
  begin
    perform public.record_bulk_payments_idempotent(actor, payload1b, op1);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s2_result values ('different payload with same op is rejected',
    failed = 'PAYMENT_OPERATION_CONFLICT', failed);

  -- 4. Same operation id and payload, different actor is also a conflict.
  begin
    perform public.record_bulk_payments_idempotent(other_actor, payload1, op1);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s2_result values ('different actor with same op is rejected',
    failed = 'PAYMENT_OPERATION_CONFLICT', failed);

  -- 5. A batch that fails partway (second item exceeds its invoice balance) leaves
  --    no operation marker and no new payment on the first invoice.
  payload2 := jsonb_build_array(
    jsonb_build_object('invoice_id', inv1, 'amount', 500, 'payment_date', '2099-09-11', 'payment_method', 'cash'),
    jsonb_build_object('invoice_id', inv2, 'amount', 200000, 'payment_date', '2099-09-11', 'payment_method', 'cash')
  );
  begin
    perform public.record_bulk_payments_idempotent(actor, payload2, op3);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  select count(*) into payment_count from public.invoice_payments where invoice_id = inv1;
  insert into s2_result values ('failed batch leaves no marker and no payment',
    failed <> 'accepted'
      and not exists (
        select 1 from public.audit_operations where idempotency_key = 'billing.payments:' || op3::text
      )
      and payment_count = 1,
    failed);

  -- 6. A null operation id is always rejected, even with an otherwise valid payload.
  begin
    perform public.record_bulk_payments_idempotent(actor, payload1, null);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s2_result values ('null operation id rejected',
    failed = 'PAYMENT_OPERATION_ID_REQUIRED', failed);
end $$;

select check_name, passed, detail from s2_result order by check_name;
rollback;
