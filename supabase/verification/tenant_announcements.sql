-- Read-only verification for 20261204090000_tenant_announcements.sql.
-- Run after applying the migration (cloud SQL editor or psql as postgres). Every fixture row is
-- created inside this transaction and rolled back; nothing is sent (no dispatcher call).
begin;
set local statement_timeout = '60s';

do $verify$
declare
  v_missing text;
begin
  if not exists (
    select 1 from pg_catalog.pg_class c
     where c.oid = pg_catalog.to_regclass('public.tenant_announcements') and c.relrowsecurity
  ) then
    raise exception 'TENANT_ANNOUNCEMENT_RLS_MISSING';
  end if;
  if exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = 'tenant_announcements') then
    raise exception 'TENANT_ANNOUNCEMENT_UNEXPECTED_POLICY';
  end if;
  if pg_catalog.has_table_privilege('anon', 'public.tenant_announcements', 'select, insert, update, delete')
    or pg_catalog.has_table_privilege('authenticated', 'public.tenant_announcements', 'select, insert, update, delete')
    or pg_catalog.has_table_privilege('service_role', 'public.tenant_announcements', 'update') then
    raise exception 'TENANT_ANNOUNCEMENT_PRIVILEGE';
  end if;

  foreach v_missing in array array[
    'public.tenant_has_portal_account(uuid)',
    'public.tenant_is_current_resident(uuid, uuid, date)',
    'public.tenant_announcement_residents(uuid, date)',
    'public.tenant_announcement_audience(uuid, jsonb, date)',
    'public.preview_tenant_announcement_audience(uuid, jsonb)',
    'public.publish_tenant_announcement(uuid, uuid, text, text, jsonb, uuid, uuid[])',
    'public.tenant_announcement_stats(uuid[])',
    'public.tenant_push_delivery_send_checks(uuid[])'
  ] loop
    if pg_catalog.to_regprocedure(v_missing) is null then
      raise exception 'TENANT_ANNOUNCEMENT_FUNCTION_MISSING %', v_missing;
    end if;
    if pg_catalog.has_function_privilege('anon', v_missing, 'execute')
      or pg_catalog.has_function_privilege('authenticated', v_missing, 'execute')
      or not pg_catalog.has_function_privilege('service_role', v_missing, 'execute') then
      raise exception 'TENANT_ANNOUNCEMENT_FUNCTION_PRIVILEGE %', v_missing;
    end if;
  end loop;

  if not exists (
    select 1 from pg_catalog.pg_constraint c
     where c.conrelid = 'public.tenant_notifications'::regclass
       and c.conname = 'tenant_notifications_kind_check'
       and pg_catalog.pg_get_constraintdef(c.oid) like '%announcement.published%'
  ) then
    raise exception 'TENANT_ANNOUNCEMENT_KIND_CHECK_MISSING';
  end if;
  if (
    select pg_catalog.count(*) from pg_catalog.pg_constraint c
     where c.conrelid = 'public.tenant_notifications'::regclass
       and c.contype = 'c'
       and pg_catalog.pg_get_constraintdef(c.oid) like '%kind%'
       and pg_catalog.pg_get_constraintdef(c.oid) not like '%invoice_id%'
       and pg_catalog.pg_get_constraintdef(c.oid) not like '%announcement_id%'
  ) <> 1 then
    raise exception 'TENANT_ANNOUNCEMENT_OLD_KIND_CHECK_LEFT';
  end if;
end;
$verify$;

