-- Read-only verification for 20261205090000_qa_building_clone.sql.
-- Run after applying the migration, and again after each QA clone (cloud SQL editor or psql as
-- postgres). Nothing is written: the transaction is read only and rolled back.
-- Rows copied by clone_building_for_qa share the QA building's created_at (one transaction, now()).
begin;
set transaction read only;
set local statement_timeout = '60s';

do $verify$
declare
  v_function regprocedure := pg_catalog.to_regprocedure('public.clone_building_for_qa(uuid, uuid, text, uuid)');
  v_count bigint;
begin
  -- Schema objects
  if (
    select pg_catalog.count(*) from pg_catalog.pg_attribute attribute
     where attribute.attrelid = 'public.buildings'::regclass
       and attribute.attname in ('is_qa', 'qa_source_building_id')
       and not attribute.attisdropped
  ) <> 2 then
    raise exception 'QA_CLONE_COLUMNS_MISSING';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_trigger trigger_row
     where trigger_row.tgrelid = 'public.buildings'::regclass
       and trigger_row.tgname = 'buildings_lock_qa_flag'
       and trigger_row.tgenabled <> 'D'
  ) then
    raise exception 'QA_CLONE_FLAG_TRIGGER_MISSING';
  end if;
  if v_function is null then
    raise exception 'QA_CLONE_FUNCTION_MISSING';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_proc proc
     where proc.oid = v_function
       and proc.prosecdef
       and proc.proconfig @> array['search_path=""']
  ) then
    raise exception 'QA_CLONE_FUNCTION_NOT_HARDENED';
  end if;
  if pg_catalog.has_function_privilege('anon', v_function, 'execute')
    or pg_catalog.has_function_privilege('authenticated', v_function, 'execute')
    or not pg_catalog.has_function_privilege('service_role', v_function, 'execute') then
    raise exception 'QA_CLONE_FUNCTION_PRIVILEGE';
  end if;

  -- Every QA building has a source link and an idempotency marker with its audit row.
  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
   where qa_building.is_qa
     and not exists (
       select 1
         from public.audit_operations operation
         join public.audit_events audit on audit.id = operation.audit_event_id
        where operation.entity_id = qa_building.id
          and operation.action = 'building.qa_cloned'
          and operation.status = 'completed'
          and audit.action = 'building.qa_cloned'
     );
  if v_count > 0 then
    raise exception 'QA_CLONE_AUDIT_MISSING buildings=%', v_count;
  end if;

  -- Clone-time outbox and notification side effects: none.
  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
    join public.billing_periods period on period.building_id = qa_building.id
    join public.invoices invoice on invoice.billing_period_id = period.id
   where qa_building.is_qa
     and invoice.created_at = qa_building.created_at
     and (
       exists (select 1 from public.invoice_email_deliveries delivery where delivery.invoice_id = invoice.id)
       or exists (select 1 from public.tenant_notifications notification where notification.invoice_id = invoice.id)
     );
  if v_count > 0 then
    raise exception 'QA_CLONE_SIDE_EFFECTS invoices=%', v_count;
  end if;

  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
   where qa_building.is_qa
     and (
       not exists (
         select 1 from public.building_invoice_email_settings setting
          where setting.building_id = qa_building.id
            and setting.created_at = qa_building.created_at
            -- Off at clone time; a later deliberate change by QA bumps updated_at.
            and (not setting.auto_send_enabled or setting.updated_at > setting.created_at)
       )
       or exists (
         select 1 from public.building_tenant_notification_settings setting
          where setting.building_id = qa_building.id
            and setting.created_at = qa_building.created_at
       )
     );
  if v_count > 0 then
    raise exception 'QA_CLONE_SETTINGS_INVALID buildings=%', v_count;
  end if;

  -- Fake tenants only: no identity data, QA names and contacts, never shared with a real building.
  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
    join public.contracts contract on contract.building_id = qa_building.id
    join public.tenants tenant on tenant.id = contract.tenant_id
   where qa_building.is_qa
     and contract.created_at = qa_building.created_at
     and (
       tenant.id_number is not null
       or tenant.id_card_front_path is not null
       or tenant.id_card_back_path is not null
       or tenant.full_name not like 'QA Người thuê %'
       or tenant.email not like 'qa+%@zenohouse.invalid'
     );
  if v_count > 0 then
    raise exception 'QA_CLONE_REAL_TENANT_DATA contracts=%', v_count;
  end if;

  select pg_catalog.count(*) into v_count
    from public.contracts contract
    join public.buildings building on building.id = contract.building_id
   where not building.is_qa
     and exists (
       select 1
         from public.contracts qa_contract
         join public.buildings qa_building on qa_building.id = qa_contract.building_id
        where qa_building.is_qa
          and qa_contract.tenant_id = contract.tenant_id
     );
  if v_count > 0 then
    raise exception 'QA_CLONE_TENANT_SHARED contracts=%', v_count;
  end if;

  -- Copied rows stay inside the QA building.
  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
    join public.contracts contract on contract.building_id = qa_building.id
    join public.rooms room on room.id = contract.room_id
   where qa_building.is_qa and room.building_id <> qa_building.id;
  if v_count > 0 then
    raise exception 'QA_CLONE_CONTRACT_SCOPE contracts=%', v_count;
  end if;

  select pg_catalog.count(*) into v_count
    from public.buildings qa_building
    join public.billing_periods period on period.building_id = qa_building.id
    join public.invoices invoice on invoice.billing_period_id = period.id
    join public.contracts contract on contract.id = invoice.contract_id
    join public.rooms room on room.id = invoice.room_id
   where qa_building.is_qa
     and (contract.building_id <> qa_building.id or room.building_id <> qa_building.id);
  if v_count > 0 then
    raise exception 'QA_CLONE_INVOICE_SCOPE invoices=%', v_count;
  end if;
end;
$verify$;

-- Summary for the operator (one row per QA building).
select qa_building.id,
       qa_building.name,
       qa_building.qa_source_building_id,
       qa_building.created_at,
       operation.outcome_data -> 'counts' as counts
  from public.buildings qa_building
  left join public.audit_operations operation
    on operation.entity_id = qa_building.id and operation.action = 'building.qa_cloned'
 where qa_building.is_qa
 order by qa_building.created_at desc;

rollback;
