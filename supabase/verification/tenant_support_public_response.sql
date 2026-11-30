-- Run as postgres after 20261127090000 and 20261127091000. Creates fictional
-- business rows in a rolled-back transaction; requires one existing Auth actor.
-- This file is a deployment gate, not evidence that cloud checks have run.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create temporary table support_reply_fixture on commit drop as
select gen_random_uuid() as building_id, gen_random_uuid() as room_id,
  gen_random_uuid() as tenant_id, gen_random_uuid() as contract_id,
  gen_random_uuid() as request_id, gen_random_uuid() as rejected_actor_id,
  null::text as audit_actor_fk_name,
  (select id from auth.users order by created_at, id limit 1) as actor_id;
grant select on support_reply_fixture to service_role;

do $$
declare v_actor_fk_names text[];
begin
  if (select actor_id from support_reply_fixture) is null then raise exception 'VERIFY_ACTOR_REQUIRED'; end if;
  if exists (select 1 from auth.users where id = (select rejected_actor_id from support_reply_fixture)) then
    raise exception 'VERIFY_REJECTED_ACTOR_MUST_NOT_EXIST';
  end if;
  -- Fail at the real audit INSERT using its existing immediate actor FK. This
  -- avoids installing a trigger/DDL lock on the live audit table for testing.
  select pg_catalog.array_agg(fk.conname::text order by fk.conname)
    into v_actor_fk_names
  from pg_catalog.pg_constraint fk
  join pg_catalog.pg_attribute source_column
    on source_column.attrelid = fk.conrelid and source_column.attname = 'actor_id'
      and not source_column.attisdropped
  join pg_catalog.pg_attribute target_column
    on target_column.attrelid = fk.confrelid and target_column.attname = 'id'
      and not target_column.attisdropped
  where fk.conrelid = 'public.audit_events'::regclass
    and fk.confrelid = 'auth.users'::regclass and fk.contype = 'f'
    and fk.conkey = array[source_column.attnum]::smallint[]
    and fk.confkey = array[target_column.attnum]::smallint[]
    and fk.convalidated and not fk.condeferrable and not fk.condeferred;
  if coalesce(pg_catalog.cardinality(v_actor_fk_names), 0) <> 1 then
    raise exception 'VERIFY_IMMEDIATE_AUDIT_ACTOR_FK_REQUIRED';
  end if;
  update support_reply_fixture set audit_actor_fk_name = v_actor_fk_names[1];
  if pg_catalog.has_any_column_privilege('authenticated','public.support_requests','INSERT')
    or pg_catalog.has_any_column_privilege('authenticated','public.support_requests','UPDATE')
    or pg_catalog.has_table_privilege('authenticated','public.support_requests','DELETE') then
    raise exception 'VERIFY_BROWSER_REQUEST_WRITES_NOT_REVOKED';
  end if;
  if pg_catalog.has_function_privilege('authenticated','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)','EXECUTE')
    or not pg_catalog.has_function_privilege('service_role','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)','EXECUTE') then
    raise exception 'VERIFY_REPLY_RPC_ACL_INVALID';
  end if;
  if to_regprocedure('public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)') is null then
    raise exception 'VERIFY_ROLLOUT_STATUS_RPC_MISSING';
  end if;
  if pg_catalog.has_function_privilege('authenticated','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)','EXECUTE')
    or not pg_catalog.has_function_privilege('service_role','public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)','EXECUTE') then
    raise exception 'VERIFY_ROLLOUT_STATUS_RPC_ACL_INVALID';
  end if;
end;
$$;

insert into public.buildings(id,code,slug,name,address)
select building_id,'reply-'||building_id,'reply-'||building_id,'Support reply fixture','Verification only' from support_reply_fixture;
insert into public.rooms(id,building_id,room_number,code,slug)
select room_id,building_id,'QA','reply-'||room_id,'reply-'||room_id from support_reply_fixture;
insert into public.tenants(id,code,full_name,phone,notes)
select tenant_id,'reply-'||tenant_id,'Fictional support tenant','+999'||lpad((floor(random()*100000000000))::bigint::text,11,'0'),'UNCHANGED_PROFILE_FIXTURE' from support_reply_fixture;
insert into public.contracts(id,contract_code,building_id,room_id,tenant_id,start_date,end_date,monthly_rent,status)
select contract_id,'reply-'||contract_id,building_id,room_id,tenant_id,current_date-1,current_date+30,1000,'active' from support_reply_fixture;
insert into public.support_requests(id,tenant_id,building_id,contract_id,title,description)
select request_id,tenant_id,building_id,contract_id,'Fictional support request','PRIVATE_REQUEST_FIXTURE' from support_reply_fixture;

