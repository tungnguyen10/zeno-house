-- Read-only verification for 20261201090000_tenant_notifications_inbox.sql.
-- Run in the Supabase SQL editor after applying the migration. Every check raises on failure.
-- Behavioral checks seed isolated rows (fresh ids, building gate enabled only for the seeded
-- building) inside this transaction and roll everything back.
begin;
set local statement_timeout = '60s';

do $verify$
declare
  v_table text;
  v_missing text;
begin
  -- Tables, RLS without policies, and no browser-role privileges.
  foreach v_table in array array['building_tenant_notification_settings', 'tenant_notifications', 'tenant_notification_recipients'] loop
    if not exists (
      select 1 from pg_catalog.pg_class c
       where c.oid = pg_catalog.to_regclass('public.' || v_table) and c.relrowsecurity
    ) then
      raise exception 'TENANT_NOTIFICATIONS_RLS_MISSING table=%', v_table;
    end if;
    if exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = v_table) then
      raise exception 'TENANT_NOTIFICATIONS_UNEXPECTED_POLICY table=%', v_table;
    end if;
    if pg_catalog.has_table_privilege('anon', 'public.' || v_table, 'select, insert, update, delete')
      or pg_catalog.has_table_privilege('authenticated', 'public.' || v_table, 'select, insert, update, delete') then
      raise exception 'TENANT_NOTIFICATIONS_BROWSER_PRIVILEGE table=%', v_table;
    end if;
    if not pg_catalog.has_table_privilege('service_role', 'public.' || v_table, 'select') then
      raise exception 'TENANT_NOTIFICATIONS_SERVICE_ROLE_PRIVILEGE table=%', v_table;
    end if;
  end loop;

  -- Functions: service_role only.
  foreach v_missing in array array[
    'public.tenant_invoice_scope_contract(uuid, date)',
    'public.tenant_can_read_invoice(uuid, uuid, date)',
    'public.tenant_invoice_notification_candidates(uuid, date)',
    'public.purge_expired_tenant_notifications(integer, integer)'
  ] loop
    if pg_catalog.to_regprocedure(v_missing) is null then
      raise exception 'TENANT_NOTIFICATIONS_FUNCTION_MISSING %', v_missing;
    end if;
    if pg_catalog.has_function_privilege('anon', v_missing, 'execute')
      or pg_catalog.has_function_privilege('authenticated', v_missing, 'execute')
      or not pg_catalog.has_function_privilege('service_role', v_missing, 'execute') then
      raise exception 'TENANT_NOTIFICATIONS_FUNCTION_PRIVILEGE %', v_missing;
    end if;
  end loop;

  if not exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.invoices'::regclass
       and t.tgname = 'invoices_enqueue_tenant_notification'
       and not t.tgisinternal
  ) then
    raise exception 'TENANT_NOTIFICATIONS_TRIGGER_MISSING';
  end if;

  if not exists (
    select 1 from cron.job j
     where j.jobname = 'tenant-notifications-retention'
       and j.schedule = '30 19 * * *'
       and j.command not ilike '%http%'
  ) then
    raise exception 'TENANT_NOTIFICATIONS_RETENTION_JOB_MISSING';
  end if;
end;
$verify$;

do $verify$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_suffix text := pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_phone_seed text := pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 10000))::integer::text, 4, '0');
  v_enabled_building uuid := gen_random_uuid();
  v_disabled_building uuid := gen_random_uuid();
  v_period uuid := gen_random_uuid();
  v_draft_period uuid := gen_random_uuid();
  v_disabled_period uuid := gen_random_uuid();
  v_primary uuid := gen_random_uuid();
  v_roommate uuid := gen_random_uuid();
  v_moved_out uuid := gen_random_uuid();
  v_future uuid := gen_random_uuid();
  v_stale_primary uuid := gen_random_uuid();
  v_stale_roommate uuid := gen_random_uuid();
  v_auth_user uuid := gen_random_uuid();
  v_room uuid := gen_random_uuid();
  v_stale_room uuid := gen_random_uuid();
  v_disabled_room uuid := gen_random_uuid();
  v_contract uuid := gen_random_uuid();
  v_stale_contract uuid := gen_random_uuid();
  v_disabled_contract uuid := gen_random_uuid();
  v_invoice uuid := gen_random_uuid();
  v_stale_invoice uuid := gen_random_uuid();
  v_count integer;
  v_reason text;
