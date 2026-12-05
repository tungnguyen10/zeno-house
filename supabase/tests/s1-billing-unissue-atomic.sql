-- S1 fixture for public.unissue_billing_period_atomic. Allowed on the shared
-- production database only as written: one transaction ending in ROLLBACK,
-- short lock/statement timeouts, fictional year 2099 rows using an existing
-- contract only as FK template. Voiding is an UPDATE, so the AFTER INSERT
-- email/notification triggers never fire; inserted invoices are rolled back
-- before any worker can read them.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temporary table s1_result (check_name text, passed boolean, detail text) on commit drop;

do $$
declare
  template public.contracts%rowtype;
  actor uuid;
  period_id uuid;
  closed_period_id uuid;
  c_free uuid := gen_random_uuid();
  c_paid uuid := gen_random_uuid();
  c_checkout uuid := gen_random_uuid();
  inv_free uuid;
  inv_paid uuid;
  inv_checkout uuid;
  op uuid := gen_random_uuid();
  result jsonb;
  replay jsonb;
  audit_before integer;
  failed text;
begin
  select * into template from public.contracts order by id limit 1;
  select id into actor from auth.users order by id limit 1;
  if template.id is null or actor is null then raise exception 'Need one template contract and one actor'; end if;

  insert into public.contracts(id, contract_code, room_id, building_id, tenant_id, start_date, end_date, monthly_rent, status)
  select id, 's1-unissue-' || id, template.room_id, template.building_id, template.tenant_id, '2099-11-01', '2099-11-30', 1000000, 'expired'
    from unnest(array[c_free, c_paid, c_checkout]) as id;

  insert into public.billing_periods(building_id, period_year, period_month, status)
  values (template.building_id, 2099, 11, 'issued') returning id into period_id;

  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s1-free-' || c_free, period_id, c_free, template.room_id, template.tenant_id, 'issued', '2099-11-15', 100000, 100000, 100000)
  returning id into inv_free;
  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s1-paid-' || c_paid, period_id, c_paid, template.room_id, template.tenant_id, 'issued', '2099-11-15', 200000, 200000, 200000)
  returning id into inv_paid;
  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s1-checkout-' || c_checkout, period_id, c_checkout, template.room_id, template.tenant_id, 'issued', '2099-11-15', 300000, 300000, 300000)
  returning id into inv_checkout;

  -- A payment row exists while paid_amount is still 0: the RPC must recheck rows, not the cached total.
  insert into public.invoice_payments(invoice_id, amount, paid_at, recorded_by) values (inv_paid, 1000, '2099-11-10', actor);
  perform set_config('zeno.checkout_invoice_mutation', inv_checkout::text, true);
  insert into public.invoice_charges(invoice_id, charge_type, label, unit_price, amount, metadata)
  values (inv_checkout, 'adjustment', 'S1 final bill', 300000, 300000, jsonb_build_object('final_bill_id', gen_random_uuid()));
  perform set_config('zeno.checkout_invoice_mutation', '', true);

  -- 1. Validation happens before any write.
  begin
    perform public.unissue_billing_period_atomic(period_id, actor, 'short', op);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s1_result values ('short reason rejected', failed = 'PERIOD_UNISSUE_REASON_INVALID', failed);

  -- 2. Failure injection: the final audit insert fails, so nothing may remain.
  create function pg_temp.s1_fail_audit() returns trigger language plpgsql as $f$
  begin
    if new.action = 'period.unissued' then raise exception 'S1_INJECTED_AUDIT_FAILURE'; end if;
    return new;
  end $f$;
  create trigger s1_fail_audit before insert on public.billing_audit_events
    for each row execute function pg_temp.s1_fail_audit();
  begin
    perform public.unissue_billing_period_atomic(period_id, actor, 'S1 failure injection run', gen_random_uuid());
    failed := 'committed';
  exception when others then failed := sqlerrm; end;
  drop trigger s1_fail_audit on public.billing_audit_events;
  insert into s1_result values ('injected audit failure leaves no partial void',
    failed = 'S1_INJECTED_AUDIT_FAILURE'
      and (select count(*) from public.invoices where billing_period_id = period_id and status = 'void') = 0
      and (select status from public.billing_periods where id = period_id) = 'issued'
      and not exists (select 1 from public.billing_audit_events where billing_period_id = period_id),
    failed);

  -- 3. Successful run: free invoice voided, paid and checkout invoices retained.
  result := public.unissue_billing_period_atomic(period_id, actor, 'S1 issued with wrong readings', op);
  insert into s1_result values ('voids only the unpaid, unprotected invoice',
    (result->>'voided_count')::int = 1 and (result->>'retained_count')::int = 2
      and (select status from public.invoices where id = inv_free) = 'void'
      and (select status from public.invoices where id = inv_paid) = 'issued'
      and (select status from public.invoices where id = inv_checkout) = 'issued',
    result::text);
  insert into s1_result values ('period moves to collecting when invoices are retained',
    result->'period'->>'status' = 'collecting', result->'period'->>'status');
  insert into s1_result values ('void and period audits share the operation id',
    (select count(*) from public.billing_audit_events where correlation_id = op and action = 'invoice.voided') = 1
      and (select count(*) from public.billing_audit_events where correlation_id = op and action = 'period.unissued') = 1,
    null);

  -- 4. Replay with the same operation id changes nothing.
  select count(*) into audit_before from public.billing_audit_events where billing_period_id = period_id;
  replay := public.unissue_billing_period_atomic(period_id, actor, 'S1 issued with wrong readings', op);
  insert into s1_result values ('replay returns the recorded outcome without new writes',
    (replay->>'replayed')::boolean and (replay->>'voided_count')::int = 1
      and (select count(*) from public.billing_audit_events where billing_period_id = period_id) = audit_before,
    replay::text);

  -- 5. Same operation id from another actor is a conflict, not a replay.
  begin
    perform public.unissue_billing_period_atomic(period_id, gen_random_uuid(), 'S1 issued with wrong readings', op);
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s1_result values ('operation id reuse by another actor is rejected', failed = 'PERIOD_UNISSUE_OPERATION_CONFLICT', failed);

  -- 6. A closed period is rejected.
  insert into public.billing_periods(building_id, period_year, period_month, status)
  values (template.building_id, 2099, 12, 'closed') returning id into closed_period_id;
  begin
    perform public.unissue_billing_period_atomic(closed_period_id, actor, 'S1 closed period attempt', gen_random_uuid());
    failed := 'accepted';
  exception when others then failed := sqlerrm; end;
  insert into s1_result values ('closed period rejected', failed = 'BILLING_PERIOD_LOCKED', failed);

  -- 7. Every invoice free: period returns to draft.
  insert into public.billing_periods(building_id, period_year, period_month, status)
  values (template.building_id, 2099, 10, 'issued') returning id into closed_period_id;
  insert into public.invoices(invoice_code, billing_period_id, contract_id, room_id, tenant_id, status, due_date, subtotal_amount, total_amount, balance_amount)
  values ('s1-draft-' || c_free, closed_period_id, c_free, template.room_id, template.tenant_id, 'issued', '2099-10-15', 100000, 100000, 100000);
  result := public.unissue_billing_period_atomic(closed_period_id, actor, 'S1 all invoices unpaid run', gen_random_uuid());
  insert into s1_result values ('period returns to draft when nothing is retained',
    result->'period'->>'status' = 'draft' and (result->>'retained_count')::int = 0, result::text);
end $$;

select check_name, passed, detail from s1_result order by check_name;
rollback;
