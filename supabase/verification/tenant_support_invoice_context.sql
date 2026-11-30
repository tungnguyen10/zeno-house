-- Run as postgres after 20261127090000, 20261127091000 and 20261130090000.
-- Fictional fixture rows are rolled back. Requires one existing auth.users actor;
-- never creates or changes Auth accounts. Service authorization is tested separately.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create temporary table support_invoice_fixture on commit drop as
select gen_random_uuid() as building_a, gen_random_uuid() as building_b,
  gen_random_uuid() as room_a, gen_random_uuid() as room_b,
  gen_random_uuid() as tenant_id, gen_random_uuid() as roommate_id,
  gen_random_uuid() as contract_a, gen_random_uuid() as contract_b,
  gen_random_uuid() as period_id, gen_random_uuid() as invoice_id,
  gen_random_uuid() as linked_request, gen_random_uuid() as roommate_request,
  gen_random_uuid() as generic_request,
  (select id from auth.users order by created_at, id limit 1) as actor_id;
grant select on support_invoice_fixture to service_role, authenticated;

do $$
declare v_role text; v_table text; v_signature text;
begin
  if (select actor_id from support_invoice_fixture) is null then raise exception 'VERIFY_ACTOR_REQUIRED'; end if;
  foreach v_role in array array['anon', 'authenticated'] loop
    foreach v_table in array array['contracts', 'contract_occupants', 'invoices'] loop
      if pg_catalog.has_any_column_privilege(v_role, 'public.' || v_table, 'SELECT') then
        raise exception 'VERIFY_PRIVATE_READ_GRANTS_RESTORED'; end if;
    end loop;
    if pg_catalog.has_any_column_privilege(v_role, 'public.support_requests', 'INSERT')
      or pg_catalog.has_any_column_privilege(v_role, 'public.support_requests', 'UPDATE')
      or pg_catalog.has_table_privilege(v_role, 'public.support_requests', 'DELETE') then
      raise exception 'VERIFY_BROWSER_REQUEST_WRITES_NOT_REVOKED'; end if;
  end loop;
  foreach v_signature in array array[
    'public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)',
    'public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)',
    'public.validate_support_request_invoice_context()'
  ] loop
    if to_regprocedure(v_signature) is null then raise exception 'VERIFY_SUPPORT_FUNCTION_MISSING'; end if;
    if pg_catalog.has_function_privilege('authenticated', v_signature, 'EXECUTE')
      or pg_catalog.has_function_privilege('anon', v_signature, 'EXECUTE')
      or not pg_catalog.has_function_privilege('service_role', v_signature, 'EXECUTE') then
      raise exception 'VERIFY_SUPPORT_FUNCTION_ACL_INVALID'; end if;
  end loop;
  if not pg_catalog.has_table_privilege('service_role', 'public.support_requests', 'INSERT')
    or not (select relrowsecurity from pg_catalog.pg_class where oid='public.support_requests'::regclass) then
    raise exception 'VERIFY_SUPPORT_SERVER_OR_RLS_INVALID'; end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid='public.support_requests'::regclass
    and conname='support_requests_invoice_id_fkey' and contype='f' and confrelid='public.invoices'::regclass) then
    raise exception 'VERIFY_SUPPORT_INVOICE_FK_MISSING'; end if;
end;
$$;

insert into public.buildings(id,code,slug,name,address)
select building_a,'invoice-qa-'||building_a,'invoice-qa-'||building_a,'Invoice fixture A','Verification only' from support_invoice_fixture
union all select building_b,'invoice-qa-'||building_b,'invoice-qa-'||building_b,'Invoice fixture B','Verification only' from support_invoice_fixture;
insert into public.rooms(id,building_id,room_number,code,slug)
select room_a,building_a,'QA-A','invoice-qa-'||room_a,'invoice-qa-'||room_a from support_invoice_fixture
union all select room_b,building_b,'QA-B','invoice-qa-'||room_b,'invoice-qa-'||room_b from support_invoice_fixture;
insert into public.tenants(id,code,full_name,phone,notes)
select tenant_id,'invoice-qa-'||tenant_id,'Fictional moved tenant','+999'||lpad((floor(random()*100000000000))::bigint::text,11,'0'),'UNCHANGED_PROFILE_FIXTURE' from support_invoice_fixture
union all select roommate_id,'invoice-qa-'||roommate_id,'Fictional roommate','+999'||lpad((floor(random()*100000000000))::bigint::text,11,'0'),'UNCHANGED_PROFILE_FIXTURE' from support_invoice_fixture;
insert into public.contracts(id,contract_code,building_id,room_id,tenant_id,start_date,end_date,monthly_rent,status)
select contract_a,'invoice-qa-'||contract_a,building_a,room_a,tenant_id,current_date-60,current_date-30,1000,'terminated' from support_invoice_fixture
union all select contract_b,'invoice-qa-'||contract_b,building_b,room_b,tenant_id,current_date-1,current_date+30,1000,'active' from support_invoice_fixture;
insert into public.billing_periods(id,building_id,period_year,period_month,status)
select period_id,building_a,2026,10,'collecting' from support_invoice_fixture;
insert into public.invoices(id,invoice_code,billing_period_id,contract_id,room_id,tenant_id,status,subtotal_amount,total_amount,paid_amount,balance_amount,issued_at)
select invoice_id,'invoice-qa-'||invoice_id,period_id,contract_a,room_a,tenant_id,'issued',1000,1000,0,1000,now() from support_invoice_fixture;

