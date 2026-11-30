-- Read-only verification for 20261202090000_tenant_push_subscriptions.sql.
-- Run in the Supabase SQL editor after applying the migration. Every check raises on failure.
-- Behavioral checks seed isolated rows (fresh ids) inside this transaction and roll everything back.
begin;
set local statement_timeout = '60s';

do $verify$
declare
  v_table text;
  v_column text;
begin
  -- Tables, RLS without policies, and no browser-role privileges.
  foreach v_table in array array['tenant_push_subscriptions', 'tenant_push_deliveries'] loop
    if not exists (
      select 1 from pg_catalog.pg_class c
       where c.oid = pg_catalog.to_regclass('public.' || v_table) and c.relrowsecurity
    ) then
      raise exception 'TENANT_PUSH_RLS_MISSING table=%', v_table;
    end if;
    if exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = v_table) then
      raise exception 'TENANT_PUSH_UNEXPECTED_POLICY table=%', v_table;
    end if;
    if pg_catalog.has_table_privilege('anon', 'public.' || v_table, 'select, insert, update, delete')
      or pg_catalog.has_table_privilege('authenticated', 'public.' || v_table, 'select, insert, update, delete') then
      raise exception 'TENANT_PUSH_BROWSER_PRIVILEGE table=%', v_table;
    end if;
    if not pg_catalog.has_table_privilege('service_role', 'public.' || v_table, 'select, insert, update, delete') then
      raise exception 'TENANT_PUSH_SERVICE_ROLE_PRIVILEGE table=%', v_table;
    end if;
  end loop;

  -- Columns consumed verbatim by the dispatcher (N6).
  foreach v_column in array array['binding_version', 'eligible_from', 'status', 'disabled_reason', 'last_success_at'] loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'tenant_push_subscriptions' and column_name = v_column
    ) then
      raise exception 'TENANT_PUSH_SUBSCRIPTION_COLUMN_MISSING column=%', v_column;
    end if;
  end loop;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'tenant_notifications'
       and column_name = 'push_fanout_state' and is_nullable = 'NO' and column_default like '''pending''%'
  ) or not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'tenant_notifications' and column_name = 'push_fanout_checkpoint'
  ) then
    raise exception 'TENANT_PUSH_FANOUT_COLUMNS_MISSING';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'building_tenant_notification_settings'
       and column_name = 'push_enabled' and is_nullable = 'NO' and column_default = 'false'
  ) then
    raise exception 'TENANT_PUSH_BUILDING_FLAG_MISSING';
  end if;

  if exists (select 1 from public.building_tenant_notification_settings where push_enabled) then
    raise notice 'TENANT_PUSH_ENABLED_BUILDINGS present (expected only for pilot buildings)';
  end if;

  if pg_catalog.to_regprocedure('public.purge_expired_tenant_push_deliveries(integer, integer)') is null
    or pg_catalog.has_function_privilege('anon', 'public.purge_expired_tenant_push_deliveries(integer, integer)', 'execute')
    or pg_catalog.has_function_privilege('authenticated', 'public.purge_expired_tenant_push_deliveries(integer, integer)', 'execute')
    or not pg_catalog.has_function_privilege('service_role', 'public.purge_expired_tenant_push_deliveries(integer, integer)', 'execute') then
    raise exception 'TENANT_PUSH_PURGE_PRIVILEGES';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.tenant_push_subscriptions'::regclass
       and t.tgname = 'tenant_push_subscriptions_stamp_eligibility'
       and not t.tgisinternal
  ) then
    raise exception 'TENANT_PUSH_ELIGIBILITY_TRIGGER_MISSING';
  end if;

  if not exists (
    select 1 from cron.job j
     where j.jobname = 'tenant-push-deliveries-retention'
       and j.schedule = '45 19 * * *'
       and j.command not ilike '%http%'
  ) then
    raise exception 'TENANT_PUSH_RETENTION_JOB_MISSING';
  end if;
end;
$verify$;

do $verify$
declare
  v_suffix text := pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_phone_seed text := pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 10000))::integer::text, 4, '0');
  v_building uuid := gen_random_uuid();
  v_tenant uuid := gen_random_uuid();
  v_auth_a uuid := gen_random_uuid();
  v_auth_b uuid := gen_random_uuid();
  v_notification uuid := gen_random_uuid();
  v_recipient uuid := gen_random_uuid();
  v_subscription uuid;
  v_version integer;
  v_eligible timestamptz;
  v_state text;
  v_count integer;
begin
  insert into public.buildings (id, name, code, slug, address) values
    (v_building, 'Push check ' || v_suffix, 'TPS' || v_suffix, 'tps-' || v_suffix, 'Verification fixture');
  insert into public.tenants (id, code, full_name, phone) values
    (v_tenant, 'TP-' || v_suffix, 'Push verification tenant', '0197' || v_phone_seed || '001');
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (v_auth_a, 'authenticated', 'authenticated', 'tpa-' || v_suffix || '@verification.invalid', '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
    (v_auth_b, 'authenticated', 'authenticated', 'tpb-' || v_suffix || '@verification.invalid', '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

  -- eligible_from is stamped by the database, never taken from the caller.
  insert into public.tenant_push_subscriptions (auth_user_id, tenant_id, endpoint, p256dh, auth_secret, eligible_from)
  values (v_auth_a, v_tenant, 'https://fcm.googleapis.com/fcm/send/verify-' || v_suffix, 'p', 'a', '2000-01-01T00:00:00Z')
  returning id, binding_version, eligible_from into v_subscription, v_version, v_eligible;
  if v_version <> 1 or v_eligible <> pg_catalog.now() then
    raise exception 'TENANT_PUSH_INSERT_BINDING version=% eligible_from=%', v_version, v_eligible;
  end if;

  update public.tenant_push_subscriptions set p256dh = 'p2', eligible_from = '2000-01-01T00:00:00Z'
   where id = v_subscription
  returning eligible_from into v_eligible;
  if v_eligible <> pg_catalog.now() then
    raise exception 'TENANT_PUSH_ELIGIBLE_FROM_WRITABLE eligible_from=%', v_eligible;
  end if;

  -- Rebind to another account: new version, re-stamped eligibility.
  update public.tenant_push_subscriptions
     set auth_user_id = v_auth_b, binding_version = binding_version + 1, eligible_from = '2000-01-01T00:00:00Z'
   where id = v_subscription
  returning binding_version, eligible_from into v_version, v_eligible;
  if v_version <> 2 or v_eligible <> pg_catalog.now() then
    raise exception 'TENANT_PUSH_REBIND version=% eligible_from=%', v_version, v_eligible;
  end if;

  begin
    insert into public.tenant_push_subscriptions (auth_user_id, tenant_id, endpoint, p256dh, auth_secret)
    values (v_auth_a, v_tenant, 'https://fcm.googleapis.com/fcm/send/verify-' || v_suffix, 'p', 'a');
    raise exception 'TENANT_PUSH_ENDPOINT_NOT_UNIQUE';
  exception when unique_violation then
    null;
  end;

  begin
    update public.tenant_push_subscriptions set status = 'gone' where id = v_subscription;
    raise exception 'TENANT_PUSH_STATUS_UNCHECKED';
  exception when check_violation then
    null;
  end;

  -- New events default to pending fan-out; deliveries are unique per binding version.
  insert into public.tenant_notifications (id, building_id, kind, invoice_id)
  select v_notification, v_building, 'invoice.issued', invoice.id
    from public.invoices invoice
   where not exists (select 1 from public.tenant_notifications existing where existing.invoice_id = invoice.id)
   limit 1;
  if not found then
    raise notice 'TENANT_PUSH_DELIVERY_CHECKS_SKIPPED no invoice available for a fixture event';
    return;
  end if;

  select push_fanout_state into v_state from public.tenant_notifications where id = v_notification;
  if v_state <> 'pending' then
    raise exception 'TENANT_PUSH_FANOUT_DEFAULT state=%', v_state;
  end if;

  insert into public.tenant_notification_recipients (id, notification_id, tenant_id)
  values (v_recipient, v_notification, v_tenant);
  insert into public.tenant_push_deliveries (recipient_id, subscription_id, binding_version)
  values (v_recipient, v_subscription, 1), (v_recipient, v_subscription, 2);

  begin
    insert into public.tenant_push_deliveries (recipient_id, subscription_id, binding_version)
    values (v_recipient, v_subscription, 2);
    raise exception 'TENANT_PUSH_DELIVERY_NOT_UNIQUE';
  exception when unique_violation then
    null;
  end;

  select count(*) into v_count from public.tenant_push_deliveries where subscription_id = v_subscription and status = 'queued';
  if v_count <> 2 then
    raise exception 'TENANT_PUSH_DELIVERY_DEFAULT count=%', v_count;
  end if;

  -- Hard Auth delete cascades the subscription and its deliveries.
  delete from auth.users where id = v_auth_b;
  select count(*) into v_count from public.tenant_push_deliveries where subscription_id = v_subscription;
  if v_count <> 0 or exists (select 1 from public.tenant_push_subscriptions where id = v_subscription) then
    raise exception 'TENANT_PUSH_AUTH_CASCADE_MISSING';
  end if;
end;
$verify$;

rollback;
