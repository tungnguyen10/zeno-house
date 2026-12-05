-- Serialize room administration with contract occupancy transitions.
-- Review and apply through the Supabase SQL Editor. No historical data is rewritten.
begin;
set local lock_timeout = '5s';

-- UPDATE already locks the target room. The contract trigger below takes the
-- same lock before making a contract visible or removing active occupancy.
create or replace function public.guard_phase01_room_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  has_active_contract boolean;
begin
  -- An occupied insert is checked at commit, after a same-transaction clone/import
  -- can attach its copied contract. Use the final room state in that case.
  if tg_op = 'INSERT' and not exists (
    select 1 from public.rooms r where r.id = new.id and r.status = 'occupied'
  ) then
    return new;
  end if;

  -- Explicit archive is allowed with a live contract and preserves occupancy history.
  if new.status = 'archived' then
    return new;
  end if;

  select exists (
    select 1 from public.contracts c where c.room_id = new.id and c.status = 'active'
  ) into has_active_contract;

  if new.status in ('available', 'maintenance') and has_active_contract then
    raise exception using errcode = '23514', message = 'ROOM_HAS_ACTIVE_CONTRACTS';
  end if;
  if new.status = 'occupied' and not has_active_contract then
    raise exception using errcode = '23514', message = 'ROOM_ACTIVE_CONTRACT_REQUIRED';
  end if;
  return new;
end;
$$;

create or replace function public.lock_phase01_contract_rooms()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  old_room_id uuid;
  new_room_status text;
begin
  if tg_op = 'UPDATE' then
    if new.room_id is not distinct from old.room_id and new.status is not distinct from old.status then
      return new;
    end if;
    old_room_id := old.room_id;
  end if;

  -- Follow the contract-row then room-row lock order used by checkout/renewal.
  -- A move can affect two rooms. Lock them in one deterministic order.
  perform 1 from public.rooms r
    where r.id in (old_room_id, new.room_id) order by r.id for no key update;

  if new.status = 'active' then
    select r.status into new_room_status from public.rooms r where r.id = new.room_id;
    if new_room_status = 'maintenance' or (
      new_room_status = 'archived' and (
        tg_op <> 'INSERT' or not exists (
          select 1 from public.contracts previous
          where previous.id = new.previous_contract_id
            and previous.room_id = new.room_id and previous.status = 'renewed'
        )
      )
    ) then
      raise exception using errcode = '23514', message = 'ROOM_CONTRACT_UNAVAILABLE';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_phase01_room_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.contracts c where c.room_id = old.id and c.status = 'active') then
    raise exception using errcode = '23503', message = 'ROOM_HAS_ACTIVE_CONTRACTS';
  end if;
  if exists (select 1 from public.meter_readings m where m.room_id = old.id) then
    raise exception using errcode = '23503', message = 'ROOM_HAS_METER_READINGS';
  end if;
  if exists (select 1 from public.contracts c where c.room_id = old.id) then
    -- Includes all issued documents and contract inventory snapshots.
    raise exception using errcode = '23503', message = 'ROOM_HAS_CONTRACT_HISTORY';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_phase01_room_status() from public, anon, authenticated, service_role;
revoke all on function public.lock_phase01_contract_rooms() from public, anon, authenticated, service_role;
revoke all on function public.guard_phase01_room_delete() from public, anon, authenticated, service_role;

drop trigger if exists rooms_phase01_status on public.rooms;
create trigger rooms_phase01_status
  before update of status on public.rooms
  for each row execute function public.guard_phase01_room_status();

drop trigger if exists rooms_phase01_insert_occupied on public.rooms;
create constraint trigger rooms_phase01_insert_occupied
  after insert on public.rooms
  deferrable initially deferred
  for each row when (new.status = 'occupied')
  execute function public.guard_phase01_room_status();

drop trigger if exists contracts_phase01_room_lock on public.contracts;
create trigger contracts_phase01_room_lock
  before insert or update of room_id, status on public.contracts
  for each row execute function public.lock_phase01_contract_rooms();

drop trigger if exists rooms_phase01_delete on public.rooms;
create trigger rooms_phase01_delete
  before delete on public.rooms
  for each row execute function public.guard_phase01_room_delete();

-- Keep the deployed signature and tenant/contract branches. Room rows update
-- individually so one expected occupancy conflict does not roll back other rooms.
create or replace function public.bulk_master_data_action(
  p_entity text,
  p_action text,
  p_ids uuid[]
)
returns table (id uuid, succeeded boolean, reason text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  requested_id uuid;
  failure_reason text;
begin
  if coalesce(array_length(p_ids, 1), 0) = 0 then return; end if;

  if p_entity = 'room' and p_action in ('archive', 'activate', 'set_maintenance') then
    for requested_id in select distinct requested.id from unnest(p_ids) as requested(id) order by requested.id loop
      begin
        update public.rooms r set status = case p_action
          when 'archive' then 'archived'
          when 'activate' then 'available'
          else 'maintenance'
        end where r.id = requested_id;
        return query select requested_id, found, case when not found then 'not_found'::text end;
      exception when check_violation then
        get stacked diagnostics failure_reason = message_text;
        if failure_reason is distinct from 'ROOM_HAS_ACTIVE_CONTRACTS' then
          raise;
        end if;
        return query select requested_id, false, 'has_active_contracts'::text;
      end;
    end loop;
    return;
  end if;

  if p_entity = 'tenant' and p_action in ('archive', 'activate') then
    return query
    with requested as (select unnest(p_ids) as id), updated as (
      update public.tenants t set status = case p_action when 'archive' then 'archived' else 'active' end
      from requested q where t.id = q.id returning t.id
    )
    select q.id, u.id is not null, case when u.id is null then 'not_found' end
    from requested q left join updated u on u.id = q.id;
    return;
  end if;

  if p_entity = 'contract' and p_action = 'terminate' then
    return query
    with requested as (select unnest(p_ids) as id), updated as (
      update public.contracts c set status = 'terminated'
      from requested q where c.id = q.id returning c.id
    )
    select q.id, u.id is not null, case when u.id is null then 'not_found' end
    from requested q left join updated u on u.id = q.id;
    return;
  end if;

  raise exception using errcode = '22023', message = 'Unsupported bulk entity/action';
end;
$$;

revoke all on function public.bulk_master_data_action(text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.bulk_master_data_action(text, text, uuid[]) to service_role;

notify pgrst, 'reload schema';

commit;
