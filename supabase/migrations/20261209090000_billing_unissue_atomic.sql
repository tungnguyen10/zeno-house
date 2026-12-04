-- S1 / R-001: unissue a billing period atomically.
-- Additive: new RPC only. Existing tables, triggers and RPCs are unchanged.
-- Voids every active invoice without payments, keeps paid ones, moves the period
-- status and writes all audit events in one transaction. Payments are rechecked
-- under the same period/invoice locks that record_bulk_payments takes, so a
-- concurrent payment either commits first (invoice retained) or waits.
-- Replaying the same p_correlation_id returns the recorded outcome without new writes.
-- Rollback: revoke execute / drop function public.unissue_billing_period_atomic(uuid, uuid, text, uuid);
-- the app falls back to an error (no non-atomic path is kept).
begin;
set local lock_timeout = '5s';

create or replace function public.unissue_billing_period_atomic(
  p_period_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_correlation_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
  v_period public.billing_periods%rowtype;
  v_after public.billing_periods%rowtype;
  v_invoice public.invoices%rowtype;
  v_voided public.invoices%rowtype;
  v_replay public.billing_audit_events%rowtype;
  v_voided_ids uuid[] := array[]::uuid[];
  v_retained_ids uuid[] := array[]::uuid[];
  v_next_status text;
begin
  if p_correlation_id is null then
    raise exception 'PERIOD_UNISSUE_OPERATION_ID_REQUIRED' using errcode = '22023';
  end if;
  if p_actor_id is null then
    raise exception 'PERIOD_UNISSUE_ACTOR_REQUIRED' using errcode = '22023';
  end if;
  if pg_catalog.length(v_reason) < 10 then
    raise exception 'PERIOD_UNISSUE_REASON_INVALID' using errcode = '22023';
  end if;

  -- Same advisory key as void_invoice_with_audit, then period, then invoices by id.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_period_id::text, 0));

  select * into v_replay
    from public.billing_audit_events audit
   where audit.action = 'period.unissued'
     and audit.entity_id = p_period_id
     and audit.correlation_id = p_correlation_id
   limit 1;
  if found then
    if v_replay.actor_id is distinct from p_actor_id then
      raise exception 'PERIOD_UNISSUE_OPERATION_CONFLICT' using errcode = '23505';
    end if;
    select * into v_after from public.billing_periods where id = p_period_id;
    return pg_catalog.jsonb_build_object(
      'period', pg_catalog.to_jsonb(v_after),
      'voided_count', coalesce((v_replay.metadata->>'voided_count')::integer, 0),
      'retained_count', coalesce((v_replay.metadata->>'retained_paid_count')::integer, 0),
      'replayed', true
    );
  end if;

  select * into v_period
    from public.billing_periods
   where id = p_period_id
   for update;
  if not found then
    raise exception 'PERIOD_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_period.status = 'closed' then
    raise exception 'BILLING_PERIOD_LOCKED' using errcode = 'P0001';
  end if;

  for v_invoice in
    select *
      from public.invoices invoice
     where invoice.billing_period_id = p_period_id
       and invoice.status <> 'void'
     order by invoice.id
     for update
  loop
    -- Checkout final bills are history protected by contract_checkout_invoice_guard;
    -- keep them like paid invoices instead of aborting the whole unissue.
    if v_invoice.paid_amount > 0 or exists (
      select 1 from public.invoice_payments payment
       where payment.invoice_id = v_invoice.id
         and payment.deleted_at is null
    ) or exists (
      select 1 from public.invoice_payments payment
       where payment.invoice_id = v_invoice.id
         and payment.funding_source <> 'cash'
    ) or exists (
      select 1 from public.invoice_charges charge
       where charge.invoice_id = v_invoice.id
         and (charge.metadata ? 'statement_id' or charge.metadata ? 'final_bill_id')
    ) then
      v_retained_ids := pg_catalog.array_append(v_retained_ids, v_invoice.id);
      continue;
    end if;

    update public.invoices
       set status = 'void',
           voided_at = pg_catalog.clock_timestamp(),
           voided_by = p_actor_id,
           void_reason = v_reason
     where id = v_invoice.id
    returning * into v_voided;
    v_voided_ids := pg_catalog.array_append(v_voided_ids, v_invoice.id);

    insert into public.billing_audit_events (
      billing_period_id, building_id, period_year, period_month, actor_id, action,
      entity_type, entity_id, correlation_id, before_data, after_data, metadata
    ) values (
      p_period_id, v_period.building_id, v_period.period_year, v_period.period_month, p_actor_id,
      'invoice.voided', 'invoice', v_invoice.id, p_correlation_id,
      pg_catalog.to_jsonb(v_invoice), pg_catalog.to_jsonb(v_voided),
      pg_catalog.jsonb_build_object(
        'reason', v_reason,
        'total_amount', v_invoice.total_amount,
        'contract_id', v_invoice.contract_id,
        'via', 'period.unissue'
      )
    );
  end loop;

  v_next_status := case when pg_catalog.cardinality(v_retained_ids) = 0 then 'draft' else 'collecting' end;
  if v_period.status is distinct from v_next_status then
    update public.billing_periods
       set status = v_next_status
     where id = p_period_id
    returning * into v_after;
  else
    v_after := v_period;
  end if;

  insert into public.billing_audit_events (
    billing_period_id, building_id, period_year, period_month, actor_id, action,
    entity_type, entity_id, correlation_id, before_data, after_data, metadata
  ) values (
    p_period_id, v_period.building_id, v_period.period_year, v_period.period_month, p_actor_id,
    'period.unissued', 'billing_period', p_period_id, p_correlation_id,
    pg_catalog.jsonb_build_object('status', v_period.status),
    pg_catalog.jsonb_build_object('status', v_after.status),
    pg_catalog.jsonb_build_object(
      'reason', v_reason,
      'voided_count', pg_catalog.cardinality(v_voided_ids),
      'retained_paid_count', pg_catalog.cardinality(v_retained_ids),
      'voided_invoice_ids', pg_catalog.to_jsonb(v_voided_ids),
      'retained_invoice_ids', pg_catalog.to_jsonb(v_retained_ids)
    )
  );

  return pg_catalog.jsonb_build_object(
    'period', pg_catalog.to_jsonb(v_after),
    'voided_count', pg_catalog.cardinality(v_voided_ids),
    'retained_count', pg_catalog.cardinality(v_retained_ids),
    'replayed', false
  );
end;
$$;

revoke all on function public.unissue_billing_period_atomic(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.unissue_billing_period_atomic(uuid, uuid, text, uuid) to service_role;

commit;
