-- =============================================================================
-- S3 financial reconciliation (R-006) — read-only verification query
-- =============================================================================
-- Purpose: surface mismatches between invoice totals, payment records and
-- billing-period lifecycle state so the finance owner can review them.
--
-- This is a single, read-only select statement. It never writes, repairs or
-- changes any row; it only counts offending rows per check and returns a
-- handful of sample ids (at most 5 per check, no names, phones or amounts of
-- individuals or other PII) for manual follow-up. Any correction needs a
-- separate, owner-approved plan executed outside this file.
--
-- paid_amount definition (check 1): invoices.paid_amount is incremented by
-- every invoice_payments row inserted for that invoice, regardless of
-- funding_source — see record_bulk_payments in
-- supabase/migrations/20261105140000_atomic_billing_close.sql (cash
-- payments: "UPDATE public.invoices SET paid_amount = v_new_paid ...") and
-- the checkout settlement allocator in
-- supabase/migrations/20261001143337_contract_checkout_settlement.sql
-- ("insert into public.invoice_payments(...,funding_source,...)" followed by
-- "update public.invoices set paid_amount=paid_amount+take ..."). The
-- production self-check for this invariant (CHECKOUT_INVOICE_TOTALS_
-- INCONSISTENT, same migration) also sums every active payment without
-- filtering on funding_source. So check 1 below sums all invoice_payments
-- rows with deleted_at is null, across every funding_source.
-- =============================================================================

with active_payment_totals as (
  select
    invoice_id,
    sum(amount) as paid_sum
  from public.invoice_payments
  where deleted_at is null
  group by invoice_id
),

paid_amount_mismatch_rows as (
  select i.id
  from public.invoices i
  left join active_payment_totals apt on apt.invoice_id = i.id
  where i.status <> 'void'
    and i.paid_amount <> coalesce(apt.paid_sum, 0)
),

balance_mismatch_rows as (
  select i.id
  from public.invoices i
  where i.status <> 'void'
    and i.balance_amount <> (i.total_amount - i.paid_amount)
),

status_inconsistent_rows as (
  select i.id
  from public.invoices i
  where (i.status = 'paid' and i.balance_amount > 0)
     or (i.status = 'partial' and (i.paid_amount = 0 or i.balance_amount <= 0))
     or (i.status = 'issued' and i.paid_amount > 0)
),

void_with_active_payments_rows as (
  select i.id
  from public.invoices i
  where i.status = 'void'
    and exists (
      select 1
      from public.invoice_payments p
      where p.invoice_id = i.id
        and p.deleted_at is null
    )
),

duplicate_active_invoice_rows as (
  select i.id
  from public.invoices i
  where i.status <> 'void'
    and exists (
      select 1
      from public.invoices other
      where other.billing_period_id = i.billing_period_id
        and other.contract_id = i.contract_id
        and other.status <> 'void'
        and other.id <> i.id
    )
),

payment_after_period_closed_rows as (
  select p.id
  from public.invoice_payments p
  join public.invoices i on i.id = p.invoice_id
  join public.billing_periods bp on bp.id = i.billing_period_id
  where p.deleted_at is null
    and bp.status = 'closed'
    and bp.closed_at is not null
    and p.created_at > bp.closed_at
),

future_dated_payment_rows as (
  select p.id
  from public.invoice_payments p
  where p.paid_at > current_date + 1
)

select
  'invoice_paid_amount_mismatch'::text as check_name,
  count(*)::bigint as issue_count,
  coalesce(
    (select array_agg(id) from (select id from paid_amount_mismatch_rows order by id limit 5) sample),
    '{}'::uuid[]
  ) as sample_ids
from paid_amount_mismatch_rows

union all

select
  'invoice_balance_mismatch'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from balance_mismatch_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from balance_mismatch_rows

union all

select
  'invoice_status_inconsistent'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from status_inconsistent_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from status_inconsistent_rows

union all

select
  'void_invoice_with_active_payments'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from void_with_active_payments_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from void_with_active_payments_rows

union all

select
  'duplicate_active_invoice'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from duplicate_active_invoice_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from duplicate_active_invoice_rows

union all

select
  'payment_after_period_closed'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from payment_after_period_closed_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from payment_after_period_closed_rows

union all

select
  'future_dated_payment'::text,
  count(*)::bigint,
  coalesce(
    (select array_agg(id) from (select id from future_dated_payment_rows order by id limit 5) sample),
    '{}'::uuid[]
  )
from future_dated_payment_rows;
