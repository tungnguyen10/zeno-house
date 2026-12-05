-- Run only on an explicitly authorized isolated staging database after migration.
-- Every fixture belongs to a fresh QA building and the transaction rolls back.
begin;

do $$
declare
  fixture_building uuid := gen_random_uuid();
  occupied_room uuid := gen_random_uuid();
  archived_room uuid := gen_random_uuid();
  history_room uuid := gen_random_uuid();
  meter_room uuid := gen_random_uuid();
  vacant_room uuid := gen_random_uuid();
  missing_room uuid := gen_random_uuid();
  tenant uuid := gen_random_uuid();
  active_contract uuid := gen_random_uuid();
  history_contract uuid := gen_random_uuid();
  results jsonb;
begin
  insert into public.buildings (id, name, address, code, slug, is_qa)
    values (fixture_building, 'Room integrity fixture', 'Test', 'qa-' || fixture_building, 'qa-' || fixture_building, true);
  insert into public.rooms (id, building_id, room_number, slug, code, floor, status, monthly_rent) values
    (occupied_room, fixture_building, '101', '101', 'qa-' || occupied_room, 1, 'occupied', 1000),
    (archived_room, fixture_building, '102', '102', 'qa-' || archived_room, 1, 'archived', 1000),
    (history_room, fixture_building, '103', '103', 'qa-' || history_room, 1, 'available', 1000),
    (meter_room, fixture_building, '104', '104', 'qa-' || meter_room, 1, 'available', 1000),
    (vacant_room, fixture_building, '105', '105', 'qa-' || vacant_room, 1, 'available', 1000);
  insert into public.tenants (id, code, full_name, phone) values
    (tenant, 'fixture-' || tenant, 'Test Tenant', '09' || lpad(floor(random() * 100000000)::text, 8, '0'));
  insert into public.contracts (id, contract_code, room_id, building_id, tenant_id, start_date, end_date, monthly_rent, status) values
    (history_contract, 'fixture-' || history_contract, history_room, fixture_building, tenant, '2025-01-01', '2025-12-31', 1000, 'expired'),
    (active_contract, 'fixture-' || active_contract, occupied_room, fixture_building, tenant, '2026-01-01', '2026-12-31', 1000, 'active');
  insert into public.meter_readings (room_id, building_id, meter_type, reading_type, period_year, period_month, reading_date, reading_value)
    values (meter_room, fixture_building, 'water', 'monthly', 2026, 12, '2026-12-01', 10);

  -- The deferred check accepts an occupied insert whose contract arrived later.
  set constraints public.rooms_phase01_insert_occupied immediate;
  begin
    update public.rooms set status = 'occupied' where id = vacant_room;
    raise exception 'Expected occupied-without-contract update rejection';
  exception when check_violation then
    if sqlerrm <> 'ROOM_ACTIVE_CONTRACT_REQUIRED' then raise; end if;
  end;

  begin
    insert into public.rooms (building_id, room_number, slug, code, floor, status, monthly_rent)
      values (fixture_building, '106', '106', 'qa-' || missing_room, 1, 'occupied', 1000);
    raise exception 'Expected occupied-without-contract insert rejection';
  exception when check_violation then
    if sqlerrm <> 'ROOM_ACTIVE_CONTRACT_REQUIRED' then raise; end if;
  end;

  begin
    update public.rooms set status = 'available' where id = occupied_room;
    raise exception 'Expected active contract release rejection';
  exception when check_violation then
    if sqlerrm <> 'ROOM_HAS_ACTIVE_CONTRACTS' then raise; end if;
  end;

  select jsonb_object_agg(r.id::text, coalesce(r.reason, 'succeeded')) into results
  from public.bulk_master_data_action('room', 'set_maintenance', array[occupied_room, vacant_room, missing_room]) r;
  if results is distinct from jsonb_build_object(
    occupied_room::text, 'has_active_contracts', vacant_room::text, 'succeeded', missing_room::text, 'not_found'
  ) then
    raise exception 'Unexpected mixed bulk outcome: %', results;
  end if;

  update public.rooms set status = 'archived' where id = occupied_room;
  if (select status from public.contracts where id = active_contract) <> 'active' then
    raise exception 'Explicit archive changed contract status';
  end if;
  begin
    update public.contracts set room_id = archived_room where id = active_contract;
    raise exception 'Expected archived room admission rejection';
  exception when check_violation then
    if sqlerrm <> 'ROOM_CONTRACT_UNAVAILABLE' then raise; end if;
  end;
  begin
    update public.contracts set room_id = vacant_room where id = active_contract;
    raise exception 'Expected maintenance room admission rejection';
  exception when check_violation then
    if sqlerrm <> 'ROOM_CONTRACT_UNAVAILABLE' then raise; end if;
  end;

  begin
    delete from public.rooms where id = occupied_room;
    raise exception 'Expected active contract history to block hard delete';
  exception when foreign_key_violation then
    if sqlerrm <> 'ROOM_HAS_ACTIVE_CONTRACTS' then raise; end if;
  end;
  begin
    delete from public.rooms where id = history_room;
    raise exception 'Expected historical contract to block hard delete';
  exception when foreign_key_violation then
    if sqlerrm <> 'ROOM_HAS_CONTRACT_HISTORY' then raise; end if;
  end;
  begin
    delete from public.rooms where id = meter_room;
    raise exception 'Expected meter readings to block hard delete';
  exception when foreign_key_violation then
    if sqlerrm <> 'ROOM_HAS_METER_READINGS' then raise; end if;
  end;
  delete from public.rooms where id = vacant_room;

  if (select count(*) from public.contracts where id in (active_contract, history_contract)) <> 2
    or not exists (select 1 from public.meter_readings where room_id = meter_room)
    or exists (select 1 from public.rooms where id = vacant_room)
  then
    raise exception 'Hard delete modified protected history or failed to remove a vacant room';
  end if;
end;
$$;

rollback;

-- Additional staging concurrency check, using an approved disposable fixture
-- with a committed available room and unused tenant in the same QA building:
-- 1. Session A begins a transaction and sets the room to maintenance. Hold it open.
-- 2. Session B begins in READ COMMITTED and attempts a new active contract
--    on that room. It must wait. Commit A. B raises ROOM_CONTRACT_UNAVAILABLE.
-- 3. Roll back B. Restore the fixture room to available.
-- 4. Session A begins, inserts the active contract, updates room to occupied,
--    and holds the transaction. Session B attempts activation to available
--    and must wait. Commit A. B raises ROOM_HAS_ACTIVE_CONTRACTS.
-- 5. Roll back B. Run contract-return-occupancy.sql for return + successor
--    rollback assertions, and clean up the disposable staging fixture.
