-- Tenant notifications V1b: Web Push dispatch. Fan-out of pending notification events into
-- per-device deliveries, lease-based claim, send-time recheck, stale-work expiry in SQL and a
-- Supabase Cron tick that wakes the private Nitro dispatcher only when indexed queries find work.
-- Additive and app-compatible. Sending also requires NUXT_TENANT_PUSH_DISPATCH_ENABLED=true and
-- building_tenant_notification_settings.push_enabled for the building.
-- Rollback: set push_enabled = false and/or the Nitro kill switch off; optionally unschedule
-- 'tenant-notifications-dispatch'. Do not drop tables or delete production data.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ─── No catch-up when push is enabled for a building ────────────────────────
-- push_enabled_at is the database time of the latest false→true flip; it is cleared while push is
-- off so that every re-enable starts a new window. Fan-out only targets events created at or
-- after it; older pending events of that building are skipped.
alter table public.building_tenant_notification_settings
  add column push_enabled_at timestamptz null;

update public.building_tenant_notification_settings
   set push_enabled_at = pg_catalog.now()
 where push_enabled;

create or replace function public.stamp_tenant_push_enabled_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.push_enabled and (tg_op = 'INSERT' or not old.push_enabled) then
    new.push_enabled_at := pg_catalog.now();
  elsif not new.push_enabled then
    new.push_enabled_at := null;
  else
    new.push_enabled_at := old.push_enabled_at;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_tenant_push_enabled_at() from public, anon, authenticated;

create trigger building_tenant_notification_settings_stamp_push_enabled_at
  before insert or update on public.building_tenant_notification_settings
  for each row execute function public.stamp_tenant_push_enabled_at();

-- ─── Fan-out: notification event → per-device deliveries ────────────────────
-- Idempotent: the checkpoint (push_fanout_state) is set in the same transaction as the inserts and
-- the delivery key (recipient, subscription, binding_version) ignores repeats. A device receives an
-- event only if its current binding was eligible when the event happened (eligible_from <= event
-- created_at), so a rebind (A→B→A) never replays older events. Buildings with push off are not
-- selected; their events stay pending until 24 h old and are then skipped (no catch-up).
create or replace function public.fan_out_tenant_push_notifications(p_limit integer default 100)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row record;
  v_state text;
  v_inserted integer;
  v_done integer := 0;
  v_skipped integer := 0;
  v_deliveries integer := 0;
begin
  for v_row in
    select notification.id,
           notification.created_at,
           setting.push_enabled_at
      from public.tenant_notifications notification
      left join public.building_tenant_notification_settings setting
        on setting.building_id = notification.building_id
     where notification.push_fanout_state = 'pending'
       and (
         coalesce(setting.push_enabled, false)
         or notification.created_at < pg_catalog.now() - interval '24 hours'
       )
     order by notification.created_at
     limit greatest(coalesce(p_limit, 100), 0)
     for update of notification skip locked
  loop
    v_inserted := 0;
    if v_row.created_at < pg_catalog.now() - interval '24 hours' then
      v_state := 'skipped';
    elsif v_row.push_enabled_at is null or v_row.created_at < v_row.push_enabled_at then
      v_state := 'skipped';
    else
      insert into public.tenant_push_deliveries (recipient_id, subscription_id, binding_version, status, next_attempt_at)
      select recipient.id, subscription.id, subscription.binding_version, 'queued', pg_catalog.now()
        from public.tenant_notification_recipients recipient
        join public.tenant_push_subscriptions subscription
          on subscription.tenant_id = recipient.tenant_id
         and subscription.status = 'active'
         and subscription.eligible_from <= v_row.created_at
       where recipient.notification_id = v_row.id
         and recipient.skip_reason is null
         and recipient.read_at is null
      on conflict (recipient_id, subscription_id, binding_version) do nothing;
      get diagnostics v_inserted = row_count;
      v_state := 'done';
    end if;

    update public.tenant_notifications
       set push_fanout_state = v_state,
           push_fanout_checkpoint = pg_catalog.now()
     where id = v_row.id;

    if v_state = 'done' then
      v_done := v_done + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
    v_deliveries := v_deliveries + v_inserted;
  end loop;

  return pg_catalog.jsonb_build_object('done', v_done, 'skipped', v_skipped, 'deliveries', v_deliveries);
