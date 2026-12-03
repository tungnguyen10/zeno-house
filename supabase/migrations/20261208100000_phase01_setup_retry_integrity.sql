-- Phase 01 setup operation intent binding and atomic audit history.
-- Retains both PostgREST signatures and existing grants. No historical backfill.
-- Pre-migration markers lack a trustworthy fingerprint and report a conflict
-- for operator reconciliation. See supabase/verification/phase01_setup_retry_integrity.sql.
begin;

create or replace function public.create_building_with_rooms(
  p_building jsonb,
  p_rooms jsonb,
  p_assign_owner uuid,
  p_actor_id uuid,
  p_request_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_op public.audit_operations%rowtype;
  v_building public.buildings%rowtype;
  v_rooms jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_rooms_intent jsonb;
  v_hash text;
  v_operation_id uuid := gen_random_uuid();
  v_event_id uuid;
  v_rooms_event_id uuid;
begin
  if p_request_id is null or p_actor_id is null then
    raise exception 'BUILDING_SETUP_REQUEST_REQUIRED' using errcode = '22023';
  end if;

  if p_rooms is not null and jsonb_typeof(p_rooms) not in ('array', 'null') then
    raise exception 'ROOM_BATCH_INVALID' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(item order by item->>'room_number', item), '[]'::jsonb)
  into v_rooms_intent
  from jsonb_array_elements(case when jsonb_typeof(p_rooms) = 'array' then p_rooms else '[]'::jsonb end) item;

  -- The reservation candidates may change as other buildings are created. Bind
  -- the requested identity seed, supplied before slug/code collision handling.
  v_hash := encode(sha256(convert_to(jsonb_build_array(
    p_request_id,
    p_building - array['slug', 'code', 'setup_slug_seed', 'setup_atomic_audit'],
    coalesce(p_building->>'setup_slug_seed', p_building->>'slug'),
    v_rooms_intent, p_assign_owner
  )::text, 'UTF8')), 'hex');
  v_key := 'building.create:' || p_request_id::text;
  -- Concurrent retries with the same key wait here, then replay.
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));

  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id or v_op.entity_id is null
       or v_op.building_id is distinct from v_op.entity_id or v_op.status <> 'completed'
       or v_op.action <> 'building.create' or v_op.entity_type <> 'building'
       or (v_op.intent_data->>'fingerprint') is distinct from v_hash then
      raise exception 'BUILDING_SETUP_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    select * into v_building from public.buildings where id = v_op.entity_id;
    if not found then
      raise exception 'BUILDING_SETUP_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    v_ids := array(select jsonb_array_elements_text(v_op.intent_data->'room_ids')::uuid);
    select coalesce(jsonb_agg(to_jsonb(r) order by r.room_number), '[]'::jsonb)
    into v_rooms
    from public.rooms r where r.building_id = v_building.id and r.id = any(v_ids);
    if jsonb_array_length(v_rooms) <> cardinality(v_ids) then
      raise exception 'BUILDING_SETUP_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    return jsonb_build_object('building', to_jsonb(v_building), 'rooms', v_rooms,
      'replayed', true, 'audited', v_op.audit_event_id is not null);
  end if;

  insert into public.buildings (
    slug, code, name, address, description, status,
    owner_name, owner_phone, owner_email, created_by, owner_user_id,
    electricity_pricing_type, default_electricity_rate,
    water_pricing_type, default_water_rate,
    meter_reading_day, billing_generation_day, payment_due_day, grace_period_days,
    operational_start_year, operational_start_month
  )
  select
    b.slug, b.code, b.name, b.address, b.description, b.status,
    b.owner_name, b.owner_phone, b.owner_email, b.created_by, b.owner_user_id,
    b.electricity_pricing_type, b.default_electricity_rate,
    b.water_pricing_type, b.default_water_rate,
    b.meter_reading_day, b.billing_generation_day, b.payment_due_day, b.grace_period_days,
    b.operational_start_year, b.operational_start_month
  from jsonb_populate_record(null::public.buildings, p_building) b
  returning * into v_building;

  if p_assign_owner is not null then
    insert into public.user_building_assignments (user_id, building_id, can_delete_master_data, created_by)
    values (p_assign_owner, v_building.id, false, p_actor_id);
  end if;

  if p_rooms is not null and jsonb_typeof(p_rooms) = 'array' and jsonb_array_length(p_rooms) > 0 then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.room_number), '[]'::jsonb)
    into v_rooms
    from public.create_rooms_batch(v_building.id, p_rooms) r;
  end if;

  v_ids := array(select (item->>'id')::uuid from jsonb_array_elements(v_rooms) item);
  -- Older application servers still append history after the RPC. They omit
  -- this opt-in so a rolling deployment does not double-write audit events.
  if p_building->'setup_atomic_audit' = 'true'::jsonb then
    insert into public.audit_events (
      building_id, actor_id, action, entity_type, entity_id, operation_id,
      building_name_snapshot, building_code_snapshot, after_data, metadata
    ) values (
      v_building.id, p_actor_id, 'building.created', 'building', v_building.id, v_operation_id,
      v_building.name, v_building.code, jsonb_build_object('id', v_building.id,
        'name', v_building.name, 'code', v_building.code, 'status', v_building.status,
        'totalRooms', cardinality(v_ids)),
      jsonb_build_object('room_count', cardinality(v_ids), 'request_id', p_request_id)
    ) returning id into v_event_id;

    if p_assign_owner is not null then
      insert into public.audit_events (
        building_id, actor_id, action, entity_type, entity_id,
        building_name_snapshot, building_code_snapshot, metadata
      ) values (
        v_building.id, p_actor_id, 'user.assignment_added', 'user', p_assign_owner,
        v_building.name, v_building.code, jsonb_build_object('building_id', v_building.id, 'self_assigned', true)
      );
    end if;

    if cardinality(v_ids) > 0 then
      insert into public.audit_events (
        building_id, actor_id, action, entity_type, building_name_snapshot, building_code_snapshot, metadata
      ) values (
        v_building.id, p_actor_id, 'room.bulk_create', 'room', v_building.name, v_building.code,
        jsonb_build_object('total', cardinality(v_ids), 'succeeded', cardinality(v_ids), 'failed', 0)
      ) returning id into v_rooms_event_id;

      insert into public.audit_events (
        building_id, actor_id, action, entity_type, entity_id, correlation_id,
        building_name_snapshot, building_code_snapshot, after_data
      )
      select v_building.id, p_actor_id, 'room.created', 'room', r.id, v_rooms_event_id,
        v_building.name, v_building.code, jsonb_build_object('id', r.id, 'buildingId', v_building.id,
          'roomNumber', r.room_number, 'code', r.code, 'floor', r.floor, 'status', r.status,
          'monthlyRent', r.monthly_rent, 'area', r.area)
      from jsonb_populate_recordset(null::public.rooms, v_rooms) r;
    end if;
  end if;

  insert into public.audit_operations (
    id, idempotency_key, actor_id, building_id, action, entity_type, entity_id,
    intent_data, status, completed_at, audit_event_id
  ) values (
    v_operation_id, v_key, p_actor_id, v_building.id, 'building.create', 'building', v_building.id,
    jsonb_build_object('fingerprint', v_hash, 'room_count', cardinality(v_ids), 'room_ids', to_jsonb(v_ids)),
    'completed', now(), v_event_id
  );

  return jsonb_build_object('building', to_jsonb(v_building), 'rooms', v_rooms,
    'replayed', false, 'audited', v_event_id is not null);