set local role service_role;
do $$
declare f record; old_version timestamptz; changed jsonb; reply_version timestamptz; before_count integer;
begin
  select * into f from support_reply_fixture;
  select updated_at into old_version from public.support_requests where id=f.request_id;
  changed := public.update_tenant_support_request_status_with_audit(f.request_id,'new','in_progress',f.actor_id,old_version,'PRIVATE_REPLY_FIXTURE');
  if changed->>'public_response' <> 'PRIVATE_REPLY_FIXTURE' or changed->>'responded_at' is null then raise exception 'VERIFY_REPLY_MISSING'; end if;
  reply_version := (changed->>'updated_at')::timestamptz;
  if reply_version <= old_version then raise exception 'VERIFY_VERSION_NOT_ADVANCED'; end if;
  select count(*) into before_count from public.audit_events where entity_id=f.request_id;
  perform public.update_tenant_support_request_status_with_audit(f.request_id,'new','in_progress',f.actor_id,old_version,'PRIVATE_REPLY_FIXTURE');
  if (select count(*) from public.audit_events where entity_id=f.request_id) <> before_count then raise exception 'VERIFY_RETRY_DUPLICATED_AUDIT'; end if;
  begin
    perform public.update_tenant_support_request_status_with_audit(f.request_id,'in_progress','in_progress',f.actor_id,old_version,'STALE_REPLY_FIXTURE');
    raise exception 'VERIFY_STALE_REPLY_OVERWROTE';
  exception when raise_exception then if sqlerrm <> 'SUPPORT_REQUEST_STATUS_STALE' then raise; end if; end;
  changed := public.update_tenant_support_request_status_with_audit(f.request_id,'in_progress','in_progress',f.actor_id,reply_version,'UPDATED_PRIVATE_REPLY_FIXTURE');
  if changed->>'public_response' <> 'UPDATED_PRIVATE_REPLY_FIXTURE' then raise exception 'VERIFY_REPLY_ONLY_UPDATE_FAILED'; end if;
  if (changed->>'updated_at')::timestamptz <= reply_version then raise exception 'VERIFY_REPLY_ONLY_VERSION_UNCHANGED'; end if;
  if exists(select 1 from public.audit_events where entity_id=f.request_id
    and (coalesce(before_data::text,'')||coalesce(after_data::text,'')||coalesce(metadata::text,'')) like '%PRIVATE_%') then
    raise exception 'VERIFY_PRIVATE_TEXT_IN_AUDIT'; end if;
  if (select notes from public.tenants where id=f.tenant_id) <> 'UNCHANGED_PROFILE_FIXTURE' then raise exception 'VERIFY_PROFILE_CHANGED'; end if;
  changed := public.update_tenant_support_request_status_with_audit(f.request_id,'in_progress','resolved',f.actor_id);
  if changed->>'status' <> 'resolved' or changed->>'public_response' <> 'UPDATED_PRIVATE_REPLY_FIXTURE' then
    raise exception 'VERIFY_ROLLOUT_STATUS_RPC_CHANGED_REPLY'; end if;
end;
$$;
reset role;

set local role service_role;
do $$
declare
  f record;
  original public.support_requests%rowtype;
  audit_count bigint;
  failed_constraint text;
  failed_table text;
  failed_schema text;
begin
  select * into f from support_reply_fixture;
  select * into original from public.support_requests where id=f.request_id;
  select count(*) into audit_count from public.audit_events where entity_id=f.request_id;
  begin
    perform public.update_tenant_support_request_status_with_audit(f.request_id,'resolved','in_progress',f.rejected_actor_id,original.updated_at,'FAILED_REPLY_FIXTURE');
    raise exception 'VERIFY_AUDIT_FAILURE_IGNORED';
  exception when foreign_key_violation then
    get stacked diagnostics failed_constraint = constraint_name,
      failed_table = table_name, failed_schema = schema_name;
    if failed_constraint is distinct from f.audit_actor_fk_name
      or failed_table is distinct from 'audit_events'
      or failed_schema is distinct from 'public' then
      raise;
    end if;
  end;
  if not exists(select 1 from public.support_requests request where id=f.request_id
    and pg_catalog.to_jsonb(request) = pg_catalog.to_jsonb(original)) then
    raise exception 'VERIFY_REPLY_AUDIT_NOT_ATOMIC'; end if;
  if (select count(*) from public.audit_events where entity_id=f.request_id) <> audit_count then
    raise exception 'VERIFY_FAILED_REPLY_LEFT_AUDIT';
  end if;
end;
$$;
reset role;
set constraints all immediate;
select true as tenant_support_public_response_verified;
rollback;
