-- Tenant notifications V1a: invoice notification events, per-tenant inbox recipients and the
-- single SQL invoice-read rule shared by snapshot, dispatch recheck and open checks.
-- Additive and app-compatible. Invoice notifications are disabled for every building until a
-- building_tenant_notification_settings row enables them (SQL-only toggle during the pilot).
-- Rollback: disable the building gate; do not drop tables or delete production data.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create extension if not exists pg_cron;

-- ─── Per-building gate ──────────────────────────────────────────────────────
create table public.building_tenant_notification_settings (
  building_id uuid primary key references public.buildings(id) on delete cascade,
  invoice_notifications_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger building_tenant_notification_settings_set_updated_at
  before update on public.building_tenant_notification_settings
  for each row execute function public.set_updated_at();

-- ─── Immutable notification events ──────────────────────────────────────────
create table public.tenant_notifications (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id),
  kind text not null check (kind in ('invoice.issued')),
  invoice_id uuid null references public.invoices(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (kind <> 'invoice.issued' or invoice_id is not null)
);

-- Dedupe per invoice id; a reissued invoice has a new id and therefore a new notification.
create unique index tenant_notifications_invoice_issued_uq
  on public.tenant_notifications (invoice_id)
  where kind = 'invoice.issued';

create index tenant_notifications_created_at_idx
  on public.tenant_notifications (created_at);

-- ─── Per-tenant inbox recipients ─────────────────────────────────────────────
create table public.tenant_notification_recipients (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.tenant_notifications(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  -- null = visible in the tenant inbox; otherwise the operational reason it was skipped.
  skip_reason text null check (skip_reason in ('no_portal_account', 'not_authorized')),
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, tenant_id),
  check (skip_reason is null or read_at is null)
);

create trigger tenant_notification_recipients_set_updated_at
  before update on public.tenant_notification_recipients
  for each row execute function public.set_updated_at();

create index tenant_notification_recipients_inbox_idx
  on public.tenant_notification_recipients (tenant_id, created_at desc)
  where skip_reason is null;

create index tenant_notification_recipients_unread_idx
  on public.tenant_notification_recipients (tenant_id)
  where skip_reason is null and read_at is null;

-- Primary-contract lookup by tenant (read rule) previously had no supporting index.
create index if not exists contracts_tenant_id_status_idx
  on public.contracts (tenant_id, status);

-- ─── Privileges: server-only (service_role), RLS as deny-by-default ─────────
alter table public.building_tenant_notification_settings enable row level security;
alter table public.tenant_notifications enable row level security;
alter table public.tenant_notification_recipients enable row level security;

revoke all on table public.building_tenant_notification_settings from public, anon, authenticated;
revoke all on table public.tenant_notifications from public, anon, authenticated;
revoke all on table public.tenant_notification_recipients from public, anon, authenticated;

grant select, insert, update, delete on table public.building_tenant_notification_settings to service_role;
grant select, insert, update, delete on table public.tenant_notifications to service_role;
grant select, insert, update, delete on table public.tenant_notification_recipients to service_role;

-- ─── Shared invoice read rule (mirrors resolveTenantInvoiceScope) ───────────
-- Returns the roommate contract that scopes the tenant's invoice reads, or null when the scope is
-- the tenant itself. Null covers both "primary on an active contract" and "no current housing":
-- resolveTenantInvoiceScope maps both to { tenantId }. The primary check runs first so a tenant
-- with an active own contract is never scoped to an occupancy (TenantHousingRepository.resolveActive).
create or replace function public.tenant_invoice_scope_contract(p_tenant_id uuid, p_as_of date)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when exists (
      select 1
        from public.contracts contract
       where contract.tenant_id = p_tenant_id
         and contract.status = 'active'
         and contract.start_date <= p_as_of
         and contract.end_date >= p_as_of
    ) then null::uuid
    else (
      select occupant.contract_id
        from public.contract_occupants occupant
        join public.contracts contract on contract.id = occupant.contract_id
       where occupant.tenant_id = p_tenant_id
         and occupant.move_in_date <= p_as_of
         and occupant.move_out_date is null
         and contract.status = 'active'
         and contract.start_date <= p_as_of
         and contract.end_date >= p_as_of
       order by occupant.move_in_date desc
       limit 1
    )
  end
$$;

create or replace function public.tenant_can_read_invoice(p_tenant_id uuid, p_invoice_id uuid, p_as_of date)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select case
      when scope.contract_id is not null then invoice.contract_id = scope.contract_id
      else invoice.tenant_id = p_tenant_id
    end
      from public.invoices invoice
      cross join (select public.tenant_invoice_scope_contract(p_tenant_id, p_as_of) as contract_id) scope
     where invoice.id = p_invoice_id
  ), false)
$$;

