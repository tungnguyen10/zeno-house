-- =============================================================================
-- P05-4 deposit reconciliation (D-11) — read-only verification query
-- =============================================================================
-- Purpose: for every non-renewed contract with a positive agreed deposit or
-- any deposit receipt, compare what was agreed against what was actually
-- received, allocated and refunded, so the controller can see where the
-- held-deposit model (D-11: held money follows actual deposit receipts)
-- diverges from reality before Wave 2 cuts over.
--
-- This is a single, read-only select statement. It never writes, repairs or
-- changes any row. Renewed contracts (`status = 'renewed'`) are excluded
-- because their checkout source moved to the successor contract.
--
-- `received_chain` sums `contract_payments.amount` with
-- `payment_type = 'deposit'` across the whole renewal chain (walking
-- `previous_contract_id` upward), because a tenant's original deposit
-- payment lives on the first contract in the chain, not necessarily on the
-- current (renewed-into) contract.
--
-- `agreed_deposit` prefers the approved deposit checkout source
-- (`contract_checkout_sources` with `source_type = 'deposit' and
-- payment_id is null`) over `contracts.deposit`, since the checkout source
-- is the operator-approved figure once one exists.
-- =============================================================================

with recursive chain(root_id, contract_id, previous_contract_id, depth) as (
  select c.id, c.id, c.previous_contract_id, 0
  from public.contracts c
  union all
  select chain.root_id, p.id, p.previous_contract_id, chain.depth + 1
  from chain
  join public.contracts p on p.id = chain.previous_contract_id
  where chain.depth < 20
),

received_by_root as (
  select
    chain.root_id,
    sum(cp.amount) as received_chain,
    count(cp.id) as receipt_count
  from chain
  join public.contract_payments cp
    on cp.contract_id = chain.contract_id
   and cp.payment_type = 'deposit'
  group by chain.root_id
),

deposit_source as (
  select
    ccs.contract_id,
    ccs.id as source_id,
    ccs.approved_amount
  from public.contract_checkout_sources ccs
  where ccs.source_type = 'deposit'
    and ccs.payment_id is null
),

allocated_by_source as (
  select
    ip.checkout_source_id as source_id,
    sum(ip.amount) as allocated
  from public.invoice_payments ip
  where ip.deleted_at is null
    and ip.checkout_source_id is not null
  group by ip.checkout_source_id
),

refunded_by_source as (
  select
    ccr.source_id,
    sum(ccr.amount) as refunded
  from public.contract_checkout_refunds ccr
  group by ccr.source_id
),

base as (
  select
    b.code as building_code,
    coalesce(b.is_qa, false) as is_qa,
    c.contract_code,
    c.status,
    coalesce(ds.approved_amount, c.deposit) as agreed_deposit,
    coalesce(rbr.received_chain, 0) as received_chain,
    coalesce(rbr.receipt_count, 0) as receipt_count,
    coalesce(alc.allocated, 0) as allocated,
    coalesce(rbs.refunded, 0) as refunded
  from public.contracts c
  join public.rooms r on r.id = c.room_id
  join public.buildings b on b.id = r.building_id
  left join received_by_root rbr on rbr.root_id = c.id
  left join deposit_source ds on ds.contract_id = c.id
  left join allocated_by_source alc on alc.source_id = ds.source_id
  left join refunded_by_source rbs on rbs.source_id = ds.source_id
  where c.status <> 'renewed'
    and (
      coalesce(ds.approved_amount, c.deposit) > 0
      or coalesce(rbr.receipt_count, 0) > 0
    )
),

classified as (
  select
    base.*,
    greatest(base.agreed_deposit - base.received_chain, 0) as shortfall,
    greatest(base.received_chain - base.agreed_deposit, 0) as over_received_amount,
    greatest(
      least(base.agreed_deposit, base.received_chain) - base.allocated - base.refunded,
      0
    ) as held_new,
    case
      when base.agreed_deposit > 0 and base.received_chain = 0 then 'no_receipt'
      when base.received_chain > 0 and base.received_chain < base.agreed_deposit then 'partial'
      when base.received_chain > base.agreed_deposit then 'over_received'
      when (base.allocated + base.refunded) > least(base.agreed_deposit, base.received_chain) then 'used_exceeds_received'
      else 'ok'
    end as issue
  from base
)

select
  building_code,
  is_qa,
  contract_code,
  status,
  agreed_deposit,
  received_chain,
  receipt_count,
  allocated,
  refunded,
  held_new,
  shortfall,
  over_received_amount as over_received,
  issue
from classified
order by
  (issue <> 'ok') desc,
  building_code,
  contract_code;
