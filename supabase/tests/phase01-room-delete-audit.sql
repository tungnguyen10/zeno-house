-- Run only on authorized, isolated staging after the Phase 01 migrations.
-- The fixture and audit rejection trigger both roll back.
begin;

create function pg_temp.reject_delete_audit_fixture()
returns trigger
language plpgsql
as $$
begin
  if new.action in ('room.removed', 'building.removed')
     and new.building_name_snapshot = 'Delete audit rollback fixture' then
    raise exception 'DELETE_AUDIT_FIXTURE_FAILURE';
  end if;
  return new;
end;
$$;

create trigger reject_delete_audit_fixture
before insert on public.audit_events
for each row execute function pg_temp.reject_delete_audit_fixture();

do $$
declare
  actor uuid := gen_random_uuid();
  room_building uuid := gen_random_uuid();
  empty_building uuid := gen_random_uuid();
  rollback_building uuid := gen_random_uuid();
  room_to_remove uuid := gen_random_uuid();
  rollback_room uuid := gen_random_uuid();
  history_room uuid := gen_random_uuid();
  building_operation uuid := gen_random_uuid();
  reason text := 'Duplicate test fixture';
begin
  if has_function_privilege('anon', 'public.delete_room_with_audit(uuid,uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.delete_room_with_audit(uuid,uuid,uuid,text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.delete_room_with_audit(uuid,uuid,uuid,text)', 'EXECUTE') then
    raise exception 'Unexpected room delete RPC grants';
  end if;

  insert into auth.users (id, aud, role, email, raw_app_meta_data)
  values (actor, 'authenticated', 'authenticated', actor || '@example.invalid', '{"role":"owner"}');
  insert into public.buildings (id, name, address, code, slug, is_qa) values
    (room_building, 'Room delete audit fixture', 'Test', 'qa-' || room_building, 'qa-' || room_building, true),
    (empty_building, 'Building delete audit fixture', 'Test', 'qa-' || empty_building, 'qa-' || empty_building, true),
    (rollback_building, 'Delete audit rollback fixture', 'Test', 'qa-' || rollback_building, 'qa-' || rollback_building, true);
  insert into public.rooms (id, building_id, room_number, slug, code, floor, status, monthly_rent, description) values
    (room_to_remove, room_building, '101', '101', 'qa-' || room_to_remove, 1, 'available', 1000, 'Free text excluded from audit'),
    (rollback_room, rollback_building, '102', '102', 'qa-' || rollback_room, 1, 'available', 1000, null),
    (history_room, room_building, '103', '103', 'qa-' || history_room, 1, 'available', 1000, null);
  insert into public.meter_readings (room_id, building_id, meter_type, reading_type, period_year, period_month, reading_date, reading_value)
    values (history_room, room_building, 'water', 'monthly', 2026, 12, '2026-12-01', 10);

  begin
    perform public.delete_room_with_audit(room_to_remove, room_building, null, reason);
    raise exception 'Expected required actor validation';
  exception when invalid_parameter_value then
    if sqlerrm <> 'ROOM_DELETE_ACTOR_AND_REASON_REQUIRED' then raise; end if;
  end;
  begin
    perform public.delete_room_with_audit(room_to_remove, room_building, actor, '  ');
    raise exception 'Expected required reason validation';
  exception when invalid_parameter_value then
    if sqlerrm <> 'ROOM_DELETE_ACTOR_AND_REASON_REQUIRED' then raise; end if;
  end;
  if public.delete_room_with_audit(room_to_remove, empty_building, actor, reason) is distinct from false then
    raise exception 'Expected a different building scope to report not found';
  end if;

  begin
    perform public.delete_room_with_audit(history_room, room_building, actor, reason);
    raise exception 'Expected meter history to block audited hard delete';
  exception when foreign_key_violation then
    if sqlerrm <> 'ROOM_HAS_METER_READINGS' then raise; end if;
  end;
  if not exists (select 1 from public.rooms where id = history_room)
     or exists (select 1 from public.audit_events where entity_id = history_room and action = 'room.removed') then
    raise exception 'History rejection changed the room or appended deletion evidence';
  end if;

  begin
    perform public.delete_room_with_audit(rollback_room, rollback_building, actor, reason);
    raise exception 'Expected rejected room audit insert';
  exception when raise_exception then
    if sqlerrm <> 'DELETE_AUDIT_FIXTURE_FAILURE' then raise; end if;
  end;
  if not exists (select 1 from public.rooms where id = rollback_room)
     or exists (select 1 from public.audit_events where entity_id = rollback_room and action = 'room.removed') then
    raise exception 'Room deletion did not roll back';
  end if;

  -- Keep the building empty for its hard-delete test. Both fixtures roll back.
  delete from public.rooms where id = rollback_room;
  begin
    perform public.delete_building_with_audit(rollback_building, actor, gen_random_uuid());
    raise exception 'Expected rejected building audit insert';
  exception when raise_exception then
    if sqlerrm <> 'DELETE_AUDIT_FIXTURE_FAILURE' then raise; end if;
  end;
  if not exists (select 1 from public.buildings where id = rollback_building)
     or exists (select 1 from public.audit_events where entity_id = rollback_building and action = 'building.removed') then
    raise exception 'Building deletion did not roll back';
  end if;

  if public.delete_room_with_audit(room_to_remove, room_building, actor, reason) is distinct from true then
    raise exception 'Expected room deletion success';
  end if;
  if exists (select 1 from public.rooms where id = room_to_remove) then
    raise exception 'Room remained after successful deletion';
  end if;
  if public.delete_room_with_audit(room_to_remove, room_building, actor, reason) is distinct from false then
    raise exception 'Expected repeat room deletion to report not found';
  end if;
  if (select count(*) from public.audit_events where entity_id = room_to_remove and action = 'room.removed') <> 1
     or not exists (
       select 1 from public.audit_events
       where entity_id = room_to_remove and building_id = room_building and actor_id = actor
         and action = 'room.removed' and entity_type = 'room' and after_data is null
         and building_name_snapshot = 'Room delete audit fixture'
         and building_code_snapshot = 'qa-' || room_building
         and metadata = jsonb_build_object('reason', reason)
         and before_data = jsonb_build_object('id', room_to_remove, 'building_id', room_building,
           'room_number', '101', 'code', 'qa-' || room_to_remove, 'status', 'available')
     ) then
    raise exception 'Room audit scope, snapshot, reason or count is invalid';
  end if;

  if public.delete_building_with_audit(empty_building, actor, building_operation) is distinct from true then
    raise exception 'Expected building deletion success';
  end if;
  if exists (select 1 from public.buildings where id = empty_building) then
    raise exception 'Building remained after successful deletion';
  end if;
  if not exists (
    select 1 from public.audit_events
    where building_id = empty_building and entity_id = empty_building and actor_id = actor
      and action = 'building.removed' and entity_type = 'building' and operation_id = building_operation
      and building_name_snapshot = 'Building delete audit fixture'
  ) then
    raise exception 'Building deletion did not retain durable audit evidence';
  end if;
end;
$$;

rollback;
