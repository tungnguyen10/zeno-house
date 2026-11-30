-- QA building clone: copy one real building into a QA building (`is_qa`) with fake tenants so QA can
-- test invoice issuing, tenant notifications and Web Push on the shared production database.
-- Inventory and per-trigger decisions: docs/changes/qa-building-clone/verification.md.
-- Additive and app-compatible: two nullable/defaulted columns, one guard trigger, one service_role RPC.
-- Rollback: stop calling the RPC from the app; do not drop columns or delete QA buildings with SQL.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ─── QA marker ──────────────────────────────────────────────────────────────
alter table public.buildings
  add column if not exists is_qa boolean not null default false,
  add column if not exists qa_source_building_id uuid null references public.buildings(id) on delete set null;

alter table public.buildings
  add constraint buildings_qa_source_requires_qa
    check (qa_source_building_id is null or is_qa);

create index if not exists buildings_qa_source_building_id_idx
  on public.buildings (qa_source_building_id)
  where qa_source_building_id is not null;

-- `is_qa` is fixed at insert: a QA building can never become real (true→false) and a real building can
-- never be made writable from local development (false→true). The source link may only be cleared,
-- which is what `on delete set null` does when the source building is removed.
create or replace function public.buildings_lock_qa_flag()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.is_qa is distinct from old.is_qa then
    raise exception 'QA_BUILDING_FLAG_LOCKED' using errcode = '23514';
  end if;
  if new.qa_source_building_id is distinct from old.qa_source_building_id
    and new.qa_source_building_id is not null then
    raise exception 'QA_BUILDING_FLAG_LOCKED' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.buildings_lock_qa_flag() from public, anon, authenticated;

drop trigger if exists buildings_lock_qa_flag on public.buildings;
create trigger buildings_lock_qa_flag
  before update on public.buildings
  for each row execute function public.buildings_lock_qa_flag();

