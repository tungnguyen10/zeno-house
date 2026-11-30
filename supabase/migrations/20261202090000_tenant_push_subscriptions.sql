-- Tenant notifications V1b: Web Push device subscriptions, the per-device delivery queue,
-- dispatcher fan-out checkpoint on notification events and a per-building push dispatch flag.
-- Additive and app-compatible. Push stays off for every building until
-- building_tenant_notification_settings.push_enabled is set (SQL-only toggle during the pilot),
-- independent of invoice_notifications_enabled (inbox creation).
-- Rollback: set push_enabled = false; do not drop tables or delete production data.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create extension if not exists pg_cron;

-- ─── Device subscriptions ───────────────────────────────────────────────────
-- One browser installation (endpoint) is bound to one account at a time. A re-subscribe by
-- another account, or re-enabling a disabled/expired device, rebinds the same row: owner changes,
-- binding_version increments and eligible_from is re-stamped by the trigger below. Deliveries are
-- keyed by binding_version, so jobs queued for an older binding never reach the new owner.
create table public.tenant_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  user_agent text null,
  binding_version integer not null default 1,
  -- Server (database) time of the current enable/rebind; fan-out only targets notifications
  -- created at or after this instant, never the subscription's original created_at.
  eligible_from timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'disabled', 'expired')),
  -- unsubscribed | device_limit | account_revoked | account_disabled | provider_gone (dispatcher)
  disabled_reason text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz null,
  unique (endpoint)
);

create index tenant_push_subscriptions_active_tenant_idx
  on public.tenant_push_subscriptions (tenant_id)
  where status = 'active';

create index tenant_push_subscriptions_auth_user_idx
  on public.tenant_push_subscriptions (auth_user_id);

create trigger tenant_push_subscriptions_set_updated_at
  before update on public.tenant_push_subscriptions
  for each row execute function public.set_updated_at();

-- eligible_from is never taken from the client or the app server clock.
create or replace function public.stamp_tenant_push_subscription_eligibility()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.binding_version is distinct from old.binding_version then
    new.eligible_from := pg_catalog.now();
  else
    new.eligible_from := old.eligible_from;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_tenant_push_subscription_eligibility() from public, anon, authenticated;

create trigger tenant_push_subscriptions_stamp_eligibility
  before insert or update on public.tenant_push_subscriptions
  for each row execute function public.stamp_tenant_push_subscription_eligibility();

-- ─── Per-device delivery queue ──────────────────────────────────────────────
create table public.tenant_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.tenant_notification_recipients(id) on delete cascade,
  subscription_id uuid not null references public.tenant_push_subscriptions(id) on delete cascade,
  binding_version integer not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'accepted', 'failed', 'expired', 'skipped')),
  attempt_count integer not null default 0,
  next_attempt_at timestamptz null,
  lease_expires_at timestamptz null,
  locked_by text null,
  last_error_code text null,
  accepted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recipient_id, subscription_id, binding_version)
);

create trigger tenant_push_deliveries_set_updated_at
  before update on public.tenant_push_deliveries
  for each row execute function public.set_updated_at();

-- Due jobs and expired leases for the dispatcher claim; FK and retention support.
create index tenant_push_deliveries_due_idx
  on public.tenant_push_deliveries (next_attempt_at)
  where status = 'queued';

create index tenant_push_deliveries_expired_lease_idx
  on public.tenant_push_deliveries (lease_expires_at)
  where status = 'processing';

create index tenant_push_deliveries_subscription_idx
  on public.tenant_push_deliveries (subscription_id);

create index tenant_push_deliveries_created_at_idx
  on public.tenant_push_deliveries (created_at);

-- ─── Fan-out checkpoint and per-building dispatch flag ──────────────────────
alter table public.tenant_notifications
  add column push_fanout_state text not null default 'pending'
    check (push_fanout_state in ('pending', 'done', 'skipped')),
  add column push_fanout_checkpoint timestamptz null;

-- Events that predate push have no eligible device binding; never fan them out.
update public.tenant_notifications
   set push_fanout_state = 'skipped'
 where push_fanout_state = 'pending';

create index tenant_notifications_push_fanout_pending_idx
  on public.tenant_notifications (created_at)
  where push_fanout_state = 'pending';

alter table public.building_tenant_notification_settings
  add column push_enabled boolean not null default false;

-- ─── Privileges: server-only (service_role), RLS as deny-by-default ─────────
alter table public.tenant_push_subscriptions enable row level security;
alter table public.tenant_push_deliveries enable row level security;

revoke all on table public.tenant_push_subscriptions from public, anon, authenticated;
revoke all on table public.tenant_push_deliveries from public, anon, authenticated;

grant select, insert, update, delete on table public.tenant_push_subscriptions to service_role;
grant select, insert, update, delete on table public.tenant_push_deliveries to service_role;

-- ─── Retention: 90 days for delivery log rows, pure SQL ─────────────────────
create or replace function public.purge_expired_tenant_push_deliveries(
  p_batch_size integer default 1000,
  p_max_batches integer default 50
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted integer;
  v_total integer := 0;
begin
  for v_batch in 1..p_max_batches loop
    delete from public.tenant_push_deliveries delivery
     where delivery.id in (
       select expired.id
         from public.tenant_push_deliveries expired
        where expired.created_at < pg_catalog.now() - interval '90 days'
        order by expired.created_at
        limit p_batch_size
     );
    get diagnostics v_deleted = row_count;
    v_total := v_total + v_deleted;
    exit when v_deleted < p_batch_size;
  end loop;
  return v_total;
end;
$$;

revoke all on function public.purge_expired_tenant_push_deliveries(integer, integer) from public, anon, authenticated;
grant execute on function public.purge_expired_tenant_push_deliveries(integer, integer) to service_role;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
      from cron.job
     where jobname = 'tenant-push-deliveries-retention'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

-- 19:45 UTC = 02:45 Asia/Ho_Chi_Minh, after tenant-notifications-retention (19:30 UTC).
select cron.schedule(
  'tenant-push-deliveries-retention',
  '45 19 * * *',
  $job$select public.purge_expired_tenant_push_deliveries();$job$
);

notify pgrst, 'reload schema';
commit;