-- Candidates are the invoice tenant plus current occupants of the invoice contract, deduped.
-- Security definer: account health reads auth.users; definer avoids relying on API-role grants
-- on the auth schema and lets the invoice trigger call it from any issuing role.
-- A healthy account matches TenantAccountService: active link, tenant role, not soft-deleted.
create or replace function public.tenant_invoice_notification_candidates(p_invoice_id uuid, p_as_of date)
returns table (tenant_id uuid, skip_reason text)
language sql
stable
security definer
set search_path = ''
as $$
  with target_invoice as (
    select invoice.tenant_id, invoice.contract_id
      from public.invoices invoice
     where invoice.id = p_invoice_id
  ),
  candidate as (
    select target_invoice.tenant_id
      from target_invoice
    union
    select occupant.tenant_id
      from public.contract_occupants occupant
      join target_invoice on target_invoice.contract_id = occupant.contract_id
     where occupant.move_in_date <= p_as_of
       and occupant.move_out_date is null
  )
  select candidate.tenant_id,
         case
           when not public.tenant_can_read_invoice(candidate.tenant_id, p_invoice_id, p_as_of) then 'not_authorized'
           when not exists (
             select 1
               from public.tenant_user_links link
               join auth.users auth_user on auth_user.id = link.auth_user_id
              where link.tenant_id = candidate.tenant_id
                and link.status = 'active'
                and auth_user.deleted_at is null
                and auth_user.raw_app_meta_data ->> 'role' = 'tenant'
           ) then 'no_portal_account'
           else null
         end::text
    from candidate
$$;

revoke all on function public.tenant_invoice_scope_contract(uuid, date) from public, anon, authenticated;
revoke all on function public.tenant_can_read_invoice(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.tenant_invoice_notification_candidates(uuid, date) from public, anon, authenticated;
grant execute on function public.tenant_invoice_scope_contract(uuid, date) to service_role;
grant execute on function public.tenant_can_read_invoice(uuid, uuid, date) to service_role;
grant execute on function public.tenant_invoice_notification_candidates(uuid, date) to service_role;

-- ─── Invoice insert hook (every issuance path, including checkout settlement) ─
-- Writes only the small event + recipient snapshot in the issuing transaction; no network calls.
-- Missing data skips silently so issuance never fails for notification reasons.
-- Security definer: issuing roles have no privileges on the private notification tables.
create or replace function public.enqueue_tenant_invoice_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_building_id uuid;
  v_enabled boolean;
  v_as_of date;
  v_notification_id uuid;
begin
  if new.status in ('void', 'draft') then
    return new;
  end if;

  select period.building_id, coalesce(setting.invoice_notifications_enabled, false)
    into v_building_id, v_enabled
    from public.billing_periods period
    left join public.building_tenant_notification_settings setting
      on setting.building_id = period.building_id
   where period.id = new.billing_period_id;

  if v_building_id is null or not coalesce(v_enabled, false) then
    return new;
  end if;

  v_as_of := (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date;

  insert into public.tenant_notifications (building_id, kind, invoice_id)
  values (v_building_id, 'invoice.issued', new.id)
  on conflict (invoice_id) where kind = 'invoice.issued' do nothing
  returning id into v_notification_id;

  if v_notification_id is null then
    return new;
  end if;

  insert into public.tenant_notification_recipients (notification_id, tenant_id, skip_reason)
  select v_notification_id, candidate.tenant_id, candidate.skip_reason
    from public.tenant_invoice_notification_candidates(new.id, v_as_of) candidate
  on conflict (notification_id, tenant_id) do nothing;

  return new;
end;
$$;

revoke all on function public.enqueue_tenant_invoice_notification() from public, anon, authenticated;

drop trigger if exists invoices_enqueue_tenant_notification on public.invoices;
create trigger invoices_enqueue_tenant_notification
  after insert on public.invoices
  for each row execute function public.enqueue_tenant_invoice_notification();

-- ─── Retention: 12 months for events (recipients cascade), pure SQL ─────────
create or replace function public.purge_expired_tenant_notifications(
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
    delete from public.tenant_notifications notification
     where notification.id in (
       select expired.id
         from public.tenant_notifications expired
        where expired.created_at < pg_catalog.now() - interval '12 months'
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

revoke all on function public.purge_expired_tenant_notifications(integer, integer) from public, anon, authenticated;
grant execute on function public.purge_expired_tenant_notifications(integer, integer) to service_role;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid
      from cron.job
     where jobname = 'tenant-notifications-retention'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

-- 19:30 UTC = 02:30 Asia/Ho_Chi_Minh.
select cron.schedule(
  'tenant-notifications-retention',
  '30 19 * * *',
  $job$select public.purge_expired_tenant_notifications();$job$
);

notify pgrst, 'reload schema';
commit;
