-- Tenant notifications V1c: manager announcements to current residents of one building.
-- One publish RPC stores the content, the deduped recipient snapshot, the push send intent
-- (push_fanout_state 'pending', picked up by the V1b dispatcher) and a scoped audit row atomically.
-- Additive and app-compatible. Push still requires the building push flag and the Nitro switch.
-- Rollback: stop publishing from the app (capability or write guard); do not drop tables or delete
-- production data.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ─── Immutable announcement content ─────────────────────────────────────────
create table public.tenant_announcements (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id),
  title text not null check (char_length(btrim(title)) between 1 and 120 and char_length(title) <= 120),
  body text not null check (char_length(btrim(body)) between 1 and 2000 and char_length(body) <= 2000),
  created_by uuid not null references auth.users(id),
  idempotency_key uuid not null unique,
  -- { "mode": "building" | "rooms" | "tenants", "ids": [uuid, ...] } as selected by the manager.
  audience jsonb not null check (
    pg_catalog.jsonb_typeof(audience) = 'object'
    and audience ->> 'mode' in ('building', 'rooms', 'tenants')
  ),
  created_at timestamptz not null default now()
);

create index tenant_announcements_building_created_idx
  on public.tenant_announcements (building_id, created_at desc);

create index tenant_announcements_created_at_idx
  on public.tenant_announcements (created_at);

-- Published content never changes; a correction is a new announcement.
create or replace function public.reject_tenant_announcement_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'TENANT_ANNOUNCEMENT_IMMUTABLE';
end;
$$;

revoke all on function public.reject_tenant_announcement_update() from public, anon, authenticated;

create trigger tenant_announcements_reject_update
  before update on public.tenant_announcements
  for each row execute function public.reject_tenant_announcement_update();

alter table public.tenant_announcements enable row level security;
revoke all on table public.tenant_announcements from public, anon, authenticated;
grant select, insert, delete on table public.tenant_announcements to service_role;

-- ─── Notification events: announcement kind ─────────────────────────────────
-- The N1 kind check is an inline (auto-named) constraint; drop it by shape, not by name.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select constraint_row.conname
      from pg_catalog.pg_constraint constraint_row
     where constraint_row.conrelid = 'public.tenant_notifications'::regclass
       and constraint_row.contype = 'c'
       and pg_catalog.pg_get_constraintdef(constraint_row.oid) like '%kind%'
       and pg_catalog.pg_get_constraintdef(constraint_row.oid) not like '%invoice_id%'
       and pg_catalog.pg_get_constraintdef(constraint_row.oid) not like '%push_fanout_state%'
  loop
    execute pg_catalog.format('alter table public.tenant_notifications drop constraint %I', v_constraint.conname);
  end loop;
end;
$$;

alter table public.tenant_notifications
  add constraint tenant_notifications_kind_check
    check (kind in ('invoice.issued', 'announcement.published'));

alter table public.tenant_notifications
  add column announcement_id uuid null references public.tenant_announcements(id) on delete cascade;

alter table public.tenant_notifications
  add constraint tenant_notifications_announcement_required
    check (kind <> 'announcement.published' or announcement_id is not null),
  add constraint tenant_notifications_invoice_without_announcement
    check (kind <> 'invoice.issued' or announcement_id is null);

create unique index tenant_notifications_announcement_published_uq
  on public.tenant_notifications (announcement_id)
  where kind = 'announcement.published';

-- ─── Residency and account health ───────────────────────────────────────────
-- Same healthy-account rule as tenant_invoice_notification_candidates (N1): active link, tenant
-- role, not soft-deleted. Security definer: reads auth.users.
create or replace function public.tenant_has_portal_account(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.tenant_user_links link
      join auth.users auth_user on auth_user.id = link.auth_user_id
     where link.tenant_id = p_tenant_id
       and link.status = 'active'
       and auth_user.deleted_at is null
       and auth_user.raw_app_meta_data ->> 'role' = 'tenant'
  )
$$;

