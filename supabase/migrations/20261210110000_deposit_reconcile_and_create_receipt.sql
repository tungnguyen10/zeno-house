begin;
set local lock_timeout = '5s';

-- D-11: bulk reconciliation of historical deposit receipts, and a deposit receipt at contract create.
-- No backfill: receipts are only written by an explicit, owner-confirmed call.

create or replace function public.contract_deposit_reconcile(p_actor_id uuid, p_operation_id uuid, p_items jsonb, p_note text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_key text;
  v_fingerprint text;
  v_op public.audit_operations%rowtype;
  v_note text := coalesce(nullif(pg_catalog.btrim(p_note), ''), 'Đối soát cọc lịch sử');
  v_item jsonb;
  v_ids uuid[] := array[]::uuid[];
  v_contract_id uuid;
  v_amount numeric;
  v_paid_at date;
  v_contract public.contracts%rowtype;
  v_agreed numeric;
  v_received numeric;
  v_payment_id uuid;
  v_created jsonb := '[]'::jsonb;
  v_result jsonb;
begin
  if p_operation_id is null or p_actor_id is null
     or p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) not between 1 and 200 then
    raise exception 'DEPOSIT_RECONCILE_ITEMS_INVALID' using errcode = '22023';
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items) loop
    begin
      if pg_catalog.jsonb_typeof(v_item) is distinct from 'object'
         or pg_catalog.jsonb_typeof(v_item->'contract_id') is distinct from 'string'
         or pg_catalog.jsonb_typeof(v_item->'amount') is distinct from 'number'
         or pg_catalog.jsonb_typeof(v_item->'paid_at') is distinct from 'string' then
        raise exception 'DEPOSIT_RECONCILE_ITEMS_INVALID' using errcode = '22023';
      end if;
      v_contract_id := (v_item->>'contract_id')::uuid;
      v_amount := (v_item->>'amount')::numeric;
      v_paid_at := (v_item->>'paid_at')::date;
    exception when others then
      raise exception 'DEPOSIT_RECONCILE_ITEMS_INVALID' using errcode = '22023';
    end;
    if v_amount <= 0 or v_amount <> pg_catalog.trunc(v_amount) or v_amount >= 1000000000000
       or v_contract_id = any(v_ids) then
      raise exception 'DEPOSIT_RECONCILE_ITEMS_INVALID' using errcode = '22023';
    end if;
    v_ids := v_ids || v_contract_id;
  end loop;

  v_key := 'contracts.deposit_reconcile:' || p_operation_id::text;
  v_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.jsonb_build_array(p_actor_id, p_items, v_note)::text, 'UTF8')), 'hex');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key, 0));

  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id
       or v_op.status <> 'completed'
       or (v_op.intent_data->>'fingerprint') is distinct from v_fingerprint then
      raise exception 'DEPOSIT_RECONCILE_CONFLICT' using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object('replayed', true, 'created', coalesce(v_op.outcome_data->'created', '[]'::jsonb));
  end if;

  perform 1 from public.contracts where id = any(v_ids) order by id for update;
  if (select pg_catalog.count(*) from public.contracts where id = any(v_ids)) <> pg_catalog.cardinality(v_ids) then
    raise exception 'DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND' using errcode = 'P0002';
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items) loop
    v_contract_id := (v_item->>'contract_id')::uuid;
    v_amount := (v_item->>'amount')::numeric;
    v_paid_at := (v_item->>'paid_at')::date;

    select * into v_contract from public.contracts where id = v_contract_id;
    if v_contract.status = 'renewed' or exists (
      select 1 from public.contract_checkout_statements s
      join public.contract_checkouts h on h.id = s.checkout_id
      where h.contract_id = v_contract_id
    ) then
      raise exception 'DEPOSIT_RECONCILE_CONTRACT_LOCKED' using errcode = '55000';
    end if;

    select coalesce(pg_catalog.sum(approved_amount), 0) into v_agreed
      from public.contract_checkout_sources
     where contract_id = v_contract_id and source_type = 'deposit' and payment_id is null;
    v_received := public.contract_deposit_received(v_contract_id);
    if v_amount > greatest(v_agreed - v_received, 0::numeric) then
      raise exception 'DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL' using errcode = '23514';
    end if;

    insert into public.contract_payments (contract_id, payment_type, amount, paid_at, payment_method, note)
    values (v_contract_id, 'deposit', v_amount, v_paid_at, null, v_note)
    returning id into v_payment_id;

    insert into public.audit_events (building_id, actor_id, action, entity_type, entity_id, correlation_id, operation_id, after_data)
    values (
      v_contract.building_id, p_actor_id, 'contract.deposit_receipt.reconciled', 'contract', v_contract_id,
      p_operation_id, null,
      pg_catalog.jsonb_build_object(
        'payment_id', v_payment_id, 'amount', v_amount, 'paid_at', v_paid_at,
        'agreed', v_agreed, 'received_before', v_received
      )
    );

    v_created := v_created || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('contract_id', v_contract_id, 'payment_id', v_payment_id, 'amount', v_amount)
    );
  end loop;

  insert into public.audit_operations (
    idempotency_key, actor_id, action, entity_type, intent_data, status, outcome_data, completed_at
  ) values (
    v_key, p_actor_id, 'contract.deposit_receipt.reconcile', 'contract_deposit_reconcile',
    pg_catalog.jsonb_build_object('fingerprint', v_fingerprint),
    'completed',
    pg_catalog.jsonb_build_object('created', v_created),
    pg_catalog.clock_timestamp()
  );

  v_result := pg_catalog.jsonb_build_object('replayed', false, 'created', v_created);
  return v_result;
