-- Add explicit invoice reconciliation context after the private-read and public-
-- response migrations. Existing generic requests remain unlinked; free text is
-- never backfilled. Application services still own tenant/operator authorization.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
declare v_role text; v_table text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    foreach v_table in array array['contracts', 'contract_occupants', 'invoices'] loop
      if pg_catalog.has_any_column_privilege(v_role, 'public.' || v_table, 'SELECT') then
        raise exception 'SUPPORT_INVOICE_PRIVACY_PREREQUISITE_MISSING';
      end if;
    end loop;
    if pg_catalog.has_any_column_privilege(v_role, 'public.support_requests', 'INSERT')
      or pg_catalog.has_any_column_privilege(v_role, 'public.support_requests', 'UPDATE')
      or pg_catalog.has_table_privilege(v_role, 'public.support_requests', 'DELETE') then
      raise exception 'SUPPORT_INVOICE_PRIVACY_PREREQUISITE_MISSING';
    end if;
  end loop;
  if to_regprocedure('public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid,timestamptz,text)') is null
    or to_regprocedure('public.update_tenant_support_request_status_with_audit(uuid,text,text,uuid)') is null then
    raise exception 'SUPPORT_INVOICE_REPLY_PREREQUISITE_MISSING';
  end if;
end;
$$;

alter table public.support_requests
  add column invoice_id uuid references public.invoices(id) on delete restrict;
create index idx_support_requests_invoice_id
  on public.support_requests(invoice_id) where invoice_id is not null;

-- Prevent context drift between the receiving authorization read and the reply
-- RPC. A roommate's personal request may reference the primary tenant's invoice;
-- caller eligibility is checked in the service, not inferred from tenant equality.
create function public.validate_support_request_invoice_context()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.invoice_id is not null or new.invoice_id is not null)
    and (new.invoice_id, new.tenant_id, new.contract_id, new.building_id)
      is distinct from (old.invoice_id, old.tenant_id, old.contract_id, old.building_id) then
    raise exception 'SUPPORT_REQUEST_INVOICE_CONTEXT_IMMUTABLE' using errcode = '23514';
  end if;
  if new.invoice_id is not null and not exists (
    select 1 from public.invoices invoice
    join public.billing_periods period on period.id = invoice.billing_period_id
    join public.contracts contract on contract.id = invoice.contract_id
    where invoice.id = new.invoice_id
      and invoice.contract_id = new.contract_id
      and period.building_id = new.building_id
      and contract.building_id = new.building_id
  ) then
    raise exception 'SUPPORT_REQUEST_INVOICE_CONTEXT_INVALID' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_support_request_invoice_context() from public, anon, authenticated;
grant execute on function public.validate_support_request_invoice_context() to service_role;
create trigger support_requests_validate_invoice_context
  before insert or update of invoice_id, tenant_id, contract_id, building_id on public.support_requests
  for each row execute function public.validate_support_request_invoice_context();

-- Do not restore browser table/column writes or replace either reply RPC overload.
-- The new column inherits the existing service-role table grant only.
notify pgrst, 'reload schema';
commit;

-- Rollback requires application rollback first. Preserve the stricter privacy
-- grants and both reply RPC overloads; do not detach existing invoice evidence.