end;
$$;

revoke all on function public.create_building_with_rooms(jsonb, jsonb, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_building_with_rooms(jsonb, jsonb, uuid, uuid, uuid) to service_role;

create or replace function public.create_rooms_batch_idempotent(
  p_building_id uuid,
  p_rooms jsonb,
  p_apply_inventory boolean,
  p_actor_id uuid,
  p_request_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_op public.audit_operations%rowtype;
  v_rooms jsonb;
  v_ids uuid[];
  v_rooms_intent jsonb;
  v_hash text;
  v_operation_id uuid := gen_random_uuid();
  v_event_id uuid;
  v_building_name text;
  v_building_code text;
begin
  if p_request_id is null or p_actor_id is null then
    raise exception 'BUILDING_SETUP_REQUEST_REQUIRED' using errcode = '22023';
  end if;
  if p_apply_inventory is null or p_rooms is null or jsonb_typeof(p_rooms) <> 'array' then
    raise exception 'ROOM_BATCH_INVALID' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg((item - 'setup_atomic_audit') order by item->>'room_number', item - 'setup_atomic_audit'), '[]'::jsonb)
  into v_rooms_intent
  from jsonb_array_elements(p_rooms) item;
  v_hash := encode(sha256(convert_to(jsonb_build_array(
    p_request_id, p_building_id, v_rooms_intent, p_apply_inventory
  )::text, 'UTF8')), 'hex');
  v_key := 'rooms.batch:' || p_request_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id or v_op.building_id is distinct from p_building_id
       or v_op.entity_id is distinct from p_building_id or v_op.status <> 'completed'
       or v_op.action <> 'rooms.batch_create' or v_op.entity_type <> 'building'
       or (v_op.intent_data->>'fingerprint') is distinct from v_hash then
      raise exception 'BUILDING_SETUP_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    v_ids := array(select jsonb_array_elements_text(v_op.intent_data->'room_ids')::uuid);
    select coalesce(jsonb_agg(to_jsonb(r) order by r.room_number), '[]'::jsonb) into v_rooms
    from public.rooms r where r.id = any(v_ids) and r.building_id = p_building_id;
    if cardinality(v_ids) not between 1 and 200 or jsonb_array_length(v_rooms) <> cardinality(v_ids) then
      raise exception 'BUILDING_SETUP_REQUEST_CONFLICT' using errcode = '23505';
    end if;
    return jsonb_build_object('rooms', v_rooms, 'replayed', true, 'audited', v_op.audit_event_id is not null);
  end if;
  -- Same lock as template replacement/application: capture one committed template.
  perform pg_advisory_xact_lock(hashtextextended('inventory:' || p_building_id::text, 0));
  select coalesce(jsonb_agg(to_jsonb(r) order by r.room_number), '[]'::jsonb), array_agg(r.id)
  into v_rooms, v_ids from public.create_rooms_batch(p_building_id, v_rooms_intent) r;
  if p_apply_inventory then
    perform public.apply_inventory_template(p_building_id, v_ids, 'merge');
  end if;
  if p_rooms->0->'setup_atomic_audit' = 'true'::jsonb then
    select b.name, b.code into v_building_name, v_building_code from public.buildings b where b.id = p_building_id;
    insert into public.audit_events (
      building_id, actor_id, action, entity_type, operation_id, building_name_snapshot, building_code_snapshot, metadata
    ) values (
      p_building_id, p_actor_id, 'room.bulk_create', 'room', v_operation_id, v_building_name, v_building_code,
      jsonb_build_object('total', cardinality(v_ids), 'succeeded', cardinality(v_ids), 'failed', 0,
        'apply_inventory', p_apply_inventory, 'request_id', p_request_id)
    ) returning id into v_event_id;

    insert into public.audit_events (
      building_id, actor_id, action, entity_type, entity_id, correlation_id,
      building_name_snapshot, building_code_snapshot, after_data
    )
    select p_building_id, p_actor_id, 'room.created', 'room', r.id, v_event_id,
      v_building_name, v_building_code, jsonb_build_object('id', r.id, 'buildingId', p_building_id,
        'roomNumber', r.room_number, 'code', r.code, 'floor', r.floor, 'status', r.status,
        'monthlyRent', r.monthly_rent, 'area', r.area)
    from jsonb_populate_recordset(null::public.rooms, v_rooms) r;
  end if;

  insert into public.audit_operations (
    id, idempotency_key, actor_id, building_id, action, entity_type, entity_id,
    intent_data, status, completed_at, audit_event_id
  ) values (
    v_operation_id, v_key, p_actor_id, p_building_id, 'rooms.batch_create', 'building', p_building_id,
    jsonb_build_object('fingerprint', v_hash, 'room_ids', to_jsonb(v_ids), 'apply_inventory', p_apply_inventory),
    'completed', now(), v_event_id
  );
  return jsonb_build_object('rooms', v_rooms, 'replayed', false, 'audited', v_event_id is not null);
end;
$$;
revoke all on function public.create_rooms_batch_idempotent(uuid, jsonb, boolean, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_rooms_batch_idempotent(uuid, jsonb, boolean, uuid, uuid) to service_role;

commit;