end;
$function$;

revoke all on function public.contract_deposit_reconcile(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.contract_deposit_reconcile(uuid, uuid, jsonb, text) to service_role;

create or replace function public.create_contract_full(p_contract jsonb, p_inventory jsonb, p_occupants jsonb, p_vehicles jsonb, p_services jsonb, p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_key text;
  v_op public.audit_operations%rowtype;
  v_contract public.contracts%rowtype;
  v_occupant_count integer;
  v_roommates integer := coalesce(jsonb_array_length(p_occupants), 0);
  v_deposit_received numeric;
begin
  if p_request_id is null or p_actor_id is null then
    raise exception 'CONTRACT_CREATE_REQUEST_REQUIRED' using errcode = '22023';
  end if;
  v_key := 'contract.create:' || p_request_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));

  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id or v_op.entity_id is null then
      raise exception 'CONTRACT_CREATE_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    return jsonb_build_object('contract_id', v_op.entity_id, 'replayed', true);
  end if;

  v_occupant_count := coalesce((p_contract->>'occupant_count')::integer, 1);
  if 1 + v_roommates > v_occupant_count then
    raise exception 'CONTRACT_OCCUPANT_LIMIT' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_occupants, '[]'::jsonb)) o
    where (o->>'tenant_id')::uuid = (p_contract->>'tenant_id')::uuid
  ) then
    raise exception 'CONTRACT_OCCUPANT_PRIMARY' using errcode = '23514';
  end if;

  if coalesce(jsonb_typeof(p_contract->'deposit_received'), 'null') not in ('number', 'null') then
    raise exception 'CONTRACT_DEPOSIT_RECEIVED_INVALID' using errcode = '22023';
  end if;
  v_deposit_received := coalesce((p_contract->>'deposit_received')::numeric, 0);
  if v_deposit_received < 0 or v_deposit_received <> trunc(v_deposit_received)
     or v_deposit_received > coalesce((p_contract->>'deposit')::numeric, 0) then
    raise exception 'CONTRACT_DEPOSIT_RECEIVED_INVALID' using errcode = '22023';
  end if;

  select * into v_contract from public.create_contract_with_handover_and_inventory(
    (p_contract->>'room_id')::uuid,
    (p_contract->>'tenant_id')::uuid,
    (p_contract->>'building_id')::uuid,
    (p_contract->>'start_date')::date,
    (p_contract->>'end_date')::date,
    (p_contract->>'monthly_rent')::numeric,
    coalesce((p_contract->>'deposit')::numeric, 0),
    (p_contract->>'payment_due_day')::smallint,
    v_occupant_count,
    coalesce((p_contract->>'discount_amount')::numeric, 0),
    coalesce((p_contract->>'surcharge_amount')::numeric, 0),
    coalesce(p_contract->>'status', 'active'),
    p_contract->>'notes',
    (p_contract->>'handover_electricity_reading')::numeric,
    (p_contract->>'handover_water_reading')::numeric,
    (p_contract->>'handover_reading_date')::date,
    (p_contract->>'recorded_by')::uuid,
    p_inventory
  );

  begin
    insert into public.contract_occupants (contract_id, tenant_id, role, move_in_date, billing_counted)
    select v_contract.id, (o->>'tenant_id')::uuid, 'roommate',
           coalesce((o->>'move_in_date')::date, v_contract.start_date),
           coalesce((o->>'billing_counted')::boolean, true)
    from jsonb_array_elements(coalesce(p_occupants, '[]'::jsonb)) o;
  exception when unique_violation then
    raise exception 'CONTRACT_OCCUPANT_BUSY' using errcode = '23505';
  end;

  begin
    insert into public.contract_vehicles (contract_id, owner_name, plate_number, vehicle_type, note, sort_order)
    select v_contract.id, v->>'owner_name', v->>'plate_number', v->>'vehicle_type', v->>'note', (ord - 1)::integer
    from jsonb_array_elements(coalesce(p_vehicles, '[]'::jsonb)) with ordinality as e(v, ord);
  exception when unique_violation then
    raise exception 'CONTRACT_VEHICLE_DUPLICATE' using errcode = '23505';
  end;

  if p_services is null then
    insert into public.contract_services (contract_id, catalog_id, amount, quantity, is_enabled)
    select v_contract.id, bs.catalog_id, bs.default_amount, 1, true
    from public.building_services bs
    where bs.building_id = v_contract.building_id and bs.is_active;
  else
    if exists (
      select 1 from jsonb_array_elements(p_services) s
      where not exists (
        select 1 from public.building_services bs
        where bs.building_id = v_contract.building_id and bs.catalog_id = (s->>'catalog_id')::uuid
      )
    ) then
      raise exception 'CONTRACT_SERVICE_INVALID' using errcode = '23514';
    end if;
    insert into public.contract_services (contract_id, catalog_id, amount, quantity, is_enabled, notes)
    select v_contract.id, (s->>'catalog_id')::uuid, (s->>'amount')::numeric,
           coalesce((s->>'quantity')::integer, 1), coalesce((s->>'is_enabled')::boolean, true), s->>'notes'
    from jsonb_array_elements(p_services) s;
  end if;

  if v_contract.status = 'active' then
    update public.rooms set status = 'occupied' where id = v_contract.room_id;
  end if;

  if v_deposit_received > 0 then
    insert into public.contract_payments (contract_id, payment_type, amount, paid_at, note)
    values (v_contract.id, 'deposit', v_deposit_received, v_contract.start_date, 'Thu cọc khi ký hợp đồng');
  end if;

  insert into public.audit_operations (
    idempotency_key, actor_id, building_id, action, entity_type, entity_id, intent_data, status, completed_at
  ) values (
    v_key, p_actor_id, v_contract.building_id, 'contract.create', 'contract', v_contract.id,
    jsonb_build_object('occupants', v_roommates, 'vehicles', coalesce(jsonb_array_length(p_vehicles), 0)),
    'completed', now()
  );

  return jsonb_build_object('contract_id', v_contract.id, 'replayed', false);
end;
$function$;

commit;
