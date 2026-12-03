-- Run only in an approved isolated staging database after migration.
-- Fixtures, test trigger and writes are rolled back.
begin;

create function pg_temp.reject_setup_audit_fixture()
returns trigger
language plpgsql
as $$
begin
  if new.action = 'room.created' and new.after_data->>'roomNumber' = 'Audit rollback' then
    raise exception 'SETUP_AUDIT_FIXTURE_FAILURE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger reject_setup_audit_fixture
before insert on public.audit_events
for each row execute function pg_temp.reject_setup_audit_fixture();

do $$
declare
  actor uuid := gen_random_uuid();
  setup_key uuid := gen_random_uuid();
  batch_key uuid := gen_random_uuid();
  rollback_key uuid := gen_random_uuid();
  legacy_key uuid := gen_random_uuid();
  property uuid;
  property_payload jsonb;
  result jsonb;
  expected_batch jsonb;
  marker_id uuid;
  room_audit_id uuid;
  setup_rooms jsonb := '[{"room_number":"P101","slug":"p101","floor":1,"monthly_rent":100,"area":null}]';
  batch_rooms jsonb := '[
    {"room_number":"P102","slug":"p102","floor":1,"monthly_rent":100,"area":null,"setup_atomic_audit":true},
    {"room_number":"P103","slug":"p103","floor":1,"monthly_rent":150,"area":20}
  ]';
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data)
  values (actor, 'authenticated', 'authenticated', actor || '@example.invalid', '{"role":"owner"}');

  property_payload := jsonb_build_object(
    'name', 'QA setup retry fixture', 'address', 'Test fixture only', 'description', 'Test fixture description',
    'slug', 'qa-' || setup_key, 'code', replace(setup_key::text, '-', ''),
    'created_by', actor, 'owner_user_id', actor, 'setup_slug_seed', 'qa-setup-retry-fixture',
    'setup_atomic_audit', true, 'status', 'active', 'electricity_pricing_type', 'per_kwh',
    'water_pricing_type', 'per_m3', 'grace_period_days', 0
  );
  result := public.create_building_with_rooms(property_payload, setup_rooms, actor, actor, setup_key);
  property := (result->'building'->>'id')::uuid;
  if (result->>'audited')::boolean is distinct from true
     or (result->>'replayed')::boolean is distinct from false
     or not exists (select 1 from public.user_building_assignments where building_id = property and user_id = actor)
  then
    raise exception 'Expected atomic setup, owner assignment, and audit';
  end if;

  select op.id into marker_id from public.audit_operations op
  join public.audit_events audit on audit.id = op.audit_event_id
  where op.idempotency_key = 'building.create:' || setup_key
    and audit.action = 'building.created' and audit.operation_id = op.id
    and op.intent_data->>'fingerprint' ~ '^[0-9a-f]{64}$'
    and not (audit.after_data ?| array['address', 'description', 'owner_phone', 'owner_email']);
  if marker_id is null then raise exception 'Expected privacy-minimized building audit'; end if;

  insert into public.building_inventory_templates (building_id, name, quantity, condition)
    values (property, 'Fixture chair', 2, 'good');

  result := public.create_rooms_batch_idempotent(property, batch_rooms, true, actor, batch_key);
  expected_batch := result->'rooms';
  if (result->>'audited')::boolean is distinct from true
     or (result->>'replayed')::boolean is distinct from false
     or (select count(*) from public.room_inventory_items i join public.rooms r on r.id = i.room_id
         where r.building_id = property and i.name = 'Fixture chair') <> 2
  then
    raise exception 'Expected two inventory snapshots and atomic batch audit';
  end if;

  result := public.create_rooms_batch_idempotent(property,
    jsonb_build_array(batch_rooms->1, batch_rooms->0), true, actor, batch_key);
  if (result->>'replayed')::boolean is distinct from true or result->'rooms' <> expected_batch then
    raise exception 'Reordered rooms did not replay';
  end if;

  -- Identity reservation can choose new candidates on retry. The seed and
  -- original room set remain the same even after a later independent batch.
  result := public.create_building_with_rooms(
    property_payload || '{"slug":"unused","code":"unused"}', setup_rooms, actor, actor, setup_key);
  if (result->>'replayed')::boolean is distinct from true or (result->'building'->>'id')::uuid <> property
     or jsonb_array_length(result->'rooms') <> 1
  then
    raise exception 'Building replay changed the original room set or returned a new building';
  end if;

  begin
    perform public.create_building_with_rooms(
      property_payload || '{"address":"Changed address"}', setup_rooms, actor, actor, setup_key);
    raise exception 'Expected changed building payload rejection';
  exception when unique_violation then
    if sqlerrm <> 'BUILDING_SETUP_REQUEST_CONFLICT' then raise; end if;
  end;

  begin
    perform public.create_rooms_batch_idempotent(property, batch_rooms, false, actor, batch_key);
    raise exception 'Expected changed inventory choice rejection';
  exception when unique_violation then
    if sqlerrm <> 'BUILDING_SETUP_REQUEST_CONFLICT' then raise; end if;
  end;

  insert into public.audit_operations (
    idempotency_key, actor_id, building_id, action, entity_type, entity_id, intent_data, status, completed_at
  ) values (
    'building.create:' || legacy_key, actor, property, 'building.create', 'building', property, '{}', 'completed', now()
  );
  begin
    perform public.create_building_with_rooms(property_payload, setup_rooms, actor, actor, legacy_key);
    raise exception 'Expected legacy marker reconciliation';
  exception when unique_violation then
    if sqlerrm <> 'BUILDING_SETUP_REQUEST_CONFLICT' then raise; end if;
  end;

  begin
    perform public.create_rooms_batch_idempotent(property, '[
      {"room_number":"Audit rollback","slug":"audit-rollback","floor":1,"monthly_rent":100,"area":null,"setup_atomic_audit":true}
    ]', true, actor, rollback_key);
    raise exception 'Expected audit insertion to fail';
  exception when raise_exception then
    if sqlerrm <> 'SETUP_AUDIT_FIXTURE_FAILURE' then raise; end if;
  end;
  if exists (select 1 from public.rooms where building_id = property and room_number = 'Audit rollback')
     or exists (select 1 from public.audit_operations where idempotency_key = 'rooms.batch:' || rollback_key)
     or (select count(*) from public.room_inventory_items i join public.rooms r on r.id = i.room_id
         where r.building_id = property) <> 2
  then
    raise exception 'Audit failure did not roll back batch rooms, inventory and marker';
  end if;

  select audit.id into room_audit_id from public.audit_operations op
  join public.audit_events audit on audit.id = op.audit_event_id
  where op.idempotency_key = 'rooms.batch:' || batch_key and audit.action = 'room.bulk_create';
  if room_audit_id is null
     or (select count(*) from public.audit_events where correlation_id = room_audit_id and action = 'room.created') <> 2
     or (select count(*) from public.audit_events where building_id = property and action = 'building.created') <> 1
     or (select count(*) from public.audit_events where building_id = property and action = 'user.assignment_added') <> 1
     or (select count(*) from public.audit_events where building_id = property and action = 'room.bulk_create') <> 2
     or (select count(*) from public.audit_events where building_id = property and action = 'room.created') <> 3
  then
    raise exception 'Missing or duplicated atomic audit history';
  end if;
end;
$$;

rollback;