end;
$$;

-- ─── Claim: due jobs and expired leases, one attempt per claim ──────────────
create or replace function public.claim_tenant_push_deliveries(
  p_worker text,
  p_limit integer,
  p_lease_seconds integer
)
returns table (
  id uuid,
  recipient_id uuid,
  subscription_id uuid,
  binding_version integer,
  attempt_count integer,
  created_at timestamptz,
  notification_id uuid,
  notification_created_at timestamptz,
  tenant_id uuid,
  endpoint text,
  p256dh text,
  auth_secret text
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_worker is null or pg_catalog.length(p_worker) = 0 or p_limit is null or p_limit < 1
    or p_lease_seconds is null or p_lease_seconds < 1 then
    raise exception 'TENANT_PUSH_CLAIM_INVALID_ARGUMENTS';
  end if;

  return query
  with due as (
    select delivery.id
      from public.tenant_push_deliveries delivery
     where (
         (delivery.status = 'queued' and delivery.next_attempt_at <= pg_catalog.now())
         or (delivery.status = 'processing' and delivery.lease_expires_at <= pg_catalog.now())
       )
       and delivery.attempt_count < 5
       and delivery.created_at >= pg_catalog.now() - interval '24 hours'
       -- Event age bounds delivery too: a late fan-out never sends alerts for day-old events.
       and exists (
         select 1
           from public.tenant_notification_recipients event_recipient
           join public.tenant_notifications notification_event
             on notification_event.id = event_recipient.notification_id
          where event_recipient.id = delivery.recipient_id
            and notification_event.created_at >= pg_catalog.now() - interval '24 hours'
       )
     order by coalesce(delivery.next_attempt_at, delivery.lease_expires_at), delivery.id
     limit least(p_limit, 500)
     for update of delivery skip locked
  ),
  claimed as (
    update public.tenant_push_deliveries delivery
       set status = 'processing',
           attempt_count = delivery.attempt_count + 1,
           locked_by = p_worker,
           lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
           next_attempt_at = null
      from due
     where delivery.id = due.id
    returning delivery.id,
              delivery.recipient_id,
              delivery.subscription_id,
              delivery.binding_version,
              delivery.attempt_count,
              delivery.created_at
  )
  select claimed.id,
         claimed.recipient_id,
         claimed.subscription_id,
         claimed.binding_version,
         claimed.attempt_count,
         claimed.created_at,
         recipient.notification_id,
         notification.created_at,
         recipient.tenant_id,
         subscription.endpoint,
         subscription.p256dh,
         subscription.auth_secret
    from claimed
    join public.tenant_notification_recipients recipient on recipient.id = claimed.recipient_id
    join public.tenant_notifications notification on notification.id = recipient.notification_id
    join public.tenant_push_subscriptions subscription on subscription.id = claimed.subscription_id;
end;
$$;

-- ─── Send-time recheck ──────────────────────────────────────────────────────
-- Null skip_reason = still sendable. Re-validates everything that may have changed since fan-out:
-- binding (status + version + tenant), the account behind the binding (active link to the same
-- tenant, healthy tenant-role Auth user; this also covers a subscribe racing a revoke), inbox
-- visibility, the building push flag and, for invoices, the shared SQL invoice read rule.
-- Security definer: account health reads auth.users (same as the inbox candidate snapshot).
create or replace function public.tenant_push_delivery_send_checks(p_delivery_ids uuid[])
returns table (delivery_id uuid, skip_reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select delivery.id,
         case
           when notification.created_at < pg_catalog.now() - interval '24 hours' then 'event_too_old'
           when subscription.status <> 'active' then 'subscription_inactive'
           when subscription.binding_version <> delivery.binding_version
             or subscription.tenant_id <> recipient.tenant_id then 'binding_changed'
           when recipient.skip_reason is not null then 'recipient_hidden'
           when recipient.read_at is not null then 'already_read'
           when not coalesce(setting.push_enabled, false) then 'building_push_disabled'
           when not exists (
             select 1
               from public.tenant_user_links link
               join auth.users auth_user on auth_user.id = link.auth_user_id
              where link.tenant_id = recipient.tenant_id
                and link.auth_user_id = subscription.auth_user_id
                and link.status = 'active'
                and auth_user.deleted_at is null
                and (auth_user.banned_until is null or auth_user.banned_until <= pg_catalog.now())
                and auth_user.raw_app_meta_data ->> 'role' = 'tenant'
                and coalesce(auth_user.raw_app_meta_data ->> 'tenant_onboarding', '') <> 'password_required'
           ) then 'account_inactive'
           when notification.kind = 'invoice.issued'
             and (invoice.id is null or invoice.status in ('void', 'draft')) then 'invoice_unavailable'
           when notification.kind = 'invoice.issued'
             and not public.tenant_can_read_invoice(
               recipient.tenant_id,
               notification.invoice_id,
               (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date
             ) then 'not_authorized'
           else null
         end::text
    from pg_catalog.unnest(p_delivery_ids) requested(id)
    join public.tenant_push_deliveries delivery on delivery.id = requested.id
    join public.tenant_notification_recipients recipient on recipient.id = delivery.recipient_id
    join public.tenant_notifications notification on notification.id = recipient.notification_id
    join public.tenant_push_subscriptions subscription on subscription.id = delivery.subscription_id
    left join public.building_tenant_notification_settings setting on setting.building_id = notification.building_id
    left join public.invoices invoice on invoice.id = notification.invoice_id
$$;

-- ─── Stale work: pure SQL, never wakes Nitro ────────────────────────────────
-- Events pending for 24 h (push off for the building, or dispatcher down) are skipped; queued
-- jobs and abandoned leases past 24 h or out of attempts fail. Only touches rows reachable through
-- the partial pending/due/lease indexes.
create or replace function public.expire_stale_tenant_push_work()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_fanout integer;
  v_aged integer;
  v_exhausted integer;
  v_event_aged integer;
begin
  update public.tenant_notifications notification
     set push_fanout_state = 'skipped',
         push_fanout_checkpoint = pg_catalog.now()
   where notification.push_fanout_state = 'pending'
     and notification.created_at < pg_catalog.now() - interval '24 hours';
  get diagnostics v_fanout = row_count;

  update public.tenant_push_deliveries delivery
     set status = 'failed',
         last_error_code = 'max_age',
         next_attempt_at = null,
         lease_expires_at = null,
         locked_by = null
   where (
       (delivery.status = 'queued' and delivery.next_attempt_at <= pg_catalog.now())
       or (delivery.status = 'processing' and delivery.lease_expires_at <= pg_catalog.now())
     )
     and delivery.created_at < pg_catalog.now() - interval '24 hours';
  get diagnostics v_aged = row_count;

  update public.tenant_push_deliveries delivery
     set status = 'failed',
         last_error_code = 'max_attempts',
         lease_expires_at = null,
         locked_by = null
   where delivery.status = 'processing'
     and delivery.lease_expires_at <= pg_catalog.now()
     and delivery.attempt_count >= 5;
  get diagnostics v_exhausted = row_count;

  -- Pending jobs (including future retries) for events older than 24 h: never alert about them.
  update public.tenant_push_deliveries delivery
     set status = 'skipped',
         last_error_code = 'event_too_old',
         next_attempt_at = null,
         lease_expires_at = null,
         locked_by = null
    from public.tenant_notification_recipients recipient
    join public.tenant_notifications notification_event on notification_event.id = recipient.notification_id
   where recipient.id = delivery.recipient_id
     and (
       delivery.status = 'queued'
       or (delivery.status = 'processing' and delivery.lease_expires_at <= pg_catalog.now())
     )
     and notification_event.created_at < pg_catalog.now() - interval '24 hours';
  get diagnostics v_event_aged = row_count;

  return pg_catalog.jsonb_build_object(
    'fanout_skipped', v_fanout,
    'aged', v_aged,
    'exhausted', v_exhausted,
    'event_aged', v_event_aged
  );
end;
$$;

-- ─── Work gate for the scheduler (indexed EXISTS only) ──────────────────────
create or replace function public.tenant_push_dispatch_has_work()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
      select 1
        from public.tenant_notifications notification
        join public.building_tenant_notification_settings setting
          on setting.building_id = notification.building_id
       where notification.push_fanout_state = 'pending'
         and notification.created_at >= pg_catalog.now() - interval '24 hours'
         and setting.push_enabled
         and notification.created_at >= setting.push_enabled_at
    )
    or exists (
      select 1
        from public.tenant_push_deliveries delivery
       where delivery.status = 'queued'
         and delivery.next_attempt_at <= pg_catalog.now()
         and delivery.attempt_count < 5
         and delivery.created_at >= pg_catalog.now() - interval '24 hours'
         and exists (
           select 1
             from public.tenant_notification_recipients event_recipient
             join public.tenant_notifications notification_event
               on notification_event.id = event_recipient.notification_id
            where event_recipient.id = delivery.recipient_id
              and notification_event.created_at >= pg_catalog.now() - interval '24 hours'
         )
    )
    or exists (
      select 1
        from public.tenant_push_deliveries delivery
       where delivery.status = 'processing'
         and delivery.lease_expires_at <= pg_catalog.now()
         and delivery.attempt_count < 5
         and delivery.created_at >= pg_catalog.now() - interval '24 hours'
         and exists (
           select 1
             from public.tenant_notification_recipients event_recipient
             join public.tenant_notifications notification_event
               on notification_event.id = event_recipient.notification_id
            where event_recipient.id = delivery.recipient_id
              and notification_event.created_at >= pg_catalog.now() - interval '24 hours'
         )
    )
$$;

-- ─── Scheduler tick: expire stale work, then wake Nitro only if needed ──────
-- Vault names follow 20260727103000_migrate_nitro_schedulers_to_supabase_cron.sql; values are
-- created by the operator, never in migrations.
create or replace function public.tenant_push_dispatch_tick()
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_base_url text;
  v_secret text;
begin
  perform public.expire_stale_tenant_push_work();

  if not public.tenant_push_dispatch_has_work() then
    return false;
  end if;

  select secret.decrypted_secret into v_base_url
    from vault.decrypted_secrets secret
   where secret.name = 'nitro_scheduler_base_url';
  select secret.decrypted_secret into v_secret
    from vault.decrypted_secrets secret
   where secret.name = 'tenant_notifications_dispatch_secret';

  if coalesce(v_base_url, '') = '' or coalesce(v_secret, '') = '' then
    raise warning 'TENANT_PUSH_DISPATCH_VAULT_SECRETS_MISSING';
    return false;
  end if;

  perform net.http_post(
    url := v_base_url || '/api/internal/tenant-notifications/dispatch',
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tenant-notifications-dispatch-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  return true;
end;
$$;

-- ─── Privileges ─────────────────────────────────────────────────────────────
revoke all on function public.fan_out_tenant_push_notifications(integer) from public, anon, authenticated;
revoke all on function public.claim_tenant_push_deliveries(text, integer, integer) from public, anon, authenticated;
revoke all on function public.tenant_push_delivery_send_checks(uuid[]) from public, anon, authenticated;
revoke all on function public.expire_stale_tenant_push_work() from public, anon, authenticated;
revoke all on function public.tenant_push_dispatch_has_work() from public, anon, authenticated;
revoke all on function public.tenant_push_dispatch_tick() from public, anon, authenticated, service_role;

grant execute on function public.fan_out_tenant_push_notifications(integer) to service_role;
grant execute on function public.claim_tenant_push_deliveries(text, integer, integer) to service_role;
grant execute on function public.tenant_push_delivery_send_checks(uuid[]) to service_role;
grant execute on function public.expire_stale_tenant_push_work() to service_role;
grant execute on function public.tenant_push_dispatch_has_work() to service_role;

-- ─── Schedule ───────────────────────────────────────────────────────────────
do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
      from cron.job
     where jobname = 'tenant-notifications-dispatch'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'tenant-notifications-dispatch',
  '* * * * *',
  $job$select public.tenant_push_dispatch_tick();$job$
);

notify pgrst, 'reload schema';
commit;
