-- A hard delete and its domain audit event commit in the same transaction.
begin;

create or replace function public.delete_room_with_audit(
  p_room_id uuid,
  p_building_id uuid,
  p_actor_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_room public.rooms%rowtype;
  v_reason text := btrim(p_reason);
begin
  if p_actor_id is null or v_reason is null or char_length(v_reason) not between 1 and 500 then
    raise exception 'ROOM_DELETE_ACTOR_AND_REASON_REQUIRED' using errcode = '22023';
  end if;

  -- The Phase 01 delete trigger still guards contract and meter history.
  delete from public.rooms
  where id = p_room_id and building_id = p_building_id
  returning * into v_room;
  if not found then return false; end if;

  insert into public.audit_events (
    building_id, building_name_snapshot, building_code_snapshot, actor_id,
    action, entity_type, entity_id, before_data, metadata
  )
  select
    v_room.building_id, b.name, b.code, p_actor_id,
    'room.removed', 'room', v_room.id,
    jsonb_build_object(
      'id', v_room.id,
      'building_id', v_room.building_id,
      'room_number', v_room.room_number,
      'code', v_room.code,
      'status', v_room.status
    ),
    jsonb_build_object('reason', v_reason)
  from public.buildings b
  where b.id = v_room.building_id;

  if not found then
    raise exception 'ROOM_DELETE_AUDIT_SCOPE_MISSING';
  end if;
  return true;
end;
$$;

revoke all on function public.delete_room_with_audit(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.delete_room_with_audit(uuid, uuid, uuid, text)
  to service_role;

commit;