begin
  insert into public.buildings (id, name, code, slug, address) values
    (v_enabled_building, 'Notification check ' || v_suffix, 'TNE' || v_suffix, 'tne-' || v_suffix, 'Verification fixture'),
    (v_disabled_building, 'Notification check off ' || v_suffix, 'TND' || v_suffix, 'tnd-' || v_suffix, 'Verification fixture');
  insert into public.building_tenant_notification_settings (building_id, invoice_notifications_enabled)
  values (v_enabled_building, true);

  insert into public.tenants (id, code, full_name, phone) values
    (v_primary, 'TN-' || v_suffix || '-1', 'Notification primary', '0198' || v_phone_seed || '001'),
    (v_roommate, 'TN-' || v_suffix || '-2', 'Notification roommate', '0198' || v_phone_seed || '002'),
    (v_moved_out, 'TN-' || v_suffix || '-3', 'Notification moved out', '0198' || v_phone_seed || '003'),
    (v_future, 'TN-' || v_suffix || '-4', 'Notification future', '0198' || v_phone_seed || '004'),
    (v_stale_primary, 'TN-' || v_suffix || '-5', 'Notification stale primary', '0198' || v_phone_seed || '005'),
    (v_stale_roommate, 'TN-' || v_suffix || '-6', 'Notification stale roommate', '0198' || v_phone_seed || '006');

  -- Healthy portal account only for the roommate: active link + tenant role + not deleted.
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth_user, 'authenticated', 'authenticated', 'tn-' || v_suffix || '@verification.invalid',
    '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());
  insert into public.tenant_user_links (auth_user_id, tenant_id, status) values (v_auth_user, v_roommate, 'active');

  insert into public.rooms (id, building_id, code, room_number, slug) values
    (v_room, v_enabled_building, 'TN-' || v_suffix || '-A', 'A', 'tn-' || v_suffix || '-a'),
    (v_stale_room, v_enabled_building, 'TN-' || v_suffix || '-B', 'B', 'tn-' || v_suffix || '-b'),
    (v_disabled_room, v_disabled_building, 'TN-' || v_suffix || '-C', 'C', 'tn-' || v_suffix || '-c');

  insert into public.contracts (id, building_id, room_id, tenant_id, contract_code, start_date, end_date, monthly_rent, deposit, status) values
    (v_contract, v_enabled_building, v_room, v_primary, 'TN-' || v_suffix || '-A', v_today - 60, v_today + 300, 0, 0, 'active'),
    -- Still 'active' but past its end date: its roommate no longer reads contract invoices.
    (v_stale_contract, v_enabled_building, v_stale_room, v_stale_primary, 'TN-' || v_suffix || '-B', v_today - 400, v_today - 1, 0, 0, 'active');

  insert into public.contract_occupants (contract_id, tenant_id, move_in_date, move_out_date) values
    (v_contract, v_roommate, v_today - 30, null),
    (v_contract, v_moved_out, v_today - 30, v_today - 1),
    (v_contract, v_future, v_today + 10, null),
    (v_stale_contract, v_stale_roommate, v_today - 300, null);

  insert into public.billing_periods (id, building_id, period_year, period_month) values
    (v_period, v_enabled_building, 2099, 1),
    (v_draft_period, v_enabled_building, 2099, 2);

  -- Issued invoice in an enabled building: one event, primary + current roommate only.
  insert into public.invoices (id, billing_period_id, contract_id, room_id, tenant_id, invoice_code, status)
  values (v_invoice, v_period, v_contract, v_room, v_primary, 'tn-' || v_suffix || '-1', 'issued');

  select pg_catalog.count(*) into v_count from public.tenant_notifications n
   where n.invoice_id = v_invoice and n.kind = 'invoice.issued' and n.building_id = v_enabled_building;
  if v_count <> 1 then raise exception 'TENANT_NOTIFICATIONS_EVENT_COUNT expected=1 actual=%', v_count; end if;

  select pg_catalog.count(*) into v_count from public.tenant_notification_recipients r
    join public.tenant_notifications n on n.id = r.notification_id
   where n.invoice_id = v_invoice;
  if v_count <> 2 then raise exception 'TENANT_NOTIFICATIONS_RECIPIENT_COUNT expected=2 actual=%', v_count; end if;

  select r.skip_reason into v_reason from public.tenant_notification_recipients r
    join public.tenant_notifications n on n.id = r.notification_id
   where n.invoice_id = v_invoice and r.tenant_id = v_roommate;
  if v_reason is not null then raise exception 'TENANT_NOTIFICATIONS_HEALTHY_ROOMMATE_SKIPPED reason=%', v_reason; end if;

  select r.skip_reason into v_reason from public.tenant_notification_recipients r
    join public.tenant_notifications n on n.id = r.notification_id
   where n.invoice_id = v_invoice and r.tenant_id = v_primary;
  if v_reason is distinct from 'no_portal_account' then
    raise exception 'TENANT_NOTIFICATIONS_PRIMARY_REASON expected=no_portal_account actual=%', v_reason;
  end if;

  -- Contract past its window: primary keeps own invoice, roommate is not authorized.
  insert into public.invoices (id, billing_period_id, contract_id, room_id, tenant_id, invoice_code, status)
  values (v_stale_invoice, v_period, v_stale_contract, v_stale_room, v_stale_primary, 'tn-' || v_suffix || '-2', 'issued');
  select r.skip_reason into v_reason from public.tenant_notification_recipients r
    join public.tenant_notifications n on n.id = r.notification_id
   where n.invoice_id = v_stale_invoice and r.tenant_id = v_stale_roommate;
  if v_reason is distinct from 'not_authorized' then
    raise exception 'TENANT_NOTIFICATIONS_STALE_ROOMMATE_REASON expected=not_authorized actual=%', v_reason;
  end if;

  -- Draft and void invoices never notify.
  insert into public.invoices (billing_period_id, contract_id, room_id, tenant_id, invoice_code, status)
  values (v_draft_period, v_contract, v_room, v_primary, 'tn-' || v_suffix || '-3', 'draft');
  insert into public.invoices (billing_period_id, contract_id, room_id, tenant_id, invoice_code, status, void_reason)
  values (v_draft_period, v_contract, v_room, v_primary, 'tn-' || v_suffix || '-4', 'void', 'verification');
  select pg_catalog.count(*) into v_count from public.tenant_notifications n
    join public.invoices i on i.id = n.invoice_id
   where i.billing_period_id = v_draft_period;
  if v_count <> 0 then raise exception 'TENANT_NOTIFICATIONS_DRAFT_OR_VOID_NOTIFIED count=%', v_count; end if;

  -- Building without an enabled gate never notifies.
  insert into public.contracts (id, building_id, room_id, tenant_id, contract_code, start_date, end_date, monthly_rent, deposit, status)
  values (v_disabled_contract, v_disabled_building, v_disabled_room, v_moved_out, 'TN-' || v_suffix || '-C', v_today - 1, v_today + 300, 0, 0, 'active');
  insert into public.billing_periods (id, building_id, period_year, period_month) values (v_disabled_period, v_disabled_building, 2099, 1);
  insert into public.invoices (billing_period_id, contract_id, room_id, tenant_id, invoice_code, status)
  values (v_disabled_period, v_disabled_contract, v_disabled_room, v_moved_out, 'tn-' || v_suffix || '-5', 'issued');
  select pg_catalog.count(*) into v_count from public.tenant_notifications n where n.building_id = v_disabled_building;
  if v_count <> 0 then raise exception 'TENANT_NOTIFICATIONS_GATE_BYPASSED count=%', v_count; end if;
end;
$verify$;

select true as tenant_notifications_inbox_verified;
rollback;
