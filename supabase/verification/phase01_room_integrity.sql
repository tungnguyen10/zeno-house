-- Read-only target preflight. Run before applying the migration.
-- Occupied/available/maintenance mismatches are historical ledger issues for
-- review. The migration does not rewrite them. Maintenance/active rooms will
-- also cause their QA clone to fail closed.
select r.id, r.building_id, r.status, count(c.id) as active_contracts
from public.rooms r
left join public.contracts c on c.room_id = r.id and c.status = 'active'
group by r.id, r.building_id, r.status
having count(c.id) > 1
  or (r.status = 'occupied' and count(c.id) = 0)
  or (r.status in ('available', 'maintenance') and count(c.id) > 0)
order by r.building_id, r.id;

-- Capture the deployed function and grants before replacement for rollback.
select pg_get_functiondef(to_regprocedure('public.bulk_master_data_action(text,text,uuid[])'));

-- After applying, all expected trigger rows must be present and enabled.
select c.relname as relation, t.tgname, t.tgenabled, t.tgdeferrable, t.tginitdeferred
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and t.tgname in (
    'rooms_phase01_status', 'rooms_phase01_insert_occupied',
    'rooms_phase01_delete', 'contracts_phase01_room_lock'
  )
order by relation, t.tgname;

-- Only the existing service-role bulk RPC is callable. Trigger functions are
-- internal and cannot be executed directly by browser or service credentials.
with objects(signature, service_role_allowed) as (
  values
    ('public.guard_phase01_room_status()', false),
    ('public.guard_phase01_room_delete()', false),
    ('public.lock_phase01_contract_rooms()', false),
    ('public.bulk_master_data_action(text,text,uuid[])', true)
)
select signature,
  not has_function_privilege('anon', signature, 'EXECUTE') as anon_denied,
  not has_function_privilege('authenticated', signature, 'EXECUTE') as authenticated_denied,
  has_function_privilege('service_role', signature, 'EXECUTE') = service_role_allowed as service_role_correct
from objects;