set local role service_role;
insert into public.support_requests(id,tenant_id,building_id,contract_id,invoice_id,title,description)
select linked_request,tenant_id,building_a,contract_a,invoice_id,'Historical reconciliation','PRIVATE_INVOICE_REQUEST_FIXTURE' from support_invoice_fixture;
-- The schema must not confuse the roommate author with the invoice primary tenant.
insert into public.support_requests(id,tenant_id,building_id,contract_id,invoice_id,title,description)
select roommate_request,roommate_id,building_a,contract_a,invoice_id,'Roommate report','PRIVATE_ROOMMATE_REQUEST_FIXTURE' from support_invoice_fixture;
-- Old application instances still omit invoice_id for generic support.
insert into public.support_requests(id,tenant_id,building_id,contract_id,title,description)
select generic_request,tenant_id,building_b,contract_b,'Generic support','PRIVATE_GENERIC_REQUEST_FIXTURE' from support_invoice_fixture;

do $$
declare f record; old_version timestamptz; changed jsonb;
begin
  select * into f from support_invoice_fixture;
  if (select invoice_id from public.support_requests where id=f.generic_request) is not null then
    raise exception 'VERIFY_GENERIC_REQUEST_LINKED'; end if;
  begin
    insert into public.support_requests(tenant_id,building_id,contract_id,invoice_id,title,description)
    values(f.tenant_id,f.building_b,f.contract_b,f.invoice_id,'Wrong destination','Rejected fixture');
    raise exception 'VERIFY_CROSS_BUILDING_INVOICE_ACCEPTED';
  exception when check_violation then
    if sqlerrm <> 'SUPPORT_REQUEST_INVOICE_CONTEXT_INVALID' then raise; end if;
  end;
  begin
    update public.support_requests set invoice_id=null where id=f.linked_request;
    raise exception 'VERIFY_INVOICE_CONTEXT_DETACHED';
  exception when check_violation then
    if sqlerrm <> 'SUPPORT_REQUEST_INVOICE_CONTEXT_IMMUTABLE' then raise; end if;
  end;
  begin
    update public.support_requests set invoice_id=f.invoice_id,building_id=f.building_a,contract_id=f.contract_a where id=f.generic_request;
    raise exception 'VERIFY_LEGACY_REQUEST_BACKFILLED';
  exception when check_violation then
    if sqlerrm <> 'SUPPORT_REQUEST_INVOICE_CONTEXT_IMMUTABLE' then raise; end if;
  end;
  select updated_at into old_version from public.support_requests where id=f.linked_request;
  changed := public.update_tenant_support_request_status_with_audit(f.linked_request,'new','in_progress',f.actor_id,old_version,'PUBLIC_INVOICE_REPLY_FIXTURE');
  if changed->>'invoice_id' <> f.invoice_id::text or changed->>'public_response' <> 'PUBLIC_INVOICE_REPLY_FIXTURE' then
    raise exception 'VERIFY_LINKED_REPLY_CHANGED_CONTEXT'; end if;
  changed := public.update_tenant_support_request_status_with_audit(f.linked_request,'in_progress','resolved',f.actor_id);
  if changed->>'invoice_id' <> f.invoice_id::text or changed->>'public_response' <> 'PUBLIC_INVOICE_REPLY_FIXTURE' then
    raise exception 'VERIFY_LEGACY_RPC_CHANGED_CONTEXT'; end if;
  if exists(select 1 from public.invoices where id=f.invoice_id and (status <> 'issued' or balance_amount <> 1000 or paid_amount <> 0)) then
    raise exception 'VERIFY_INVOICE_FINANCES_CHANGED'; end if;
  if (select notes from public.tenants where id=f.tenant_id) <> 'UNCHANGED_PROFILE_FIXTURE' then
    raise exception 'VERIFY_PROFILE_CHANGED'; end if;
end;
$$;
reset role;

set local role authenticated;
do $$
declare f record;
begin
  select * into f from support_invoice_fixture;
  begin
    insert into public.support_requests(tenant_id,building_id,contract_id,invoice_id,title,description)
    values(f.tenant_id,f.building_a,f.contract_a,f.invoice_id,'Direct browser insert','Must be denied');
    raise exception 'VERIFY_DIRECT_INVOICE_REQUEST_ACCEPTED';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
set constraints all immediate;
select true as tenant_support_invoice_context_verified;
rollback;