-- ─── Clone ──────────────────────────────────────────────────────────────────
-- One transaction: any failure leaves nothing behind. Every copied row gets a fresh id recorded in a
-- transaction-local map (old id → new id); children are copied by joining that map, so a row whose
-- parent was not selected is never copied with a reference back to the source building.
-- Insert triggers that matter (see verification.md):
--   * invoices_enqueue_email_delivery: suppressed by writing auto_send_enabled = false first.
--   * invoices_enqueue_tenant_notification: suppressed by never creating a
--     building_tenant_notification_settings row for the QA building.
--   * billing_period_closed_guard (invoice_payments): closed periods are inserted as 'collecting' and
--     closed after payments are copied.
--   * checkout_charge_append_scope / checkout ledger: checkout links are stripped, payments become cash.
--   * a_contract_payments_renewed_lock: receipts of renewed contracts are not copied.
-- Replay with the same idempotency key returns the same QA building.
create or replace function public.clone_building_for_qa(
  p_actor uuid,
  p_source_building uuid,
  p_name text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_op public.audit_operations%rowtype;
  v_source public.buildings%rowtype;
  v_name text := pg_catalog.btrim(coalesce(p_name, ''));
  v_qa_id uuid := pg_catalog.gen_random_uuid();
  v_op_id uuid := pg_catalog.gen_random_uuid();
  v_event_id uuid;
  v_short text;
  v_slug text;
  v_code text;
  v_rows bigint;
  v_counts jsonb := '{}'::jsonb;
  v_tenant record;
  v_tenant_count integer := 0;
  v_phone text;
  v_attempt integer;
begin
  if p_actor is null or p_source_building is null or p_idempotency_key is null then
    raise exception 'QA_CLONE_INVALID_ARGUMENTS' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('building.qa_clone:' || p_idempotency_key::text, 0)
  );
  v_key := 'building.qa_clone:' || p_idempotency_key::text;

  select operation.* into v_op
    from public.audit_operations operation
   where operation.idempotency_key = v_key;

  if found then
    if v_op.actor_id is distinct from p_actor
      or v_op.entity_id is null
      or (v_op.intent_data ->> 'source_building_id') is distinct from p_source_building::text
      or (v_op.intent_data ->> 'name') is distinct from v_name
      or not exists (
        select 1 from public.buildings qa_building
         where qa_building.id = v_op.entity_id and qa_building.is_qa
      ) then
      raise exception 'QA_CLONE_IDEMPOTENCY_CONFLICT' using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object(
      'building_id', v_op.entity_id,
      'source_building_id', p_source_building,
      'replayed', true,
      'counts', coalesce(v_op.outcome_data -> 'counts', '{}'::jsonb)
    );
  end if;

  if pg_catalog.char_length(v_name) not between 2 and 100 or pg_catalog.strpos(v_name, 'QA') = 0 then
    raise exception 'QA_CLONE_NAME_INVALID' using errcode = '22023';
  end if;

  select building.* into v_source
    from public.buildings building
   where building.id = p_source_building
   for share;
  if not found then
    raise exception 'QA_CLONE_SOURCE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_source.is_qa then
    raise exception 'QA_CLONE_SOURCE_IS_QA' using errcode = '22023';
  end if;

  -- Building slug and code are globally unique; room codes derive from the building code.
  v_short := pg_catalog.left(pg_catalog.replace(v_qa_id::text, '-', ''), 8);
  v_slug := 'qa-' || pg_catalog.left(v_source.slug, 80) || '-' || v_short;
  v_code := 'qa' || v_short;

  -- ── Id map ────────────────────────────────────────────────────────────────
  create temporary table if not exists qa_clone_map (
    kind text not null,
    old_id uuid primary key,
    new_id uuid not null unique,
    seq integer
  ) on commit drop;
  truncate pg_temp.qa_clone_map;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id) values ('building', v_source.id, v_qa_id);

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'service_catalog', catalog_item.id, pg_catalog.gen_random_uuid()
    from public.service_catalog catalog_item
   where catalog_item.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'building_service', service.id, pg_catalog.gen_random_uuid()
    from public.building_services service
   where service.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'building_inventory_template', template.id, pg_catalog.gen_random_uuid()
    from public.building_inventory_templates template
   where template.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'room', room.id, pg_catalog.gen_random_uuid()
    from public.rooms room
   where room.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'room_inventory_item', item.id, pg_catalog.gen_random_uuid()
    from public.room_inventory_items item
    join pg_temp.qa_clone_map m on m.old_id = item.room_id and m.kind = 'room';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'meter_device', device.id, pg_catalog.gen_random_uuid()
    from public.meter_devices device
    join pg_temp.qa_clone_map m on m.old_id = device.room_id and m.kind = 'room'
   where device.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'billing_period', period.id, pg_catalog.gen_random_uuid()
    from public.billing_periods period
   where period.building_id = v_source.id;

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'invoice', invoice.id, pg_catalog.gen_random_uuid()
    from public.invoices invoice
    join pg_temp.qa_clone_map m on m.old_id = invoice.billing_period_id and m.kind = 'billing_period';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'billing_incidental_charge', incidental.id, pg_catalog.gen_random_uuid()
    from public.billing_incidental_charges incidental
    join pg_temp.qa_clone_map m on m.old_id = incidental.billing_period_id and m.kind = 'billing_period';

  -- Contracts: every active one plus every one referenced by a cloned invoice or incidental charge.
  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'contract', contract.id, pg_catalog.gen_random_uuid()
    from public.contracts contract
    join pg_temp.qa_clone_map room_map on room_map.old_id = contract.room_id and room_map.kind = 'room'
   where contract.building_id = v_source.id
     and (
       contract.status = 'active'
       or exists (
         select 1 from public.invoices invoice
           join pg_temp.qa_clone_map m on m.old_id = invoice.id and m.kind = 'invoice'
          where invoice.contract_id = contract.id
       )
       or exists (
         select 1 from public.billing_incidental_charges incidental
           join pg_temp.qa_clone_map m on m.old_id = incidental.id and m.kind = 'billing_incidental_charge'
          where incidental.contract_id = contract.id
       )
     );

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'contract_occupant', occupant.id, pg_catalog.gen_random_uuid()
    from public.contract_occupants occupant
    join pg_temp.qa_clone_map m on m.old_id = occupant.contract_id and m.kind = 'contract';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'contract_service', service.id, pg_catalog.gen_random_uuid()
    from public.contract_services service
    join pg_temp.qa_clone_map m on m.old_id = service.contract_id and m.kind = 'contract';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'contract_payment', payment.id, pg_catalog.gen_random_uuid()
    from public.contract_payments payment
    join public.contracts contract on contract.id = payment.contract_id
    join pg_temp.qa_clone_map m on m.old_id = payment.contract_id and m.kind = 'contract'
   where contract.status <> 'renewed';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'contract_inventory_item', item.id, pg_catalog.gen_random_uuid()
    from public.contract_inventory_items item
    join pg_temp.qa_clone_map m on m.old_id = item.contract_id and m.kind = 'contract';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'meter_reading', reading.id, pg_catalog.gen_random_uuid()
    from public.meter_readings reading
    join pg_temp.qa_clone_map room_map on room_map.old_id = reading.room_id and room_map.kind = 'room'
   where reading.building_id = v_source.id
     and (
       reading.contract_id is null
       or exists (
         select 1 from pg_temp.qa_clone_map m
          where m.old_id = reading.contract_id and m.kind = 'contract'
       )
     );

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'billing_utility_usage', utility_usage.id, pg_catalog.gen_random_uuid()
    from public.billing_utility_usages utility_usage
    join pg_temp.qa_clone_map period_map on period_map.old_id = utility_usage.billing_period_id and period_map.kind = 'billing_period'
    join pg_temp.qa_clone_map room_map on room_map.old_id = utility_usage.room_id and room_map.kind = 'room';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'invoice_charge', charge.id, pg_catalog.gen_random_uuid()
    from public.invoice_charges charge
    join pg_temp.qa_clone_map m on m.old_id = charge.invoice_id and m.kind = 'invoice';

  insert into pg_temp.qa_clone_map (kind, old_id, new_id)
  select 'invoice_payment', payment.id, pg_catalog.gen_random_uuid()
    from public.invoice_payments payment
    join pg_temp.qa_clone_map m on m.old_id = payment.invoice_id and m.kind = 'invoice';

  -- The same real tenant always maps to the same fake tenant, numbered in creation order.
  insert into pg_temp.qa_clone_map (kind, old_id, new_id, seq)
  select 'tenant', tenant.id, pg_catalog.gen_random_uuid(),
         (pg_catalog.row_number() over (order by tenant.created_at, tenant.id))::integer
    from public.tenants tenant
   where tenant.id in (
     select contract.tenant_id
       from public.contracts contract
       join pg_temp.qa_clone_map m on m.old_id = contract.id and m.kind = 'contract'
     union
     select occupant.tenant_id
       from public.contract_occupants occupant
       join pg_temp.qa_clone_map m on m.old_id = occupant.id and m.kind = 'contract_occupant'
     union
     select invoice.tenant_id
       from public.invoices invoice
       join pg_temp.qa_clone_map m on m.old_id = invoice.id and m.kind = 'invoice'
   );

  -- ── Building and configuration ──────────────────────────────────────────────
  insert into public.buildings (
    id, slug, code, name, address, description, status,
    owner_name, owner_phone, owner_email, created_by, owner_user_id,
    electricity_pricing_type, default_electricity_rate, water_pricing_type, default_water_rate,
    meter_reading_day, billing_generation_day, payment_due_day, grace_period_days,
    operational_start_year, operational_start_month, is_hidden, is_qa, qa_source_building_id
  ) values (
    v_qa_id, v_slug, v_code, v_name, v_source.address, v_source.description, 'active',
    v_source.owner_name, v_source.owner_phone, v_source.owner_email, p_actor, v_source.owner_user_id,
    v_source.electricity_pricing_type, v_source.default_electricity_rate,
    v_source.water_pricing_type, v_source.default_water_rate,
    v_source.meter_reading_day, v_source.billing_generation_day, v_source.payment_due_day,
    v_source.grace_period_days, v_source.operational_start_year, v_source.operational_start_month,
    false, true, v_source.id
  );

  -- Must precede every invoice insert: the email outbox trigger reads this row.
  insert into public.building_invoice_email_settings (building_id, auto_send_enabled, updated_by)
  values (v_qa_id, false, p_actor);

  insert into public.service_catalog (
    id, code, name, pricing_type, unit, description, is_active, sort_order, building_id, default_amount
  )
  select m.new_id, 'qa-' || v_short || '-' || catalog_item.code, catalog_item.name, catalog_item.pricing_type, catalog_item.unit,
         catalog_item.description, catalog_item.is_active, catalog_item.sort_order, v_qa_id, catalog_item.default_amount
    from public.service_catalog catalog_item
    join pg_temp.qa_clone_map m on m.old_id = catalog_item.id and m.kind = 'service_catalog';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('service_catalog', v_rows);

  insert into public.building_services (
    id, building_id, catalog_id, default_amount, pricing_type, is_active, sort_order
  )
  select m.new_id, v_qa_id, coalesce(catalog_map.new_id, service.catalog_id), service.default_amount,
         service.pricing_type, service.is_active, service.sort_order
    from public.building_services service
    join pg_temp.qa_clone_map m on m.old_id = service.id and m.kind = 'building_service'
    left join pg_temp.qa_clone_map catalog_map on catalog_map.old_id = service.catalog_id and catalog_map.kind = 'service_catalog';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('building_service', v_rows);

  -- QR/logo paths point at the source building's Storage objects; the invoice profile service only
  -- deletes superseded files under the editing building's own prefix.
  insert into public.building_invoice_profiles (
    building_id, bank_name, account_holder, account_number, transfer_content_template,
    qr_image_path, logo_image_path, legacy_backfilled_at, updated_by
  )
  select v_qa_id, profile.bank_name, profile.account_holder, profile.account_number,
         profile.transfer_content_template, profile.qr_image_path, profile.logo_image_path,
         profile.legacy_backfilled_at, p_actor
    from public.building_invoice_profiles profile
   where profile.building_id = v_source.id;

  insert into public.building_contract_profiles (
    building_id, lessor_full_name, lessor_date_of_birth, lessor_permanent_address, lessor_id_number,
    lessor_id_issued_date, lessor_id_issued_place, lessor_phone, lessor_email, brand_name,
    default_term_months, default_deposit_months, notice_days, deposit_refund_days, renewal_months,
    extra_occupant_fee, drilling_fee, fingerprint_reset_fee, signed_copies, copies_per_party, updated_by
  )
  select v_qa_id, profile.lessor_full_name, profile.lessor_date_of_birth, profile.lessor_permanent_address,
         profile.lessor_id_number, profile.lessor_id_issued_date, profile.lessor_id_issued_place,
         profile.lessor_phone, profile.lessor_email, profile.brand_name, profile.default_term_months,
         profile.default_deposit_months, profile.notice_days, profile.deposit_refund_days,
         profile.renewal_months, profile.extra_occupant_fee, profile.drilling_fee,
         profile.fingerprint_reset_fee, profile.signed_copies, profile.copies_per_party, p_actor
    from public.building_contract_profiles profile
   where profile.building_id = v_source.id;

  insert into public.building_inventory_templates (
    id, building_id, name, quantity, condition, unit_value, note, sort_order
  )
  select m.new_id, v_qa_id, template.name, template.quantity, template.condition, template.unit_value,
         template.note, template.sort_order
    from public.building_inventory_templates template
    join pg_temp.qa_clone_map m on m.old_id = template.id and m.kind = 'building_inventory_template';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('building_inventory_template', v_rows);

  insert into public.user_building_assignments (user_id, building_id, can_delete_master_data, created_by)
  select assignment.user_id, v_qa_id, assignment.can_delete_master_data, p_actor
    from public.user_building_assignments assignment
   where assignment.building_id = v_source.id;
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('user_building_assignments', v_rows);

  -- ── Rooms ───────────────────────────────────────────────────────────────────
  insert into public.rooms (
    id, building_id, room_number, slug, code, floor, status, monthly_rent, area, description
  )
  select m.new_id, v_qa_id, room.room_number, room.slug, v_code || '-' || room.slug, room.floor,
         room.status, room.monthly_rent, room.area, room.description
    from public.rooms room
    join pg_temp.qa_clone_map m on m.old_id = room.id and m.kind = 'room';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('room', v_rows);

  insert into public.room_inventory_items (
    id, room_id, name, quantity, condition, unit_value, note, sort_order
  )
  select m.new_id, room_map.new_id, item.name, item.quantity, item.condition, item.unit_value, item.note,
         item.sort_order
    from public.room_inventory_items item
    join pg_temp.qa_clone_map m on m.old_id = item.id and m.kind = 'room_inventory_item'
    join pg_temp.qa_clone_map room_map on room_map.old_id = item.room_id and room_map.kind = 'room';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('room_inventory_item', v_rows);

  insert into public.meter_devices (
    id, building_id, room_id, meter_type, meter_code, start_reading, end_reading, installed_at,
    removed_at, status, notes
  )
  select m.new_id, v_qa_id, room_map.new_id, device.meter_type, device.meter_code, device.start_reading,
         device.end_reading, device.installed_at, device.removed_at, device.status, device.notes
    from public.meter_devices device
    join pg_temp.qa_clone_map m on m.old_id = device.id and m.kind = 'meter_device'
    join pg_temp.qa_clone_map room_map on room_map.old_id = device.room_id and room_map.kind = 'room';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('meter_device', v_rows);

  -- ── Fake tenants ────────────────────────────────────────────────────────────
  -- No identity number, documents, birth date or address. `01` + 8 digits is a valid 10-digit
  -- number in the app's format that is no longer assigned to Vietnamese mobiles.
  for v_tenant in
    select m.new_id, m.seq, tenant.status
      from pg_temp.qa_clone_map m
      join public.tenants tenant on tenant.id = m.old_id
     where m.kind = 'tenant'
     order by m.seq
  loop
    v_attempt := 0;
    loop
      v_attempt := v_attempt + 1;
      v_phone := '01' || pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 100000000))::bigint::text, 8, '0');
      exit when not exists (select 1 from public.tenants existing where existing.phone = v_phone);
      if v_attempt >= 50 then
        raise exception 'QA_CLONE_PHONE_EXHAUSTED';
      end if;
    end loop;

    insert into public.tenants (id, full_name, phone, email, code, status, notes)
    values (
      v_tenant.new_id,
      'QA Người thuê ' || v_tenant.seq,
      v_phone,
      'qa+' || v_short || '-' || v_tenant.seq || '@zenohouse.invalid',
      'qa-' || v_short || '-' || pg_catalog.lpad(v_tenant.seq::text, 4, '0'),
      v_tenant.status,
      'Người thuê giả của tòa QA, không phải người thật.'
    );
    v_tenant_count := v_tenant_count + 1;
  end loop;
  v_counts := v_counts || pg_catalog.jsonb_build_object('tenant', v_tenant_count);

  -- ── Contracts ───────────────────────────────────────────────────────────────
  -- Free-text notes may name real people, so they are not copied.
  insert into public.contracts (
    id, room_id, tenant_id, building_id, contract_code, start_date, end_date, monthly_rent, deposit, status,
    notes, occupant_count, discount_amount, surcharge_amount, previous_contract_id, original_end_date,
    renewal_count, payment_due_day
  )
  select m.new_id, room_map.new_id, tenant_map.new_id, v_qa_id, 'qa-' || v_short || '-' || contract.contract_code,
         contract.start_date, contract.end_date, contract.monthly_rent, contract.deposit, contract.status,
         null, contract.occupant_count, contract.discount_amount, contract.surcharge_amount,
         previous_map.new_id, contract.original_end_date, contract.renewal_count, contract.payment_due_day
    from public.contracts contract
    join pg_temp.qa_clone_map m on m.old_id = contract.id and m.kind = 'contract'
    join pg_temp.qa_clone_map room_map on room_map.old_id = contract.room_id and room_map.kind = 'room'
    join pg_temp.qa_clone_map tenant_map on tenant_map.old_id = contract.tenant_id and tenant_map.kind = 'tenant'
    left join pg_temp.qa_clone_map previous_map
      on previous_map.old_id = contract.previous_contract_id and previous_map.kind = 'contract';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('contract', v_rows);

  -- An open occupancy on a contract that is no longer active is legacy data that the tenant
  -- availability guard would reject; it is closed at the contract end date in the copy.
  insert into public.contract_occupants (
    id, contract_id, tenant_id, role, move_in_date, move_out_date, billing_counted
  )
  select m.new_id, contract_map.new_id, tenant_map.new_id, occupant.role, occupant.move_in_date,
         case
           when occupant.move_out_date is null and contract.status <> 'active'
             then greatest(occupant.move_in_date, contract.end_date)
           else occupant.move_out_date
         end,
         occupant.billing_counted
    from public.contract_occupants occupant
    join public.contracts contract on contract.id = occupant.contract_id
    join pg_temp.qa_clone_map m on m.old_id = occupant.id and m.kind = 'contract_occupant'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = occupant.contract_id and contract_map.kind = 'contract'
    join pg_temp.qa_clone_map tenant_map on tenant_map.old_id = occupant.tenant_id and tenant_map.kind = 'tenant';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('contract_occupant', v_rows);

  insert into public.contract_services (
    id, contract_id, catalog_id, amount, quantity, is_enabled, notes
  )
  select m.new_id, contract_map.new_id, coalesce(catalog_map.new_id, service.catalog_id), service.amount,
         service.quantity, service.is_enabled, service.notes
    from public.contract_services service
    join pg_temp.qa_clone_map m on m.old_id = service.id and m.kind = 'contract_service'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = service.contract_id and contract_map.kind = 'contract'
    left join pg_temp.qa_clone_map catalog_map on catalog_map.old_id = service.catalog_id and catalog_map.kind = 'service_catalog';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('contract_service', v_rows);

  insert into public.contract_payments (
    id, contract_id, payment_type, amount, covered_period_start, covered_period_end, paid_at,
    payment_method, note
  )
  select m.new_id, contract_map.new_id, payment.payment_type, payment.amount, payment.covered_period_start,
         payment.covered_period_end, payment.paid_at, payment.payment_method, null
    from public.contract_payments payment
    join pg_temp.qa_clone_map m on m.old_id = payment.id and m.kind = 'contract_payment'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = payment.contract_id and contract_map.kind = 'contract';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('contract_payment', v_rows);

  insert into public.contract_inventory_items (
    id, contract_id, name, quantity, condition, unit_value, note, sort_order
  )
  select m.new_id, contract_map.new_id, item.name, item.quantity, item.condition, item.unit_value, item.note,
         item.sort_order
    from public.contract_inventory_items item
    join pg_temp.qa_clone_map m on m.old_id = item.id and m.kind = 'contract_inventory_item'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = item.contract_id and contract_map.kind = 'contract';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('contract_inventory_item', v_rows);

  -- ── Readings and billing ────────────────────────────────────────────────────
  insert into public.meter_readings (
    id, room_id, building_id, contract_id, meter_type, reading_type, period_year, period_month,
    reading_date, reading_value, is_estimated, notes, recorded_by
  )
  select m.new_id, room_map.new_id, v_qa_id, contract_map.new_id, reading.meter_type, reading.reading_type,
         reading.period_year, reading.period_month, reading.reading_date, reading.reading_value,
         reading.is_estimated, reading.notes, reading.recorded_by
    from public.meter_readings reading
    join pg_temp.qa_clone_map m on m.old_id = reading.id and m.kind = 'meter_reading'
    join pg_temp.qa_clone_map room_map on room_map.old_id = reading.room_id and room_map.kind = 'room'
    left join pg_temp.qa_clone_map contract_map
      on contract_map.old_id = reading.contract_id and contract_map.kind = 'contract';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('meter_reading', v_rows);

  insert into public.billing_periods (
    id, building_id, period_year, period_month, status, opened_by, issued_at, closed_at
  )
  select m.new_id, v_qa_id, period.period_year, period.period_month,
         case when period.status = 'closed' then 'collecting' else period.status end,
         period.opened_by, period.issued_at,
         case when period.status = 'closed' then null else period.closed_at end
    from public.billing_periods period
    join pg_temp.qa_clone_map m on m.old_id = period.id and m.kind = 'billing_period';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('billing_period', v_rows);

  insert into public.billing_utility_usages (
    id, billing_period_id, room_id, meter_type, previous_reading_id, previous_reading_value,
    current_reading_id, current_reading_value, old_meter_final_value, new_meter_start_value,
    billable_usage, reason, note, created_by, approved_by, approved_at
  )
  select m.new_id, period_map.new_id, room_map.new_id, utility_usage.meter_type, previous_map.new_id,
         utility_usage.previous_reading_value, current_map.new_id, utility_usage.current_reading_value,
         utility_usage.old_meter_final_value, utility_usage.new_meter_start_value, utility_usage.billable_usage, utility_usage.reason, null,
         utility_usage.created_by, utility_usage.approved_by, utility_usage.approved_at
    from public.billing_utility_usages utility_usage
    join pg_temp.qa_clone_map m on m.old_id = utility_usage.id and m.kind = 'billing_utility_usage'
    join pg_temp.qa_clone_map period_map on period_map.old_id = utility_usage.billing_period_id and period_map.kind = 'billing_period'
    join pg_temp.qa_clone_map room_map on room_map.old_id = utility_usage.room_id and room_map.kind = 'room'
    left join pg_temp.qa_clone_map previous_map
      on previous_map.old_id = utility_usage.previous_reading_id and previous_map.kind = 'meter_reading'
    left join pg_temp.qa_clone_map current_map
      on current_map.old_id = utility_usage.current_reading_id and current_map.kind = 'meter_reading';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('billing_utility_usage', v_rows);

  insert into public.billing_incidental_charges (
    id, billing_period_id, contract_id, room_id, label, amount, note, operation_id, created_by,
    deleted_at, deleted_by
  )
  select m.new_id, period_map.new_id, contract_map.new_id, room_map.new_id, incidental.label,
         incidental.amount, null, pg_catalog.gen_random_uuid(), incidental.created_by,
         incidental.deleted_at, incidental.deleted_by
    from public.billing_incidental_charges incidental
    join pg_temp.qa_clone_map m on m.old_id = incidental.id and m.kind = 'billing_incidental_charge'
    join pg_temp.qa_clone_map period_map on period_map.old_id = incidental.billing_period_id and period_map.kind = 'billing_period'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = incidental.contract_id and contract_map.kind = 'contract'
    join pg_temp.qa_clone_map room_map on room_map.old_id = incidental.room_id and room_map.kind = 'room';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('billing_incidental_charge', v_rows);

  -- `qa-` codes never match the checkout renumbering pattern (^inv-(checkout|return)-) and stay
  -- outside the inv-YYYY-MM-NNNN sequence. overdue_date is generated and therefore omitted.
  insert into public.invoices (
    id, billing_period_id, contract_id, room_id, tenant_id, status, due_date, issued_at, paid_at,
    voided_at, voided_by, void_reason, superseded_by_invoice_id, supersedes_invoice_id,
    subtotal_amount, discount_amount, surcharge_amount, total_amount, paid_amount, balance_amount,
    notes, invoice_code, invoice_profile_snapshot, grace_period_days
  )
  select m.new_id, period_map.new_id, contract_map.new_id, room_map.new_id, tenant_map.new_id, invoice.status,
         invoice.due_date, invoice.issued_at, invoice.paid_at, invoice.voided_at, invoice.voided_by,
         invoice.void_reason, superseded_map.new_id, supersedes_map.new_id, invoice.subtotal_amount,
         invoice.discount_amount, invoice.surcharge_amount, invoice.total_amount, invoice.paid_amount,
         invoice.balance_amount, null, 'qa-' || v_short || '-' || invoice.invoice_code,
         invoice.invoice_profile_snapshot, invoice.grace_period_days
    from public.invoices invoice
    join pg_temp.qa_clone_map m on m.old_id = invoice.id and m.kind = 'invoice'
    join pg_temp.qa_clone_map period_map on period_map.old_id = invoice.billing_period_id and period_map.kind = 'billing_period'
    join pg_temp.qa_clone_map contract_map on contract_map.old_id = invoice.contract_id and contract_map.kind = 'contract'
    join pg_temp.qa_clone_map room_map on room_map.old_id = invoice.room_id and room_map.kind = 'room'
    join pg_temp.qa_clone_map tenant_map on tenant_map.old_id = invoice.tenant_id and tenant_map.kind = 'tenant'
    left join pg_temp.qa_clone_map superseded_map
      on superseded_map.old_id = invoice.superseded_by_invoice_id and superseded_map.kind = 'invoice'
    left join pg_temp.qa_clone_map supersedes_map
      on supersedes_map.old_id = invoice.supersedes_invoice_id and supersedes_map.kind = 'invoice';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('invoice', v_rows);

  -- source_id follows the copied row when it points at one (contract, room, building service,
  -- reading, usage, incidental charge); checkout links are dropped because checkouts are not copied.
  insert into public.invoice_charges (
    id, invoice_id, charge_type, label, source_type, source_id, quantity, unit_price, amount, metadata,
    sort_order
  )
  select m.new_id, invoice_map.new_id, charge.charge_type, charge.label, charge.source_type,
         case
           when charge.source_type = 'checkout' then null
           else coalesce(source_map.new_id, charge.source_id)
         end,
         charge.quantity, charge.unit_price, charge.amount,
         charge.metadata - array['statement_id', 'final_bill_id', 'checkout_id', 'checkout_charge_key', 'checkout_correction_operation_id'],
         charge.sort_order
    from public.invoice_charges charge
    join pg_temp.qa_clone_map m on m.old_id = charge.id and m.kind = 'invoice_charge'
    join pg_temp.qa_clone_map invoice_map on invoice_map.old_id = charge.invoice_id and invoice_map.kind = 'invoice'
    left join pg_temp.qa_clone_map source_map on source_map.old_id = charge.source_id;
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('invoice_charge', v_rows);

  -- Deposit/credit allocations belong to checkout ledgers that are not copied; they become cash
  -- payments of the same amount so invoice balances stay identical.
  insert into public.invoice_payments (
    id, invoice_id, amount, paid_at, payment_method, note, recorded_by, deleted_at, deleted_by,
    delete_reason, funding_source
  )
  select m.new_id, invoice_map.new_id, payment.amount, payment.paid_at, payment.payment_method,
         case
           when payment.funding_source = 'deposit' then 'Bản sao QA: khấu trừ từ tiền cọc'
           when payment.funding_source = 'credit' then 'Bản sao QA: khấu trừ từ số dư'
         end,
         payment.recorded_by, payment.deleted_at, payment.deleted_by, payment.delete_reason,
         'cash'
    from public.invoice_payments payment
    join pg_temp.qa_clone_map m on m.old_id = payment.id and m.kind = 'invoice_payment'
    join pg_temp.qa_clone_map invoice_map on invoice_map.old_id = payment.invoice_id and invoice_map.kind = 'invoice';
  get diagnostics v_rows = row_count;
  v_counts := v_counts || pg_catalog.jsonb_build_object('invoice_payment', v_rows);

  -- Close periods only after their payments exist (billing_period_closed_guard). This is a plain
  -- status update: no close RPC runs, so no reserve accrual is written for either building.
  update public.billing_periods qa_period
     set status = 'closed', closed_at = period.closed_at
    from public.billing_periods period
    join pg_temp.qa_clone_map m on m.old_id = period.id and m.kind = 'billing_period'
   where qa_period.id = m.new_id
     and period.status = 'closed';

  -- A source row added, moved or removed between mapping and copying would leave the copy partial.
  if exists (
    select 1
      from (
        select m.kind, pg_catalog.count(*) as expected
          from pg_temp.qa_clone_map m
         where m.kind <> 'building'
         group by m.kind
      ) mapped
     where (v_counts ->> mapped.kind)::bigint is distinct from mapped.expected
  ) then
    raise exception 'QA_CLONE_SOURCE_CHANGED';
  end if;

  -- ── Audit and idempotency marker (same transaction) ─────────────────────────
  insert into public.audit_events (
    building_id, actor_id, action, entity_type, entity_id, operation_id, before_data, after_data,
    metadata, building_name_snapshot, building_code_snapshot
  ) values (
    v_source.id, p_actor, 'building.qa_cloned', 'building', v_qa_id, v_op_id, null,
    pg_catalog.jsonb_build_object(
      'source_building_id', v_source.id,
      'qa_building_id', v_qa_id,
      'qa_building_name', v_name,
      'counts', v_counts
    ),
    pg_catalog.jsonb_build_object('idempotency_key', p_idempotency_key),
    v_source.name, v_source.code
  )
  returning id into v_event_id;

  insert into public.audit_operations (
    id, idempotency_key, actor_id, building_id, action, entity_type, entity_id, intent_data, status,
    outcome_data, audit_event_id, completed_at
  ) values (
    v_op_id, v_key, p_actor, v_source.id, 'building.qa_cloned', 'building', v_qa_id,
    pg_catalog.jsonb_build_object('source_building_id', v_source.id, 'name', v_name),
    'completed', pg_catalog.jsonb_build_object('counts', v_counts), v_event_id, pg_catalog.now()
  );

  return pg_catalog.jsonb_build_object(
    'building_id', v_qa_id,
    'source_building_id', v_source.id,
    'replayed', false,
    'counts', v_counts
  );
end;
$$;

revoke all on function public.clone_building_for_qa(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.clone_building_for_qa(uuid, uuid, text, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
