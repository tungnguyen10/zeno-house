-- S2 / R-002: replay-safe payment recording.
-- Additive: one new RPC wrapping public.record_bulk_payments. No existing object changes.
-- The operation id is bound to a fingerprint of (actor, payload). A retry with the
-- same id and payload returns the original payment rows without new writes; a
-- different actor or payload is rejected. The payments, their audit events and the
-- operation marker commit in one transaction.
-- Rollback: drop function public.record_bulk_payments_idempotent(uuid, jsonb, uuid);
-- the app then returns 503 BILLING_PAYMENT_NOT_READY (no non-idempotent fallback).
begin;
set local lock_timeout = '5s';

create or replace function public.record_bulk_payments_idempotent(
  p_actor_id uuid,
  p_payments jsonb,
  p_operation_id uuid
)
returns setof public.invoice_payments
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_fingerprint text;
  v_op public.audit_operations%rowtype;
  v_ids uuid[];
begin
  if p_operation_id is null then
    raise exception 'PAYMENT_OPERATION_ID_REQUIRED' using errcode = '22023';
  end if;

  v_key := 'billing.payments:' || p_operation_id::text;
  v_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.jsonb_build_array(p_actor_id, p_payments)::text, 'UTF8')), 'hex');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key, 0));

  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id
       or v_op.status <> 'completed'
       or (v_op.intent_data->>'fingerprint') is distinct from v_fingerprint then
      raise exception 'PAYMENT_OPERATION_CONFLICT' using errcode = '23505';
    end if;
    select pg_catalog.array_agg(value::uuid order by ordinality)
      into v_ids
      from pg_catalog.jsonb_array_elements_text(v_op.outcome_data->'payment_ids') with ordinality;
    return query
      select payment.* from public.invoice_payments payment
       where payment.id = any(coalesce(v_ids, array[]::uuid[]))
       order by pg_catalog.array_position(v_ids, payment.id);
    return;
  end if;

  select pg_catalog.array_agg(recorded.id order by recorded.ordinality)
    into v_ids
    from public.record_bulk_payments(p_actor_id, p_payments, p_operation_id) with ordinality as recorded;

  insert into public.audit_operations (
    idempotency_key, actor_id, action, entity_type, intent_data, status, outcome_data, completed_at
  ) values (
    v_key, p_actor_id, 'billing.payments.record', 'invoice_payment_batch',
    pg_catalog.jsonb_build_object('fingerprint', v_fingerprint),
    'completed',
    pg_catalog.jsonb_build_object('payment_ids', pg_catalog.to_jsonb(coalesce(v_ids, array[]::uuid[]))),
    pg_catalog.clock_timestamp()
  );

  return query
    select payment.* from public.invoice_payments payment
     where payment.id = any(coalesce(v_ids, array[]::uuid[]))
     order by pg_catalog.array_position(v_ids, payment.id);
end;
$$;

revoke all on function public.record_bulk_payments_idempotent(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.record_bulk_payments_idempotent(uuid, jsonb, uuid) to service_role;

commit;
