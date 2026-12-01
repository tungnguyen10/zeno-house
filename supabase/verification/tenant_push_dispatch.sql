-- Read-only verification for 20261203090000_tenant_push_dispatch.sql.
-- Run in the Supabase SQL editor after applying the migration. Every check raises on failure.
-- Behavioral checks seed isolated rows (fresh ids) inside this transaction and roll everything back.
-- Note: now() is constant inside one transaction, so the strict "binding newer than the event"
-- branch of the eligible_from filter cannot be produced here; it is covered by the static test
-- (tests/server/tenant-notifications/push-dispatch-sql.test.ts) and by the A→B→A send recheck below.
-- The fan-out call also processes (and then rolls back) real pending events; run outside peak load.
begin;
set local statement_timeout = '60s';

do $verify$
declare
  v_signature text;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'building_tenant_notification_settings'
       and column_name = 'push_enabled_at' and is_nullable = 'YES'
  ) then
    raise exception 'TENANT_PUSH_ENABLED_AT_MISSING';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.building_tenant_notification_settings'::regclass
       and t.tgname = 'building_tenant_notification_settings_stamp_push_enabled_at'
       and not t.tgisinternal
  ) then
    raise exception 'TENANT_PUSH_ENABLED_AT_TRIGGER_MISSING';
  end if;

  foreach v_signature in array array[
    'public.fan_out_tenant_push_notifications(integer)',
    'public.claim_tenant_push_deliveries(text, integer, integer)',
    'public.tenant_push_delivery_send_checks(uuid[])',
    'public.expire_stale_tenant_push_work()',
    'public.tenant_push_dispatch_has_work()'
  ] loop
    if pg_catalog.to_regprocedure(v_signature) is null
      or pg_catalog.has_function_privilege('anon', v_signature, 'execute')
      or pg_catalog.has_function_privilege('authenticated', v_signature, 'execute')
      or not pg_catalog.has_function_privilege('service_role', v_signature, 'execute') then
      raise exception 'TENANT_PUSH_FUNCTION_PRIVILEGES function=%', v_signature;
    end if;
  end loop;

  if pg_catalog.to_regprocedure('public.tenant_push_dispatch_tick()') is null
    or pg_catalog.has_function_privilege('anon', 'public.tenant_push_dispatch_tick()', 'execute')
    or pg_catalog.has_function_privilege('authenticated', 'public.tenant_push_dispatch_tick()', 'execute')
    or pg_catalog.has_function_privilege('service_role', 'public.tenant_push_dispatch_tick()', 'execute') then
    raise exception 'TENANT_PUSH_TICK_PRIVILEGES';
  end if;

  if not exists (
    select 1 from cron.job j
     where j.jobname = 'tenant-notifications-dispatch'
       and j.schedule = '* * * * *'
       and j.command ilike '%tenant_push_dispatch_tick()%'
       and j.command not ilike '%http%'
  ) then
    raise exception 'TENANT_PUSH_DISPATCH_JOB_MISSING';
  end if;

  if not exists (select 1 from vault.decrypted_secrets where name = 'tenant_notifications_dispatch_secret') then
    raise notice 'TENANT_PUSH_DISPATCH_SECRET_NOT_CONFIGURED (cron tick will not call Nitro)';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'nitro_scheduler_base_url') then
    raise notice 'NITRO_SCHEDULER_BASE_URL_NOT_CONFIGURED';
  end if;
end;
$verify$;

-- Recent wake-ups: a run with an empty queue must not have created an HTTP request.
select j.jobname, d.status, d.return_message, d.start_time
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'tenant-notifications-dispatch'
 order by d.start_time desc
 limit 10;

