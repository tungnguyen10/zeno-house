-- P06-2 (D-07): read-only finance sums for one building/month. Additive; no data change.
-- Held deposit reuses public.contract_checkout_source_balance (D-11) instead of re-deriving it.
begin;
set local lock_timeout = '5s';

create or replace function public.operations_report_finance_snapshot(p_building_id uuid, p_period_year integer, p_period_month integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select make_date(p_period_year, p_period_month, 1) as month_start,
           (make_date(p_period_year, p_period_month, 1) + interval '1 month')::date as month_end
  ), building_payments as (
    select p.amount, p.paid_at, p.funding_source, bp.period_year, bp.period_month
      from public.invoice_payments p
      join public.invoices i on i.id = p.invoice_id
      join public.billing_periods bp on bp.id = i.billing_period_id
     where bp.building_id = p_building_id
       and p.deleted_at is null
       and i.status <> 'void'
  ), building_refunds as (
    select r.amount, r.paid_at, s.source_type
      from public.contract_checkout_refunds r
      join public.contract_checkout_sources s on s.id = r.source_id
      join public.contract_checkout_statements st on st.id = r.statement_id
      join public.contract_checkouts h on h.id = st.checkout_id
     where h.building_id = p_building_id
  ), contract_receipts as (
    select cp.amount, cp.paid_at, cp.payment_type
      from public.contract_payments cp
      join public.contracts c on c.id = cp.contract_id
     where c.building_id = p_building_id
  )
  select jsonb_build_object(
    'period_deposit_offset', coalesce((select sum(amount) from building_payments
      where funding_source = 'deposit' and period_year = p_period_year and period_month = p_period_month), 0),
    'period_credit_offset', coalesce((select sum(amount) from building_payments
      where funding_source = 'credit' and period_year = p_period_year and period_month = p_period_month), 0),
    'cash_invoice_payments', coalesce((select sum(bpay.amount) from building_payments bpay, bounds b
      where bpay.funding_source = 'cash' and bpay.paid_at >= b.month_start and bpay.paid_at < b.month_end), 0),
    'cash_deposit_offsets', coalesce((select sum(bpay.amount) from building_payments bpay, bounds b
      where bpay.funding_source = 'deposit' and bpay.paid_at >= b.month_start and bpay.paid_at < b.month_end), 0),
    'deposit_receipts', coalesce((select sum(cr.amount) from contract_receipts cr, bounds b
      where cr.payment_type = 'deposit' and cr.paid_at >= b.month_start and cr.paid_at < b.month_end), 0),
    'other_contract_receipts', coalesce((select sum(cr.amount) from contract_receipts cr, bounds b
      where cr.payment_type in ('prepaid_rent', 'rent', 'other') and cr.paid_at >= b.month_start and cr.paid_at < b.month_end), 0),
    'other_income_received', coalesce((select sum(o.amount) from public.building_other_incomes o, bounds b
      where o.building_id = p_building_id and o.voided_at is null
        and o.received_date >= b.month_start and o.received_date < b.month_end), 0),
    'refunds_total', coalesce((select sum(br.amount) from building_refunds br, bounds b
      where br.paid_at >= b.month_start and br.paid_at < b.month_end), 0),
    'deposit_refunds', coalesce((select sum(br.amount) from building_refunds br, bounds b
      where br.source_type = 'deposit' and br.paid_at >= b.month_start and br.paid_at < b.month_end), 0),
    'deposit_held_now', coalesce((select sum(greatest(public.contract_checkout_source_balance(s.id), 0))
      from public.contract_checkout_sources s
      join public.contracts c on c.id = s.contract_id
     where c.building_id = p_building_id and s.source_type = 'deposit' and s.payment_id is null), 0),
    'as_of', now()
  );
$$;

revoke all on function public.operations_report_finance_snapshot(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.operations_report_finance_snapshot(uuid, integer, integer) to service_role;

commit;