-- Every (tenant, room) residency in the building on p_as_of: primary of an active, date-bounded
-- contract, or a roommate who has moved in and not out of such a contract. A tenant may appear
-- more than once (e.g. primary in one room and roommate in another); callers dedupe.
create or replace function public.tenant_announcement_residents(p_building_id uuid, p_as_of date)
returns table (tenant_id uuid, room_id uuid, is_primary boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select contract.tenant_id, contract.room_id, true
    from public.contracts contract
    join public.rooms room on room.id = contract.room_id
   where room.building_id = p_building_id
     and contract.status = 'active'
     and contract.start_date <= p_as_of
     and contract.end_date >= p_as_of
  union
  select occupant.tenant_id, contract.room_id, false
    from public.contract_occupants occupant
    join public.contracts contract on contract.id = occupant.contract_id
    join public.rooms room on room.id = contract.room_id
   where room.building_id = p_building_id
     and occupant.move_in_date <= p_as_of
     and occupant.move_out_date is null
     and contract.status = 'active'
     and contract.start_date <= p_as_of
     and contract.end_date >= p_as_of
$$;

create or replace function public.tenant_is_current_resident(p_tenant_id uuid, p_building_id uuid, p_as_of date)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
      select 1
        from public.contracts contract
        join public.rooms room on room.id = contract.room_id
       where contract.tenant_id = p_tenant_id
         and room.building_id = p_building_id
         and contract.status = 'active'
         and contract.start_date <= p_as_of
         and contract.end_date >= p_as_of
    )
    or exists (
      select 1
        from public.contract_occupants occupant
        join public.contracts contract on contract.id = occupant.contract_id
        join public.rooms room on room.id = contract.room_id
       where occupant.tenant_id = p_tenant_id
         and room.building_id = p_building_id
         and occupant.move_in_date <= p_as_of
         and occupant.move_out_date is null
         and contract.status = 'active'
         and contract.start_date <= p_as_of
         and contract.end_date >= p_as_of
    )
$$;

