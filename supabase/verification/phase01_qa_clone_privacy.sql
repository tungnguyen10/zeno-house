-- Manual read-only target verification. This does not create a clone or repair older QA data.
begin;
set transaction read only;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $verify$
declare
  safe_rpc regprocedure := pg_catalog.to_regprocedure('public.clone_building_for_qa_sanitized(uuid,uuid,text,uuid)');
  legacy_rpc regprocedure := pg_catalog.to_regprocedure('public.clone_building_for_qa(uuid,uuid,text,uuid)');
  definition text;
begin
  if safe_rpc is null then raise exception 'QA_PRIVACY_RPC_MISSING'; end if;
  if pg_catalog.has_function_privilege('anon', safe_rpc, 'execute')
    or pg_catalog.has_function_privilege('authenticated', safe_rpc, 'execute')
    or not pg_catalog.has_function_privilege('service_role', safe_rpc, 'execute') then
    raise exception 'QA_PRIVACY_GRANTS_INVALID';
  end if;
  if legacy_rpc is not null and pg_catalog.has_function_privilege('service_role', legacy_rpc, 'execute') then
    raise exception 'QA_LEGACY_CLONE_STILL_CALLABLE';
  end if;
  if not exists (select 1 from pg_catalog.pg_proc p where p.oid = safe_rpc
      and p.prosecdef and p.proconfig @> array['search_path=""']) then
    raise exception 'QA_PRIVACY_RPC_NOT_HARDENED';
  end if;
  definition := pg_catalog.pg_get_functiondef(safe_rpc);
  if position('building.qa_clone.sanitized:' in definition) = 0
    or position('QA_CLONE_LEGACY_RECONCILIATION_REQUIRED' in definition) = 0
    or position('v_source.owner_phone' in definition) > 0
    or position('invoice.invoice_profile_snapshot' in definition) > 0
    or position('insert into public.building_invoice_profiles' in definition) > 0 then
    raise exception 'QA_PRIVACY_DEFINITION_MISMATCH';
  end if;
  -- Only clones created by the hardened operation namespace are eligible here.
  -- Old clones are intentionally not repaired or certified by this rollout.
  if exists (
    select 1 from public.audit_operations op
    join public.buildings b on b.id = op.entity_id
    where op.idempotency_key like 'building.qa_clone.sanitized:%'
      and (not b.is_qa or b.owner_name is not null or b.owner_phone is not null or b.owner_email is not null)
  ) then raise exception 'QA_PRIVACY_BUILDING_IDENTITY'; end if;
  if exists (
    select 1 from public.audit_operations op
    join public.buildings b on b.id = op.entity_id
    join public.building_contract_profiles p on p.building_id = b.id
    where op.idempotency_key like 'building.qa_clone.sanitized:%'
      and p.updated_at = p.created_at
      and (p.lessor_id_number is not null or p.lessor_date_of_birth is not null
        or p.lessor_permanent_address is not null or p.lessor_phone is not null or p.lessor_email is not null)
  ) then raise exception 'QA_PRIVACY_LESSOR_IDENTITY'; end if;
end;
$verify$;

-- Review legacy QA clones separately, with no private field values in the result.
select count(*) as legacy_qa_clones_requiring_privacy_review
from public.buildings b
where b.is_qa and not exists (
  select 1 from public.audit_operations op where op.entity_id = b.id
  and op.idempotency_key like 'building.qa_clone.sanitized:%'
);
rollback;
