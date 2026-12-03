-- Read-only production preflight, after a separately authorized review.
-- Save these current definitions and grants before replacing the functions.
with functions(signature) as (
  values
    ('public.create_building_with_rooms(jsonb,jsonb,uuid,uuid,uuid)'),
    ('public.create_rooms_batch_idempotent(uuid,jsonb,boolean,uuid,uuid)')
)
select signature, pg_get_functiondef(to_regprocedure(signature)) as definition,
  not has_function_privilege('anon', signature, 'EXECUTE') as anon_denied,
  not has_function_privilege('authenticated', signature, 'EXECUTE') as authenticated_denied,
  has_function_privilege('service_role', signature, 'EXECUTE') as service_role_allowed
from functions;

-- Assess the compatibility window without exporting payloads or actor IDs.
-- Older completed requests require explicit reconciliation on a retry.
select action, count(*) as legacy_count,
  count(*) filter (where completed_at >= now() - interval '1 day') as recent_legacy_count
from public.audit_operations
where status = 'completed' and action in ('building.create', 'rooms.batch_create')
  and not (intent_data ? 'fingerprint')
group by action;

-- After applying the migration, rerun the signatures/grants check above.
-- Once the matching app is deployed, each newly opted-in operation must have
-- a completed marker and the matching primary history event.
-- Aggregate only; rows from the old app during rollout can lack audit_event_id.
select operation.action, count(*) as fingerprinted,
  count(*) filter (where audit.id is not null and audit.operation_id = operation.id) as atomically_audited
from public.audit_operations operation
left join public.audit_events audit on audit.id = operation.audit_event_id
where operation.status = 'completed'
  and operation.action in ('building.create', 'rooms.batch_create')
  and operation.intent_data ? 'fingerprint'
group by operation.action;

-- Runtime/rollback verification is in supabase/tests/phase01-setup-retry-integrity.sql.
-- Run that only in an approved isolated staging database. Use two staging
-- sessions to send the same key concurrently and repeat with changed intent.
-- The first request commits once. The identical request replays; the changed
-- request raises BUILDING_SETUP_REQUEST_CONFLICT. Verify PostgREST calls and
-- source-app fallback via the deployed version, not by altering generated types.