-- ─── Audience: building | rooms | tenants, always intersected with residents ─
-- Rooms must belong to the building. Selected tenants outside the building are simply not
-- residents and never resolve. One row per tenant (primary residency preferred).
create or replace function public.tenant_announcement_audience(p_building_id uuid, p_audience jsonb, p_as_of date)
returns table (tenant_id uuid, room_id uuid, has_portal_account boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mode text;
  v_ids uuid[] := '{}';
begin
  if p_building_id is null or p_as_of is null or p_audience is null
    or pg_catalog.jsonb_typeof(p_audience) <> 'object' then
    raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID';
  end if;

  v_mode := p_audience ->> 'mode';
  if v_mode = 'building' then
    if coalesce(pg_catalog.jsonb_typeof(p_audience -> 'ids'), 'array') <> 'array'
      or coalesce(pg_catalog.jsonb_array_length(p_audience -> 'ids'), 0) > 0 then
      raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID';
    end if;
  elsif v_mode in ('rooms', 'tenants') then
    if coalesce(pg_catalog.jsonb_typeof(p_audience -> 'ids'), '') <> 'array'
      or pg_catalog.jsonb_array_length(p_audience -> 'ids') = 0 then
      raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID';
    end if;
    if exists (
      select 1
        from pg_catalog.jsonb_array_elements(p_audience -> 'ids') element
       where pg_catalog.jsonb_typeof(element) <> 'string'
          or element #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) then
      raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID';
    end if;
    select pg_catalog.array_agg(distinct (element #>> '{}')::uuid)
      into v_ids
      from pg_catalog.jsonb_array_elements(p_audience -> 'ids') element;
  else
    raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID';
  end if;

  if v_mode = 'rooms' and exists (
    select 1
      from pg_catalog.unnest(v_ids) requested(id)
     where not exists (
       select 1
         from public.rooms room
        where room.id = requested.id
          and room.building_id = p_building_id
     )
  ) then
    raise exception 'TENANT_ANNOUNCEMENT_ROOM_OUT_OF_SCOPE';
  end if;

  return query
  select distinct on (resident.tenant_id)
         resident.tenant_id,
         resident.room_id,
         public.tenant_has_portal_account(resident.tenant_id)
    from public.tenant_announcement_residents(p_building_id, p_as_of) resident
   where v_mode = 'building'
      or (v_mode = 'rooms' and resident.room_id = any (v_ids))
      or (v_mode = 'tenants' and resident.tenant_id = any (v_ids))
   order by resident.tenant_id, resident.is_primary desc, resident.room_id;
end;
$$;

-- Manager preview: people only. Device rows are counted, never returned.
create or replace function public.preview_tenant_announcement_audience(p_building_id uuid, p_audience jsonb)
returns table (
  tenant_id uuid,
  full_name text,
  room_id uuid,
  room_number text,
  has_portal_account boolean,
  active_device_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select audience.tenant_id,
         tenant.full_name,
         audience.room_id,
         room.room_number,
         audience.has_portal_account,
         (
           select pg_catalog.count(*)::integer
             from public.tenant_push_subscriptions subscription
            where subscription.tenant_id = audience.tenant_id
              and subscription.status = 'active'
         )
    from public.tenant_announcement_audience(
      p_building_id,
      p_audience,
      (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date
    ) audience
    join public.tenants tenant on tenant.id = audience.tenant_id
    join public.rooms room on room.id = audience.room_id
   order by room.room_number, tenant.full_name, audience.tenant_id
$$;

-- ─── Publish: content + recipients + send intent + audit, one transaction ────
-- Replay: the same idempotency key returns the stored announcement (same actor, building and
-- content), so a double click or network retry never creates a second send. The recipient set is
-- re-resolved here and must equal what the manager previewed; otherwise AUDIENCE_CHANGED and
-- nothing is written (never silently expanded or narrowed).
create or replace function public.publish_tenant_announcement(
  p_actor uuid,
  p_building uuid,
  p_title text,
  p_body text,
  p_audience jsonb,
  p_idempotency_key uuid,
  p_expected_recipient_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.tenant_announcements%rowtype;
  v_notification_id uuid;
  v_announcement_id uuid;
  v_as_of date;
  v_resolved uuid[];
  v_expected uuid[];
  v_has_account boolean[];
  v_recipient_count integer;
  v_in_portal_count integer;
begin
  if p_actor is null or p_building is null or p_idempotency_key is null then
    raise exception 'TENANT_ANNOUNCEMENT_INVALID_ARGUMENTS';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('tenant_announcement:' || p_idempotency_key::text, 0)
  );

  select announcement.* into v_existing
    from public.tenant_announcements announcement
   where announcement.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.building_id <> p_building
      or v_existing.created_by <> p_actor
      or v_existing.title <> p_title
      or v_existing.body <> p_body
      or v_existing.audience <> p_audience then
      raise exception 'TENANT_ANNOUNCEMENT_IDEMPOTENCY_CONFLICT';
    end if;

    select notification.id into v_notification_id
      from public.tenant_notifications notification
     where notification.announcement_id = v_existing.id
       and notification.kind = 'announcement.published';

    return pg_catalog.jsonb_build_object(
      'announcement_id', v_existing.id,
      'notification_id', v_notification_id,
      'replayed', true,
      'recipient_count', (
        select pg_catalog.count(*) from public.tenant_notification_recipients recipient
         where recipient.notification_id = v_notification_id
      ),
      'in_portal_count', (
        select pg_catalog.count(*) from public.tenant_notification_recipients recipient
         where recipient.notification_id = v_notification_id and recipient.skip_reason is null
      ),
      'without_account_count', (
        select pg_catalog.count(*) from public.tenant_notification_recipients recipient
         where recipient.notification_id = v_notification_id and recipient.skip_reason = 'no_portal_account'
      )
    );
  end if;

  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or char_length(p_title) > 120
    or p_body is null or char_length(btrim(p_body)) not between 1 and 2000 or char_length(p_body) > 2000 then
    raise exception 'TENANT_ANNOUNCEMENT_CONTENT_INVALID';
  end if;

  v_as_of := (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date;

  -- Resolve once; the same arrays feed the comparison and the recipient insert.
  select coalesce(pg_catalog.array_agg(audience.tenant_id order by audience.tenant_id), '{}'),
         coalesce(pg_catalog.array_agg(audience.has_portal_account order by audience.tenant_id), '{}')
    into v_resolved, v_has_account
    from public.tenant_announcement_audience(p_building, p_audience, v_as_of) audience;

  select coalesce(pg_catalog.array_agg(distinct expected.id order by expected.id), '{}')
    into v_expected
    from pg_catalog.unnest(coalesce(p_expected_recipient_ids, '{}')) expected(id)
   where expected.id is not null;

  if v_resolved <> v_expected then
    raise exception 'AUDIENCE_CHANGED';
  end if;

  v_recipient_count := coalesce(pg_catalog.cardinality(v_resolved), 0);
  if v_recipient_count = 0 then
    raise exception 'TENANT_ANNOUNCEMENT_NO_RECIPIENTS';
  end if;

  insert into public.tenant_announcements (building_id, title, body, created_by, idempotency_key, audience)
  values (p_building, p_title, p_body, p_actor, p_idempotency_key, p_audience)
  returning id into v_announcement_id;

  insert into public.tenant_notifications (building_id, kind, announcement_id, push_fanout_state)
  values (p_building, 'announcement.published', v_announcement_id, 'pending')
  returning id into v_notification_id;

  insert into public.tenant_notification_recipients (notification_id, tenant_id, skip_reason)
  select v_notification_id,
         resolved.tenant_id,
         case when resolved.has_portal_account then null else 'no_portal_account' end
    -- ROWS FROM, not a schema-qualified two-array unnest: that form is not rewritten by
    -- the parser and fails with 42883.
    from rows from (pg_catalog.unnest(v_resolved), pg_catalog.unnest(v_has_account))
      as resolved(tenant_id, has_portal_account);

  select pg_catalog.count(*)::integer into v_in_portal_count
    from pg_catalog.unnest(v_has_account) account(healthy)
   where account.healthy;

  -- Same transaction: an audit failure rolls back the announcement and every recipient.
  insert into public.audit_events (
    building_id, actor_id, action, entity_type, entity_id, operation_id, before_data, after_data
  ) values (
    p_building, p_actor, 'tenant_announcement.published', 'building', p_building, v_announcement_id,
    null,
    pg_catalog.jsonb_build_object(
      'announcement_id', v_announcement_id,
      'notification_id', v_notification_id,
      'title', p_title,
      'audience_mode', p_audience ->> 'mode',
      'audience_size', coalesce(pg_catalog.jsonb_array_length(p_audience -> 'ids'), 0),
      'recipient_count', v_recipient_count,
      'in_portal_count', v_in_portal_count,
      'without_account_count', v_recipient_count - v_in_portal_count
    )
  );

  return pg_catalog.jsonb_build_object(
    'announcement_id', v_announcement_id,
    'notification_id', v_notification_id,
    'replayed', false,
    'recipient_count', v_recipient_count,
    'in_portal_count', v_in_portal_count,
    'without_account_count', v_recipient_count - v_in_portal_count
  );
end;
$$;

-- ─── History/result aggregation for managers ────────────────────────────────
-- People and devices are separate units; accepted means the push service accepted the message,
-- not that a tenant saw it.
create or replace function public.tenant_announcement_stats(p_announcement_ids uuid[])
returns table (
  announcement_id uuid,
  push_state text,
  recipient_count integer,
  inbox_count integer,
  without_account_count integer,
  read_count integer,
  push_people_count integer,
  push_device_count integer,
  push_accepted_count integer,
  push_failed_count integer,
  push_skipped_count integer,
  push_pending_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select notification.announcement_id,
         notification.push_fanout_state,
         (select pg_catalog.count(*)::integer from public.tenant_notification_recipients recipient
           where recipient.notification_id = notification.id),
         (select pg_catalog.count(*)::integer from public.tenant_notification_recipients recipient
           where recipient.notification_id = notification.id and recipient.skip_reason is null),
         (select pg_catalog.count(*)::integer from public.tenant_notification_recipients recipient
           where recipient.notification_id = notification.id and recipient.skip_reason = 'no_portal_account'),
         (select pg_catalog.count(*)::integer from public.tenant_notification_recipients recipient
           where recipient.notification_id = notification.id and recipient.read_at is not null),
         coalesce(delivery.people, 0),
         coalesce(delivery.devices, 0),
         coalesce(delivery.accepted, 0),
         coalesce(delivery.failed, 0),
         coalesce(delivery.skipped, 0),
         coalesce(delivery.pending, 0)
    from public.tenant_notifications notification
    left join lateral (
      select pg_catalog.count(distinct push_delivery.recipient_id)::integer as people,
             pg_catalog.count(*)::integer as devices,
             (pg_catalog.count(*) filter (where push_delivery.status = 'accepted'))::integer as accepted,
             (pg_catalog.count(*) filter (where push_delivery.status in ('failed', 'expired')))::integer as failed,
             (pg_catalog.count(*) filter (where push_delivery.status = 'skipped'))::integer as skipped,
             (pg_catalog.count(*) filter (where push_delivery.status in ('queued', 'processing')))::integer as pending
        from public.tenant_notification_recipients recipient
        join public.tenant_push_deliveries push_delivery on push_delivery.recipient_id = recipient.id
       where recipient.notification_id = notification.id
    ) delivery on true
   where notification.kind = 'announcement.published'
     and notification.announcement_id = any (p_announcement_ids)
$$;

-- ─── Send-time recheck: residency for announcements ─────────────────────────
-- Redefines the V1b recheck (20261203090000) unchanged except for one branch: a queued
-- announcement push is skipped when the recipient no longer lives in the building (moved out or
-- contract ended). The inbox entry stays readable; only the new alert is not sent.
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
           when notification.kind = 'announcement.published'
             and not public.tenant_is_current_resident(
               recipient.tenant_id,
               notification.building_id,
               (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date
             ) then 'not_resident'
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

-- ─── Retention: announcements follow the 12-month inbox retention ───────────
-- Same signature as N1. Expired announcements are deleted too (their events cascade), so no
-- announcement content outlives its inbox entries.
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

  for v_batch in 1..p_max_batches loop
    delete from public.tenant_announcements announcement
     where announcement.id in (
       select expired.id
         from public.tenant_announcements expired
        where expired.created_at < pg_catalog.now() - interval '12 months'
        order by expired.created_at
        limit p_batch_size
     );
    get diagnostics v_deleted = row_count;
    exit when v_deleted < p_batch_size;
  end loop;

  return v_total;
end;
$$;

-- ─── Privileges ─────────────────────────────────────────────────────────────
revoke all on function public.tenant_has_portal_account(uuid) from public, anon, authenticated;
revoke all on function public.tenant_is_current_resident(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.tenant_announcement_residents(uuid, date) from public, anon, authenticated;
revoke all on function public.tenant_announcement_audience(uuid, jsonb, date) from public, anon, authenticated;
revoke all on function public.preview_tenant_announcement_audience(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.publish_tenant_announcement(uuid, uuid, text, text, jsonb, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.tenant_announcement_stats(uuid[]) from public, anon, authenticated;
revoke all on function public.tenant_push_delivery_send_checks(uuid[]) from public, anon, authenticated;
revoke all on function public.purge_expired_tenant_notifications(integer, integer) from public, anon, authenticated;

grant execute on function public.tenant_has_portal_account(uuid) to service_role;
grant execute on function public.tenant_is_current_resident(uuid, uuid, date) to service_role;
grant execute on function public.tenant_announcement_residents(uuid, date) to service_role;
grant execute on function public.tenant_announcement_audience(uuid, jsonb, date) to service_role;
grant execute on function public.preview_tenant_announcement_audience(uuid, jsonb) to service_role;
grant execute on function public.publish_tenant_announcement(uuid, uuid, text, text, jsonb, uuid, uuid[]) to service_role;
grant execute on function public.tenant_announcement_stats(uuid[]) to service_role;
grant execute on function public.tenant_push_delivery_send_checks(uuid[]) to service_role;
grant execute on function public.purge_expired_tenant_notifications(integer, integer) to service_role;

notify pgrst, 'reload schema';
commit;