do $verify$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_suffix text := pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_phone_seed text := pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 10000))::integer::text, 4, '0');
  v_building uuid := gen_random_uuid();
  v_other_building uuid := gen_random_uuid();
  v_room_a uuid := gen_random_uuid();
  v_room_b uuid := gen_random_uuid();
  v_other_room uuid := gen_random_uuid();
  v_contract_a uuid := gen_random_uuid();
  v_contract_b uuid := gen_random_uuid();
  v_other_contract uuid := gen_random_uuid();
  v_primary uuid := gen_random_uuid();
  v_roommate uuid := gen_random_uuid();
  v_primary_b uuid := gen_random_uuid();
  v_moved_out uuid := gen_random_uuid();
  v_future uuid := gen_random_uuid();
  v_other_tenant uuid := gen_random_uuid();
  v_auth_user uuid := gen_random_uuid();
  v_disabled_auth_user uuid := gen_random_uuid();
  v_actor uuid;
  v_key uuid := gen_random_uuid();
  v_result jsonb;
  v_replay jsonb;
  v_ids uuid[];
  v_count integer;
  v_reason text;
  v_notification uuid;
  v_subscription uuid := gen_random_uuid();
  v_delivery uuid := gen_random_uuid();
  v_raised boolean;
begin
  select u.id into v_actor from auth.users u order by u.created_at limit 1;
  if v_actor is null then raise exception 'TENANT_ANNOUNCEMENT_NO_ACTOR_FIXTURE'; end if;

  insert into public.buildings (id, name, code, slug, address) values
    (v_building, 'Announcement check ' || v_suffix, 'TAN' || v_suffix, 'tan-' || v_suffix, 'Verification fixture'),
    (v_other_building, 'Announcement other ' || v_suffix, 'TAO' || v_suffix, 'tao-' || v_suffix, 'Verification fixture');

  insert into public.tenants (id, code, full_name, phone) values
    (v_primary, 'TA-' || v_suffix || '-1', 'Announcement primary', '0197' || v_phone_seed || '001'),
    (v_roommate, 'TA-' || v_suffix || '-2', 'Announcement roommate', '0197' || v_phone_seed || '002'),
    (v_primary_b, 'TA-' || v_suffix || '-3', 'Announcement primary B', '0197' || v_phone_seed || '003'),
    (v_moved_out, 'TA-' || v_suffix || '-4', 'Announcement moved out', '0197' || v_phone_seed || '004'),
    (v_future, 'TA-' || v_suffix || '-5', 'Announcement future', '0197' || v_phone_seed || '005'),
    (v_other_tenant, 'TA-' || v_suffix || '-6', 'Announcement other building', '0197' || v_phone_seed || '006');

  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (v_auth_user, 'authenticated', 'authenticated', 'ta-' || v_suffix || '@verification.invalid',
      '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
    (v_disabled_auth_user, 'authenticated', 'authenticated', 'ta-off-' || v_suffix || '@verification.invalid',
      '{"role":"tenant"}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());
  insert into public.tenant_user_links (auth_user_id, tenant_id, status) values
    (v_auth_user, v_roommate, 'active'),
    (v_disabled_auth_user, v_primary_b, 'disabled');

  insert into public.rooms (id, building_id, code, room_number, slug) values
    (v_room_a, v_building, 'TA-' || v_suffix || '-A', 'A', 'ta-' || v_suffix || '-a'),
    (v_room_b, v_building, 'TA-' || v_suffix || '-B', 'B', 'ta-' || v_suffix || '-b'),
    (v_other_room, v_other_building, 'TA-' || v_suffix || '-O', 'O', 'ta-' || v_suffix || '-o');

  insert into public.contracts (id, building_id, room_id, tenant_id, contract_code, start_date, end_date, monthly_rent, deposit, status) values
    (v_contract_a, v_building, v_room_a, v_primary, 'TA-' || v_suffix || '-A', v_today - 60, v_today + 300, 0, 0, 'active'),
    (v_contract_b, v_building, v_room_b, v_primary_b, 'TA-' || v_suffix || '-B', v_today - 60, v_today + 300, 0, 0, 'active'),
    (v_other_contract, v_other_building, v_other_room, v_other_tenant, 'TA-' || v_suffix || '-O', v_today - 60, v_today + 300, 0, 0, 'active');

  -- Primary also listed as occupant of its own contract (dedupe), roommate current, one moved out,
  -- one moving in later.
  insert into public.contract_occupants (contract_id, tenant_id, role, move_in_date, move_out_date) values
    (v_contract_a, v_primary, 'primary', v_today - 60, null),
    (v_contract_a, v_roommate, 'roommate', v_today - 30, null),
    (v_contract_a, v_moved_out, 'roommate', v_today - 30, v_today - 1),
    (v_contract_a, v_future, 'roommate', v_today + 10, null);

  -- TENANT_ANNOUNCEMENT_AUDIENCE_DEDUPE / _DATES: whole building = primary, roommate, primary B.
  select pg_catalog.array_agg(a.tenant_id order by a.tenant_id) into v_ids
    from public.tenant_announcement_audience(v_building, '{"mode":"building","ids":[]}'::jsonb, v_today) a;
  if v_ids is distinct from (select pg_catalog.array_agg(id order by id) from pg_catalog.unnest(array[v_primary, v_roommate, v_primary_b]) id) then
    raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_DEDUPE actual=%', v_ids;
  end if;
  if v_moved_out = any (v_ids) or v_future = any (v_ids) or v_other_tenant = any (v_ids) then
    raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_DATES actual=%', v_ids;
  end if;

  -- Rooms and tenants filters.
  select pg_catalog.count(*) into v_count
    from public.tenant_announcement_audience(v_building, pg_catalog.jsonb_build_object('mode', 'rooms', 'ids', pg_catalog.jsonb_build_array(v_room_b)), v_today);
  if v_count <> 1 then raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_ROOMS count=%', v_count; end if;
  select pg_catalog.count(*) into v_count
    from public.tenant_announcement_audience(v_building, pg_catalog.jsonb_build_object('mode', 'tenants', 'ids', pg_catalog.jsonb_build_array(v_roommate, v_other_tenant)), v_today);
  if v_count <> 1 then raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_TENANTS count=%', v_count; end if;

  -- TENANT_ANNOUNCEMENT_ROOM_SCOPE: a room of another building is rejected.
  v_raised := false;
  begin
    perform 1 from public.tenant_announcement_audience(v_building, pg_catalog.jsonb_build_object('mode', 'rooms', 'ids', pg_catalog.jsonb_build_array(v_other_room)), v_today);
  exception when others then
    v_raised := sqlerrm = 'TENANT_ANNOUNCEMENT_ROOM_OUT_OF_SCOPE';
  end;
  if not v_raised then raise exception 'TENANT_ANNOUNCEMENT_ROOM_SCOPE not rejected'; end if;

  -- TENANT_ANNOUNCEMENT_AUDIENCE_CHANGED: expected set differs → nothing written.
  v_raised := false;
  begin
    perform public.publish_tenant_announcement(v_actor, v_building, 'Kiểm tra', 'Nội dung kiểm tra',
      '{"mode":"building","ids":[]}'::jsonb, gen_random_uuid(), array[v_primary, v_roommate]);
  exception when others then
    v_raised := sqlerrm = 'AUDIENCE_CHANGED';
  end;
  if not v_raised then raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_CHANGED not raised'; end if;
  select pg_catalog.count(*) into v_count from public.tenant_announcements a where a.building_id = v_building;
  if v_count <> 0 then raise exception 'TENANT_ANNOUNCEMENT_AUDIENCE_CHANGED wrote rows=%', v_count; end if;

  -- Publish with the previewed set.
  v_result := public.publish_tenant_announcement(v_actor, v_building, 'Kiểm tra', 'Nội dung kiểm tra',
    '{"mode":"building","ids":[]}'::jsonb, v_key, array[v_roommate, v_primary_b, v_primary, v_primary]);
  if (v_result ->> 'recipient_count')::integer <> 3 or (v_result ->> 'in_portal_count')::integer <> 1 then
    raise exception 'TENANT_ANNOUNCEMENT_PUBLISH_COUNTS result=%', v_result;
  end if;
  v_notification := (v_result ->> 'notification_id')::uuid;

  -- TENANT_ANNOUNCEMENT_NO_ACCOUNT: missing and disabled accounts are recorded, not in inbox.
  select pg_catalog.count(*) into v_count from public.tenant_notification_recipients r
   where r.notification_id = v_notification and r.skip_reason = 'no_portal_account'
     and r.tenant_id in (v_primary, v_primary_b);
  if v_count <> 2 then raise exception 'TENANT_ANNOUNCEMENT_NO_ACCOUNT count=%', v_count; end if;
  select r.skip_reason into v_reason from public.tenant_notification_recipients r
   where r.notification_id = v_notification and r.tenant_id = v_roommate;
  if v_reason is not null then raise exception 'TENANT_ANNOUNCEMENT_NO_ACCOUNT healthy skipped=%', v_reason; end if;

  if not exists (
    select 1 from public.tenant_notifications n
     where n.id = v_notification and n.kind = 'announcement.published' and n.push_fanout_state = 'pending'
  ) then
    raise exception 'TENANT_ANNOUNCEMENT_SEND_INTENT_MISSING';
  end if;
  if not exists (
    select 1 from public.audit_events e
     where e.action = 'tenant_announcement.published' and e.building_id = v_building
       and e.after_data ->> 'announcement_id' = v_result ->> 'announcement_id'
  ) then
    raise exception 'TENANT_ANNOUNCEMENT_AUDIT_MISSING';
  end if;

  -- TENANT_ANNOUNCEMENT_REPLAY: same key returns the same announcement, no second event.
  v_replay := public.publish_tenant_announcement(v_actor, v_building, 'Kiểm tra', 'Nội dung kiểm tra',
    '{"mode":"building","ids":[]}'::jsonb, v_key, array[v_primary]);
  if v_replay ->> 'announcement_id' <> v_result ->> 'announcement_id' or not (v_replay ->> 'replayed')::boolean then
    raise exception 'TENANT_ANNOUNCEMENT_REPLAY result=%', v_replay;
  end if;
  select pg_catalog.count(*) into v_count from public.tenant_announcements a where a.building_id = v_building;
  if v_count <> 1 then raise exception 'TENANT_ANNOUNCEMENT_REPLAY rows=%', v_count; end if;

  -- Immutable content.
  v_raised := false;
  begin
    update public.tenant_announcements set title = 'Đổi' where id = (v_result ->> 'announcement_id')::uuid;
  exception when others then
    v_raised := sqlerrm = 'TENANT_ANNOUNCEMENT_IMMUTABLE';
  end;
  if not v_raised then raise exception 'TENANT_ANNOUNCEMENT_IMMUTABLE not enforced'; end if;

  -- TENANT_ANNOUNCEMENT_SEND_CHECK: a roommate who moves out before the push is sent is skipped.
  insert into public.building_tenant_notification_settings (building_id, invoice_notifications_enabled, push_enabled)
  values (v_building, false, true);
  insert into public.tenant_push_subscriptions (id, auth_user_id, tenant_id, endpoint, p256dh, auth_secret)
  values (v_subscription, v_auth_user, v_roommate, 'https://fcm.googleapis.com/fcm/send/ta-' || v_suffix, 'p256dh', 'auth');
  insert into public.tenant_push_deliveries (id, recipient_id, subscription_id, binding_version, status, next_attempt_at)
  select v_delivery, r.id, v_subscription, 1, 'queued', pg_catalog.now()
    from public.tenant_notification_recipients r
   where r.notification_id = v_notification and r.tenant_id = v_roommate;

  select c.skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]) c;
  if v_reason is not null then raise exception 'TENANT_ANNOUNCEMENT_SEND_CHECK resident skipped=%', v_reason; end if;

  update public.contract_occupants set move_out_date = v_today
   where contract_id = v_contract_a and tenant_id = v_roommate;
  select c.skip_reason into v_reason from public.tenant_push_delivery_send_checks(array[v_delivery]) c;
  if v_reason is distinct from 'not_resident' then
    raise exception 'TENANT_ANNOUNCEMENT_SEND_CHECK moved out reason=%', v_reason;
  end if;

  -- Stats count people and devices separately.
  select s.push_device_count into v_count
    from public.tenant_announcement_stats(array[(v_result ->> 'announcement_id')::uuid]) s;
  if v_count <> 1 then raise exception 'TENANT_ANNOUNCEMENT_STATS devices=%', v_count; end if;
end;
$verify$;

rollback;