do $verify$
declare
  v_suffix text := pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_phone_seed text := pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 10000))::integer::text, 4, '0');
  v_building uuid := gen_random_uuid();
  v_tenant_a uuid := gen_random_uuid();
  v_tenant_b uuid := gen_random_uuid();
  v_auth_a uuid := gen_random_uuid();
  v_auth_b uuid := gen_random_uuid();
  v_invoices uuid[];
  v_old_notification uuid := gen_random_uuid();
  v_notification uuid := gen_random_uuid();
  v_recipient uuid;
  v_subscription uuid;
  v_disabled_subscription uuid;
  v_old_delivery uuid;
  v_delivery uuid;
  v_enabled_at timestamptz;
  v_state text;
  v_reason text;
  v_count integer;
  v_result jsonb;
begin
  insert into public.buildings (id, name, code, slug, address) values
    (v_building, 'Push dispatch check ' || v_suffix, 'TPD' || v_suffix, 'tpd-' || v_suffix, 'Verification fixture');

  -- push_enabled_at: null while off, database time on false→true, pinned while on.
  insert into public.building_tenant_notification_settings (building_id, invoice_notifications_enabled, push_enabled, push_enabled_at)
  values (v_building, true, false, '2000-01-01T00:00:00Z');
  select push_enabled_at into v_enabled_at from public.building_tenant_notification_settings where building_id = v_building;
  if v_enabled_at is not null then
    raise exception 'TENANT_PUSH_ENABLED_AT_WRITABLE value=%', v_enabled_at;
  end if;

  -- With push off, a fresh pending event creates no wake-up for this building.
  select pg_catalog.array_agg(candidate.id) into v_invoices
    from (
      select invoice.id
        from public.invoices invoice
       where invoice.status not in ('void', 'draft')
         and not exists (select 1 from public.tenant_notifications existing where existing.invoice_id = invoice.id)
       limit 2
    ) candidate;
  if coalesce(pg_catalog.array_length(v_invoices, 1), 0) < 2 then
    raise notice 'TENANT_PUSH_DISPATCH_BEHAVIOR_SKIPPED fewer than two invoices available for fixture events';
    return;
  end if;

  insert into public.tenants (id, code, full_name, phone) values
    (v_tenant_a, 'TPDA-' || v_suffix, 'Push dispatch tenant A', '0196' || v_phone_seed || '001'),
    (v_tenant_b, 'TPDB-' || v_suffix, 'Push dispatch tenant B', '0196' || v_phone_seed || '002');
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (v_auth_a, 'authenticated', 'authenticated', 'tpda-' || v_suffix || '@verification.invalid', '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
    (v_auth_b, 'authenticated', 'authenticated', 'tpdb-' || v_suffix || '@verification.invalid', '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());
  insert into public.tenant_user_links (auth_user_id, tenant_id) values (v_auth_a, v_tenant_a), (v_auth_b, v_tenant_b);

  update public.building_tenant_notification_settings set push_enabled = true where building_id = v_building;
  select push_enabled_at into v_enabled_at from public.building_tenant_notification_settings where building_id = v_building;
  if v_enabled_at is distinct from pg_catalog.now() then
    raise exception 'TENANT_PUSH_ENABLED_AT_NOT_STAMPED value=%', v_enabled_at;
  end if;

  -- A→B→A on one installation: v1 (A), v2 (B), v3 (A). Plus a disabled device of A.
  insert into public.tenant_push_subscriptions (auth_user_id, tenant_id, endpoint, p256dh, auth_secret)
  values (v_auth_a, v_tenant_a, 'https://fcm.googleapis.com/fcm/send/dispatch-verify-' || v_suffix, 'p', 'a')
  returning id into v_subscription;
  insert into public.tenant_push_subscriptions (auth_user_id, tenant_id, endpoint, p256dh, auth_secret, status, disabled_reason)
  values (v_auth_a, v_tenant_a, 'https://fcm.googleapis.com/fcm/send/dispatch-verify-off-' || v_suffix, 'p', 'a', 'disabled', 'unsubscribed')
  returning id into v_disabled_subscription;

  -- Event before the enable instant: never fanned out (no catch-up).
  insert into public.tenant_notifications (id, building_id, kind, invoice_id, created_at)
  values (v_old_notification, v_building, 'invoice.issued', v_invoices[1], pg_catalog.now() - interval '1 minute');
  insert into public.tenant_notification_recipients (notification_id, tenant_id)
  values (v_old_notification, v_tenant_a)
  returning id into v_recipient;
  -- A job queued for binding v1 before the rebinds.
  insert into public.tenant_push_deliveries (recipient_id, subscription_id, binding_version, next_attempt_at)
  values (v_recipient, v_subscription, 1, pg_catalog.now())
  returning id into v_old_delivery;

  update public.tenant_push_subscriptions
     set auth_user_id = v_auth_b, tenant_id = v_tenant_b, binding_version = binding_version + 1
   where id = v_subscription;
  update public.tenant_push_subscriptions
     set auth_user_id = v_auth_a, tenant_id = v_tenant_a, binding_version = binding_version + 1
   where id = v_subscription;

  insert into public.tenant_notifications (id, building_id, kind, invoice_id)
  values (v_notification, v_building, 'invoice.issued', v_invoices[2]);
  insert into public.tenant_notification_recipients (notification_id, tenant_id)
  values (v_notification, v_tenant_a), (v_notification, v_tenant_b);

  if not public.tenant_push_dispatch_has_work() then
    raise exception 'TENANT_PUSH_GATE_MISSED_PENDING_FANOUT';
  end if;

  v_result := public.fan_out_tenant_push_notifications(1000);

  select push_fanout_state into v_state from public.tenant_notifications where id = v_old_notification;
  if v_state <> 'skipped' then
    raise exception 'TENANT_PUSH_FANOUT_CATCH_UP state=%', v_state;
  end if;
  select push_fanout_state into v_state from public.tenant_notifications where id = v_notification;
  if v_state <> 'done' then
    raise exception 'TENANT_PUSH_FANOUT_NOT_DONE state=%', v_state;
  end if;

  -- Only the current binding (v3, tenant A) of the active device; nothing for tenant B or the
  -- disabled device, and nothing for the old bindings.
  select count(*) into v_count
    from public.tenant_push_deliveries delivery
    join public.tenant_notification_recipients recipient on recipient.id = delivery.recipient_id
   where recipient.notification_id = v_notification;
  if v_count <> 1 or not exists (
    select 1
      from public.tenant_push_deliveries delivery
      join public.tenant_notification_recipients recipient on recipient.id = delivery.recipient_id
     where recipient.notification_id = v_notification
       and recipient.tenant_id = v_tenant_a
       and delivery.subscription_id = v_subscription
       and delivery.binding_version = 3
  ) then
    raise exception 'TENANT_PUSH_FANOUT_OLD_BINDING count=%', v_count;
  end if;

  -- Idempotency: replaying the checkpointed event inserts nothing.
  update public.tenant_notifications set push_fanout_state = 'pending' where id = v_notification;
  v_result := public.fan_out_tenant_push_notifications(1000);
  select count(*) into v_count
    from public.tenant_push_deliveries delivery
    join public.tenant_notification_recipients recipient on recipient.id = delivery.recipient_id
   where recipient.notification_id = v_notification;
  if v_count <> 1 then
    raise exception 'TENANT_PUSH_FANOUT_NOT_IDEMPOTENT count=%', v_count;
  end if;

  select delivery.id into v_delivery
    from public.tenant_push_deliveries delivery
    join public.tenant_notification_recipients recipient on recipient.id = delivery.recipient_id
   where recipient.notification_id = v_notification;

  -- Send-time rechecks.
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_old_delivery]);
  if v_reason is distinct from 'binding_changed' then
    raise exception 'TENANT_PUSH_CHECK_BINDING reason=%', v_reason;
  end if;

  -- The fixture tenant cannot read a real invoice of another tenant.
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'not_authorized' then
    raise exception 'TENANT_PUSH_CHECK_INVOICE reason=%', v_reason;
  end if;

  update public.tenant_user_links set status = 'disabled' where auth_user_id = v_auth_a;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'account_inactive' then
    raise exception 'TENANT_PUSH_CHECK_ACCOUNT reason=%', v_reason;
  end if;
  update public.tenant_user_links set status = 'active' where auth_user_id = v_auth_a;

  update auth.users set deleted_at = pg_catalog.now() where id = v_auth_a;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'account_inactive' then
    raise exception 'TENANT_PUSH_CHECK_SOFT_DELETED reason=%', v_reason;
  end if;
  update auth.users set deleted_at = null where id = v_auth_a;

  update public.building_tenant_notification_settings set push_enabled = false where building_id = v_building;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'building_push_disabled' then
    raise exception 'TENANT_PUSH_CHECK_BUILDING reason=%', v_reason;
  end if;
  update public.building_tenant_notification_settings set push_enabled = true where building_id = v_building;

  update public.tenant_notification_recipients set read_at = pg_catalog.now()
   where notification_id = v_notification and tenant_id = v_tenant_a;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'already_read' then
    raise exception 'TENANT_PUSH_CHECK_READ reason=%', v_reason;
  end if;
  update public.tenant_notification_recipients set read_at = null
   where notification_id = v_notification and tenant_id = v_tenant_a;

  update public.tenant_push_subscriptions set status = 'expired', disabled_reason = 'provider_gone' where id = v_subscription;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'subscription_inactive' then
    raise exception 'TENANT_PUSH_CHECK_SUBSCRIPTION reason=%', v_reason;
  end if;
  update public.tenant_push_subscriptions set status = 'active', disabled_reason = null where id = v_subscription;

  -- Event older than 24 h: never sent, however late it was fanned out.
  update public.tenant_notifications set created_at = pg_catalog.now() - interval '25 hours' where id = v_notification;
  select skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]);
  if v_reason is distinct from 'event_too_old' then
    raise exception 'TENANT_PUSH_CHECK_EVENT_AGE reason=%', v_reason;
  end if;
  -- Claim only when no real due work exists, so the verification never holds production jobs.
  if not exists (
    select 1 from public.tenant_push_deliveries delivery
     where delivery.id not in (v_delivery, v_old_delivery)
       and ((delivery.status = 'queued' and delivery.next_attempt_at <= pg_catalog.now())
         or (delivery.status = 'processing' and delivery.lease_expires_at <= pg_catalog.now()))
  ) and exists (
    select 1 from public.claim_tenant_push_deliveries('verification-age-' || v_suffix, 10, 60) claimed
     where claimed.id = v_delivery
  ) then
    raise exception 'TENANT_PUSH_CHECK_EVENT_AGE claimed an old event';
  end if;
  update public.tenant_notifications set created_at = pg_catalog.now() where id = v_notification;

  -- Claim: one attempt per claim, lease set, keys joined. Only when no real due work exists,
  -- so the verification never holds production jobs.
  if exists (
    select 1 from public.tenant_push_deliveries delivery
     where delivery.id not in (v_delivery, v_old_delivery)
       and ((delivery.status = 'queued' and delivery.next_attempt_at <= pg_catalog.now())
         or (delivery.status = 'processing' and delivery.lease_expires_at <= pg_catalog.now()))
  ) then
    raise notice 'TENANT_PUSH_CLAIM_CHECK_SKIPPED real due work present';
  else
    select count(*) into v_count
      from public.claim_tenant_push_deliveries('verification-' || v_suffix, 10, 60) claimed
     where claimed.id = v_delivery and claimed.attempt_count = 1 and claimed.endpoint is not null;
    if v_count <> 1 or not exists (
      select 1 from public.tenant_push_deliveries
       where id = v_delivery and status = 'processing' and locked_by = 'verification-' || v_suffix
         and lease_expires_at = pg_catalog.now() + interval '60 seconds'
    ) then
      raise exception 'TENANT_PUSH_CLAIM_BEHAVIOR count=%', v_count;
    end if;
    select count(*) into v_count from public.claim_tenant_push_deliveries('verification-2-' || v_suffix, 10, 60) claimed
     where claimed.id = v_delivery;
    if v_count <> 0 then
      raise exception 'TENANT_PUSH_CLAIM_DOUBLE_LEASE';
    end if;
  end if;
end;
$verify$;

rollback;
