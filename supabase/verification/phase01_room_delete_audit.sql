-- Read-only catalog verification after the additive migration.
-- Both RPCs must resolve and only the service role may execute them.
with objects(signature) as (
  values
    ('public.delete_room_with_audit(uuid,uuid,uuid,text)'),
    ('public.delete_building_with_audit(uuid,uuid,uuid)')
)
select o.signature,
  p.oid is not null as installed,
  not p.prosecdef as security_invoker,
  not has_function_privilege('anon', p.oid, 'EXECUTE') as anon_denied,
  not has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_denied,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_allowed
from objects o
left join pg_proc p on p.oid = to_regprocedure(o.signature);

select t.tgenabled as room_delete_guard_enabled
from pg_trigger t
where t.tgrelid = 'public.rooms'::regclass
  and t.tgname = 'rooms_phase01_delete';
