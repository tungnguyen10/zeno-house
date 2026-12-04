---
type: Implementation Plan
title: "V2 Wave 2 execution plan — held deposit follows received funds (D-11)"
status: draft
tags: [v2, deposit, checkout, settlement, renewal, sdd]
---

# V2 Wave 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change).

**Goal:** Make the held deposit equal the deposit money actually received (D-11), so refunds, offsets and renewal transfers can never exceed real funds. Contracts whose receipts do not cover the agreed deposit must be reconciled before settlement. Also pin the same-month turnover settlement path (P05-3).

**Architecture:** Every settlement RPC (`preview`, `get`, `confirm`, `refund`, `correct`, `renew_contract_atomic`) and the deferred ledger guard already read held money through one function, `public.contract_checkout_source_balance(source_id)`. The change is concentrated there:
- A new helper sums the actual `deposit` receipts across the renewal chain.
- The balance of the contract's deposit source becomes `least(agreed, received) − allocated − refunded`.
- The existing deferred ledger guard (`balance < 0` → `CHECKOUT_SOURCE_BALANCE_INVALID`) then rejects any over-refund or over-offset automatically.

Two more changes complete the model:
- **Receipt edits:** the receipt guard rejects edits or deletes that would push held below what was already used.
- **Shortfall acknowledgement:** a new append-only record lets a manager confirm a legitimate shortfall before settlement. Without it, preview raises a reconciliation blocker.

No data is backfilled, repaired or assumed.

**Tech Stack:** Nuxt 4 + Nitro, TypeScript, Zod, Vitest (happy-dom), Supabase Postgres 17 (PL/pgSQL), Supabase Management API for read-only and rollback-only checks.

**Spec:**
- [implementation-plan.md](./implementation-plan.md): Decision Register D-06 and D-11, tasks P05-4 and P05-3.
- [risk-register.md](./risk-register.md): R-007.
- [contract-payments.md](../../capabilities/contract-payments.md): the requirement "Held funds and protected allocations", superseded by D-11.
- [contract-checkout-settlement.md](../../capabilities/contract-checkout-settlement.md).
- [contract-renewal.md](../../capabilities/contract-renewal.md).
- [project-standards.md](../../architecture/project-standards.md): production database safety policy.

**Production data at planning time** (read-only, 2026-12-04, real buildings only, no QA contracts):

| Contracts | Agreed deposit > 0 | Receipts = agreed | No deposit receipt | Partial | Over-received |
|---|---|---|---|---|---|
| 43 active | 43 | 30 | 13 | 0 | 0 |
| 3 terminated | 2 | 1 | 1 | 0 | 0 |

There are 0 checkout statements, 0 refunds, 0 source allocations and 0 renewal successors. After rollout, the 13 active contracts without a receipt will show held = 0 and will need either a recorded receipt or a shortfall acknowledgement before checkout. This is the intended D-11 behavior ("không giả định hợp đồng lịch sử đã thu đủ cọc").

**Live function definitions:** the controller exported the current production bodies to `.superpowers/sdd/wave-2-plan/live-defs/*.sql` (git-ignored). Every `create or replace` in this wave MUST start from that live body, not from older migration files, and change only the lines this plan names.

## Global Constraints

- Flow is page/component → composable → `server/api/**` → service → repository → Supabase. Services own rules, permissions and audit; repositories only query/persist.
- Validators live in `app/utils/validators/**` and are shared by client and server. Never edit `app/types/database.types.ts` by hand.
- **Production database access**
  - No subagent connects to it. The controller runs read-only queries and `BEGIN…ROLLBACK` fixtures only.
  - Applying any migration needs the owner's approval for that specific file.
  - Never run `supabase db push`, backfills, data repair or destructive SQL.
- **Held deposit model (D-11)**
  - Held deposit is the deposit money actually received and not yet used. "Received" is the sum of `contract_payments` rows with `payment_type = 'deposit'` on the contract and on every predecessor in its `previous_contract_id` chain.
  - The deposit source's `approved_amount` stays the agreed deposit.
  - Held = `greatest(least(approved_amount, received) − allocated − refunded, 0)` for reads. The ledger guard checks the un-clamped value.
  - Receipts above the agreed deposit are not held. They are reported by the reconciliation query (Task 1) and never silently used.
- No automatic backfill and no changes to `contracts.deposit` or existing receipts. Settlement with an unacknowledged shortfall is blocked by `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED`.
- **RPCs and migrations**
  - New and replaced RPCs: `security invoker`, `set search_path = ''`. New RPCs: `revoke all … from public, anon, authenticated;` and `grant execute … to service_role;`. Replaced functions keep their existing signature and grants.
  - Migrations start with `begin;` and `set local lock_timeout = '5s';` and end with `commit;`.
  - New migration files use the fixed names given in each task (they must sort after `20261209110000`).
- Missing RPC or column at runtime (Postgres `42883`/`42703` or PostgREST `PGRST202`) returns HTTP 503 with a specific `*_NOT_READY` code; never fall back to a non-atomic path.
- **UI and copy**
  - User-facing copy is Vietnamese with full diacritics; if unsure, use English. No unaccented Vietnamese.
  - Do not inline `<svg>`; icons come from `app/assets/icons/` via nuxt-svgo components.
  - UI changes follow `.agents/skills/zeno-house/references/ui-polish-workflow.md` and reuse existing `Ui*` primitives; no new tokens, themes or primitives.
- **Commits and tests**
  - One commit per task; the message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
  - Commit with `HUSKY=0`, because the hook cannot run ESLint in this sandbox.
  - Test command: `npx vitest run <paths>`. Ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines. Typecheck: `npx vue-tsc -b --noEmit`.

## Review Focus

1. **No receipt:** a contract with agreed deposit 5,000,000 and no `deposit` receipt holds 0. A refund or deposit offset of any positive amount is rejected. Pinned in Task 2 fixture checks 1 and 6.
2. **Partial, then top-up:** receipts of 2,000,000 then a top-up of 3,000,000 give held 2,000,000 and then 5,000,000. A receipt above the agreed amount never raises held above 5,000,000. Pinned in Task 2 fixture checks 2–4.
3. **Receipt edit after use:** deleting or lowering a deposit receipt after part of the held money was refunded or offset is rejected, and it never produces a negative balance. Pinned in Task 2 fixture check 7.
4. **Renewal:** renewing a contract moves its deposit source even when held is 0. A receipt recorded later on the successor raises the successor's held amount. Pinned in Task 2 fixture check 8.
5. **Shortfall acknowledgement:**
   - Preview blocks confirm until a manager acknowledges the exact current shortfall.
   - The acknowledgement becomes stale (blocker returns) when receipts change.
   - Replaying the same `operation_id` does not create a second acknowledgement.

   Pinned in Task 3 fixture checks 2–5 and Task 4 service tests.

---

### Task 1: Read-only deposit reconciliation query (P05-4 step 1)

**Files:**
- Create: `supabase/verification/p05_4_deposit_reconciliation.sql`
- Create: `tests/config/p05-4-deposit-reconciliation-readonly.test.ts`

**Interfaces:**
- Produces: a single read-only `select` (no `begin`, `insert`, `update`, `delete`, `create`, `alter`, `drop`, `truncate`, `grant`, `revoke`, `call`, `do`, `perform`, `set ` statements). It returns one row per non-renewed contract that has a positive agreed deposit or any deposit receipt, with these columns:
  - Identity: `building_code`, `is_qa`, `contract_code`, `status`.
  - Amounts: `agreed_deposit`, `received_chain`, `receipt_count`, `allocated`, `refunded`, `held_new`.
  - Gaps: `shortfall` (= `greatest(agreed_deposit − received_chain, 0)`), `over_received` (= `greatest(received_chain − agreed_deposit, 0)`).
  - `issue`, one of:
    - `no_receipt` (agreed > 0, received = 0);
    - `partial` (0 < received < agreed);
    - `over_received`;
    - `used_exceeds_received` (allocated + refunded > least(agreed, received));
    - `ok`.

  Rows are ordered so that `issue <> 'ok'` comes first, then by `building_code`, `contract_code`.

**Step 1: Write the failing test** — `tests/config/p05-4-deposit-reconciliation-readonly.test.ts`

Model it on `tests/config/s3-reconciliation-readonly.test.ts`. Read the SQL file and assert:
1. No line comment-stripped of `--` comments matches `/\b(insert|update|delete|create|alter|drop|truncate|grant|revoke|call|do|perform|set)\b/i`, except the word `set` inside a `coalesce`-free context. Simplest: strip comments and string literals, then assert none of those keywords appear as statement starts with `/(^|;)\s*(insert|update|delete|create|alter|drop|truncate|grant|revoke|call|do|perform|set|begin|commit)\b/im`.
2. It contains each of the five issue labels exactly as written above.
3. It references `previous_contract_id` (the chain walk) and `payment_type = 'deposit'`.

**Step 2:** Run `npx vitest run tests/config/p05-4-deposit-reconciliation-readonly.test.ts` — expected FAIL (file missing).

**Step 3: Write the query.** Use a `with recursive chain(root_id, contract_id, depth)` that starts at each contract (`root_id = contract_id`, depth 0) and walks `previous_contract_id` upward with `depth < 20`. Then:
- `received_chain`: the sum of `contract_payments.amount` where `payment_type = 'deposit'` over the chain.
- `agreed_deposit`: `contract_checkout_sources.approved_amount` for the contract's row with `source_type = 'deposit' and payment_id is null`, falling back to `contracts.deposit` when no such row exists.
- `allocated`: the sum of `invoice_payments.amount` with `checkout_source_id` = that source.
- `refunded`: the sum of `contract_checkout_refunds.amount` with `source_id` = that source.
- `held_new`: `greatest(least(agreed, received) − allocated − refunded, 0)`.

Join `rooms` → `buildings` for `building_code` and `coalesce(b.is_qa, false)`. Exclude `contracts.status = 'renewed'`, because their source moved to the successor.

**Step 4:** Run the test — expected PASS.

**Step 5:** Commit `feat(deposit): add read-only D-11 deposit reconciliation query`.

The controller (not the implementer) runs the query against production through the read-only endpoint after the commit and records the summary in `verification.md`.

---

### Task 2: Held deposit follows received funds — database (P05-4 steps 2–3)

**Files:**
- Create: `supabase/migrations/20261210090000_deposit_held_received_funds.sql`
- Create: `supabase/tests/p05-4-deposit-held-received.sql`
- Create: `tests/server/contracts/deposit-held-migration.test.ts`

**Interfaces:**
- Consumes: the live bodies in `.superpowers/sdd/wave-2-plan/live-defs/contract_checkout_source_balance.sql`, `contract_checkout_payment_guard.sql` and `renew_contract_atomic.sql`.
- Produces:
  - `public.contract_deposit_received(p_contract_id uuid) returns numeric`: a `language sql stable security invoker set search_path = ''` function that sums the chain's deposit receipts, returning 0 when there are none. Execute rights: revoke from `public, anon, authenticated`; grant to `service_role`.
  - Changed semantics of `public.contract_checkout_source_balance(uuid)`, with the same signature and grants.
  - A new error code `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED`, raised by `public.contract_checkout_payment_guard()`.

**Step 1: Write the failing structure test** — `tests/server/contracts/deposit-held-migration.test.ts`. Model it on `tests/server/billing/payment-idempotency-migration.test.ts`. Read the migration file and assert:
1. It starts with `begin;`, contains `set local lock_timeout = '5s';` and ends with `commit;`.
2. It defines `create or replace function public.contract_deposit_received(p_contract_id uuid)` with `security invoker` and `set search_path = ''`. It has a recursive walk on `previous_contract_id` with a depth bound, and `revoke all on function public.contract_deposit_received(uuid) from public, anon, authenticated` and `grant execute … to service_role`.
3. `contract_checkout_source_balance` calls `public.contract_deposit_received(` and `least(`, and only for `source_type = 'deposit'` with `payment_id is null`.
4. `contract_checkout_payment_guard` contains `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED` and still contains `CHECKOUT_RECEIPT_ALLOCATED` and `CHECKOUT_SOURCE_RECEIPT_PROTECTED` (the existing legacy-source protections are preserved).
5. `renew_contract_atomic` moves sources with the condition `public.contract_checkout_source_balance(s.id) > 0 or (s.source_type = 'deposit' and s.payment_id is null)`.
6. It contains no `delete from`, `truncate`, `drop table`, `insert into public.contract_payments` or `update public.contracts` (no data changes).

**Step 2:** Run it — expected FAIL.

**Step 3: Write the migration.**

```sql
-- D-11: held deposit follows actually received deposit funds.
begin;
set local lock_timeout = '5s';

create or replace function public.contract_deposit_received(p_contract_id uuid)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive chain(contract_id, depth) as (
    select p_contract_id, 0
    union all
    select c.previous_contract_id, chain.depth + 1
      from chain join public.contracts c on c.id = chain.contract_id
     where c.previous_contract_id is not null and chain.depth < 20
  )
  select coalesce(sum(p.amount), 0)
    from public.contract_payments p
   where p.payment_type = 'deposit' and p.contract_id in (select contract_id from chain)
$$;
revoke all on function public.contract_deposit_received(uuid) from public, anon, authenticated;
grant execute on function public.contract_deposit_received(uuid) to service_role;

create or replace function public.contract_checkout_source_balance(p_source_id uuid)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when s.source_type = 'deposit' and s.payment_id is null
             then least(s.approved_amount, public.contract_deposit_received(s.contract_id))
           else s.approved_amount
         end
         - coalesce((select sum(p.amount) from public.invoice_payments p where p.checkout_source_id = s.id), 0)
         - coalesce((select sum(r.amount) from public.contract_checkout_refunds r where r.source_id = s.id), 0)
    from public.contract_checkout_sources s
   where s.id = p_source_id
$$;
```

The live `contract_checkout_source_balance` has no `security invoker` clause. Keep the language, volatility and signature and add `security invoker` explicitly; it is already the default. Also keep any existing grants: do not add a revoke for it.

Then do three more things in the migration.

**a. `contract_checkout_payment_guard()`: replace from the live body.** Keep every existing line and add this block before the final `if tg_op='DELETE' then return old; end if; return new;`:

```sql
 if old.payment_type = 'deposit' then
   declare
     dep public.contract_checkout_sources%rowtype;
     used numeric;
     received_after numeric;
   begin
     select * into dep from public.contract_checkout_sources
      where contract_id = old.contract_id and source_type = 'deposit' and payment_id is null
      for update;
     if dep.id is not null then
       used := coalesce((select sum(p.amount) from public.invoice_payments p where p.checkout_source_id = dep.id), 0)
             + coalesce((select sum(r.amount) from public.contract_checkout_refunds r where r.source_id = dep.id), 0);
       received_after := public.contract_deposit_received(old.contract_id) - old.amount
         + case when tg_op = 'UPDATE' and new.payment_type = 'deposit' and new.contract_id = old.contract_id then new.amount else 0 end;
       if used > 0 and least(dep.approved_amount, received_after) < used then
         raise exception 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED';
       end if;
     end if;
   end;
 end if;
```

Receipts on a renewed contract are already locked by the `a_contract_payments_renewed_lock` trigger. The deposit source of an editable receipt therefore always sits on `old.contract_id`.

**b. `renew_contract_atomic`: replace from the live body.** Change only the `where` of the `moved` CTE (live line 193) from `where s.contract_id = old_row.id and public.contract_checkout_source_balance(s.id) > 0` to:

```sql
where s.contract_id = old_row.id and (public.contract_checkout_source_balance(s.id) > 0 or (s.source_type = 'deposit' and s.payment_id is null))
```

Keep everything else byte-for-byte, including the lock-order comment.

**c. Close the migration** with `commit;`.

**Step 4: Write the rollback-only fixture** — `supabase/tests/p05-4-deposit-held-received.sql`. Model the structure on `supabase/tests/s2-billing-payment-idempotency.sql`:
- `begin;`, `set local statement_timeout = '30s'`, `set local lock_timeout = '5s'`.
- Build the fixtures inside the transaction: one building, one room, a tenant, and a contract with `deposit = 5000000`. Copy the inserts and required columns from `s2-billing-payment-idempotency.sql` or `contract-checkout-settlement.sql`.
- A `do $$ … $$` block with `raise exception 'CHECK n FAILED: …'` on failure and `raise notice 'CHECK n ok'` on success.
- End with `rollback;`.

The controller combines it with the migration body when it runs.

Checks:
1. No receipt → `contract_checkout_source_balance(deposit source)` = 0.
2. Insert receipt 2,000,000 → balance 2,000,000.
3. Insert top-up receipt 3,000,000 → balance 5,000,000.
4. Insert extra receipt 1,000,000 → balance still 5,000,000 (capped at agreed).
5. `contract_deposit_received` = 6,000,000.
6. In a nested `begin … exception when others` block, insert a `contract_checkout_refunds` row larger than the balance. This needs a checkout + statement row: build the minimum rows `contract_checkout_refunds` requires. Then `set constraints all immediate`. The ledger guard must raise `CHECKOUT_SOURCE_BALANCE_INVALID`; assert the message.
   - If building a statement inside the fixture proves impractical, call `public.contract_checkout_refund(...)` through the real flow (return → confirm) as in `supabase/tests/contract-checkout-settlement.sql`.
   - Document which path was used in the file header.
7. After a valid refund of 4,500,000:
   - Deleting the 3,000,000 receipt raises `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED`.
   - Deleting the 1,000,000 receipt succeeds: received 5,000,000 ≥ used 4,500,000.
8. Renewal path, on a second contract with `deposit = 3000000` and no receipt:
   - Call `public.renew_contract_atomic` with the live signature, copying the arguments from `supabase/verification/atomic_contract_renewal.sql`.
   - Assert that the deposit source now has `contract_id` = successor.
   - Insert a receipt of 3,000,000 on the successor and assert the balance = 3,000,000.
9. Before/after counts of `contract_payments`, `contract_checkout_sources` and `contract_checkout_refunds` outside the fixture rows are unchanged (compare totals captured at the start minus the fixture rows).

**Step 5:** Run the structure test — expected PASS. Commit `feat(deposit): held deposit follows received funds (D-11)`.

The implementer cannot run the SQL fixture. The controller runs migration + fixture in one transaction ending in `rollback` on production before asking the owner to approve the apply.

---

### Task 3: Deposit shortfall acknowledgement and preview fields — database (P05-4 step 4)

**Files:**
- Create: `supabase/migrations/20261210100000_deposit_shortfall_ack.sql`
- Create: `supabase/tests/p05-4-deposit-shortfall-ack.sql`
- Create: `tests/server/contracts/deposit-shortfall-ack-migration.test.ts`

**Interfaces:**
- Consumes:
  - `public.contract_deposit_received(uuid)` from Task 2.
  - The live bodies `contract_checkout_preview.sql`, `contract_checkout_get.sql` and `contract_checkout_audit.sql` in the live-defs folder.
- Produces:
  - **Table** `public.contract_deposit_shortfall_acks`:
    - Columns: `id uuid primary key default gen_random_uuid()`, `contract_id uuid not null references public.contracts(id) on delete restrict`, `amount numeric not null check (amount > 0)`, `reason text not null check (length(btrim(reason)) between 1 and 500)`, `operation_id uuid not null unique`, `acknowledged_by uuid not null`, `created_at timestamptz not null default clock_timestamp()`.
    - RLS enabled with no policies.
    - `revoke all on table … from anon, authenticated`.
    - A `before update or delete` trigger that raises `CHECKOUT_DEPOSIT_ACK_IMMUTABLE`.
  - **RPC** `public.contract_checkout_ack_deposit_shortfall(p_contract_id uuid, p_actor_id uuid, p_operation_id uuid, p_amount numeric, p_reason text) returns jsonb`:
    - Returns `public.contract_checkout_get(p_contract_id)`.
    - `language plpgsql security invoker set search_path = ''`; revoke from `public, anon, authenticated`; grant to `service_role`.
  - **New keys in `contract_checkout_preview` and `contract_checkout_get`:** `depositAgreed`, `depositReceived`, `depositShortfall` (all numeric) and `depositShortfallAck` (`null` or `{ amount, reason, acknowledgedBy, createdAt }` for the latest ack).
  - **New preview blocker code** `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED`.

**RPC behavior (`contract_checkout_ack_deposit_shortfall`), in order:**
1. If a row with `operation_id = p_operation_id` exists:
   - If its `contract_id`, `amount` and `reason` all match, return `contract_checkout_get(p_contract_id)` (replay).
   - Otherwise raise `CHECKOUT_DEPOSIT_ACK_CONFLICT`.
2. Lock the contract row (`for update`), then the contract's deposit source (`source_type = 'deposit' and payment_id is null`, `for update`). This follows the same order as the renewal RPC: contract, then sources.
3. Require a `contract_checkouts` row for the contract with no `contract_checkout_statements` row; otherwise raise `CHECKOUT_DRAFT_REQUIRED` or `CHECKOUT_ALREADY_SETTLED` (look for an existing equivalent code in the live preview/confirm bodies and reuse it if present).
4. Compute `agreed` = the source's `approved_amount` (0 if no source) and `shortfall = greatest(agreed − contract_deposit_received(p_contract_id), 0)`. If `shortfall = 0`, raise `CHECKOUT_DEPOSIT_SHORTFALL_NONE`. If `p_amount <> shortfall`, raise `CHECKOUT_DEPOSIT_SHORTFALL_CHANGED`.
5. Validate `p_reason` with `btrim`: 1–500 chars, else raise `CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED`.
6. Insert the row and call `public.contract_checkout_audit(p_contract_id, p_actor_id, 'contract.checkout.deposit_shortfall_acknowledged', p_operation_id, jsonb_build_object('amount', p_amount, 'agreed', agreed, 'received', agreed - shortfall, 'reason', btrim(p_reason)))`.
7. Return `public.contract_checkout_get(p_contract_id)`.

**Preview change (from the live body):**
- Compute `agreed`, `received` and `shortfall` exactly as in step 4 above.
- Load the latest ack (`order by created_at desc, id desc limit 1`).
- If `shortfall > 0` and (there is no ack or `ack.amount <> shortfall`), append `'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED'` to `blockers`.
- Add the four new keys to the returned `jsonb_build_object`.
- Leave every existing key and formula unchanged. `depositHeld` already follows Task 2 through `contract_checkout_source_balance`.
- Because confirm re-runs preview and rejects on blockers (`CHECKOUT_PREVIEW_BLOCKED`), confirm needs no change.
- Declare new variables with names that do not collide with existing single-letter variables in the live body (`d`, `x`, `n`, `f`, …); use `dep_agreed`, `dep_received`, `dep_shortfall`, `dep_ack`.

**Get change (from the live body):** add the same four keys. Do not add the blocker: get is a read model.

**Step 1: Write the failing structure test** — `tests/server/contracts/deposit-shortfall-ack-migration.test.ts`. Assert:
1. The `begin;`/`lock_timeout`/`commit;` frame is present.
2. The table DDL has every column and check listed above, `enable row level security`, and the immutable trigger raising `CHECKOUT_DEPOSIT_ACK_IMMUTABLE`.
3. The RPC signature matches exactly. It contains `security invoker`, `set search_path = ''`, the revoke/grant lines and each error code: `CHECKOUT_DEPOSIT_ACK_CONFLICT`, `CHECKOUT_DEPOSIT_SHORTFALL_NONE`, `CHECKOUT_DEPOSIT_SHORTFALL_CHANGED`, `CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED`. It calls `public.contract_checkout_audit(`.
4. The preview body contains `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED` and the keys `'depositAgreed'`, `'depositReceived'`, `'depositShortfall'`, `'depositShortfallAck'`, and still contains `'depositHeld'`, `'refundDue'` and `'snapshotHash'`.
5. The get body contains the four new keys and not the blocker code.
6. It contains no data-changing statements against existing tables (no `update public.`, `delete from public.`, `insert into public.` other than `insert into public.contract_deposit_shortfall_acks` and the audit call inside the RPC).

**Step 2:** Run it — expected FAIL.

**Step 3:** Write the migration as specified.

**Step 4: Write the rollback-only fixture** — `supabase/tests/p05-4-deposit-shortfall-ack.sql`. Same frame as Task 2's fixture; it assumes Task 2's migration has already been applied or is prepended by the controller. Checks:
1. A contract with deposit 5,000,000 and a 2,000,000 receipt, with a checkout draft saved through the live `contract_checkout_save`/`contract_checkout_return` path used in `supabase/tests/contract-checkout-settlement.sql`, gives preview `depositAgreed` 5,000,000, `depositReceived` 2,000,000, `depositShortfall` 3,000,000, and blockers containing `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED`.
2. Ack with amount 2,999,999 → `CHECKOUT_DEPOSIT_SHORTFALL_CHANGED`. Ack with a blank reason → `CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED`.
3. Ack with amount 3,000,000 and a reason → the preview blocker is gone and `depositShortfallAck.amount` = 3,000,000.
4. Replay with the same `operation_id` and payload → still exactly one ack row. Same `operation_id` with a different reason → `CHECKOUT_DEPOSIT_ACK_CONFLICT`.
5. Insert a 1,000,000 top-up receipt → the shortfall becomes 2,000,000, the ack is stale, and the blocker returns.
6. `update`/`delete` on the ack table raises `CHECKOUT_DEPOSIT_ACK_IMMUTABLE`.
7. A contract with full receipts has no blocker and `depositShortfall` 0.

**Step 5:** Run the structure test — expected PASS. Commit `feat(deposit): shortfall acknowledgement and preview reconciliation blocker`.

---

### Task 4: Server and client wiring for received-funds deposit (P05-4 step 4, application part)

**Files:**
- Modify: `app/types/checkout.ts`, `app/utils/mappers/checkout.ts`, `app/utils/validators/checkout.ts`, `server/repositories/checkout.ts`, `server/services/checkout.ts`
- Modify: the service or repository that deletes and updates contract payments (`server/services/contract-payments.ts` and its repository). Map the new receipt-guard error.
- Create: `server/api/contracts/[id]/checkout/deposit-shortfall-ack.post.ts`
- Modify or create tests next to the existing checkout tests (find them with `grep -rln "CheckoutService\|mapCheckoutBundle\|mapCheckoutPreview" tests`), plus a contract-payments service test for the new error.

**Interfaces:**
- Consumes: the RPC and keys from Task 3, and the error code from Task 2.
- Produces:
  - **Types:** `CheckoutDepositShortfallAck = { amount: number; reason: string; acknowledgedBy: string; createdAt: string }`. Both the bundle type and the preview type gain `depositAgreed?: number`, `depositReceived?: number`, `depositShortfall?: number` and `depositShortfallAck?: CheckoutDepositShortfallAck | null`. These are optional so the app stays readable if it is deployed before the migration.
  - **Validator:** `checkoutDepositShortfallAckSchema = z.object({ operation_id: z.string().uuid(), amount: <the existing VND amount schema used by checkoutRefundSchema>, reason: z.string().trim().min(1, 'Nhập lý do xác nhận thiếu cọc').max(500) })` and its `CheckoutDepositShortfallAckInput` type.
  - **Repository:** `CheckoutRepository.ackDepositShortfall(event, contractId, actorId, input)`, calling `contract_checkout_ack_deposit_shortfall` through `bundle(...)`.
  - **Service:** `CheckoutService.ackDepositShortfall(event, user, identifier, input)`, using the same `writable(event, user, identifier, 'contracts.refund')` permission gate and audit conventions as `refund`.
  - **API:** `POST /api/contracts/:id/checkout/deposit-shortfall-ack`, returning `{ data: bundle }`.

**Mapper and error rules:**
- The mapper validates each new key when present (safe non-negative integer; the ack has a non-empty `reason` and ISO `createdAt`). It does not reject bundles where the keys are absent.
- `checkoutError` maps, before the generic regex branches:
  - `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED` → validation error `Tiền cọc thực nhận chưa đủ so với hợp đồng. Ghi nhận khoản cọc còn thiếu hoặc xác nhận số cọc thực nhận trước khi quyết toán.`
  - `CHECKOUT_DEPOSIT_SHORTFALL_CHANGED` → conflict `Số tiền cọc thực nhận vừa thay đổi. Tải lại và kiểm tra trước khi xác nhận.`
  - `CHECKOUT_DEPOSIT_SHORTFALL_NONE` → validation error `Hợp đồng đã nhận đủ tiền cọc, không cần xác nhận thiếu cọc.`
  - `CHECKOUT_DEPOSIT_ACK_CONFLICT` → conflict `Thao tác xác nhận này đã được ghi với nội dung khác.`
  - `CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED` → validation error `Nhập lý do xác nhận thiếu cọc.`

  Each mapping keeps `{ reason: <code> }`.
- A missing RPC (`PGRST202`/`42883` naming `contract_checkout_ack_deposit_shortfall`) → HTTP 503 `CHECKOUT_DEPOSIT_ACK_NOT_READY`.
- In the contract payments delete/update path, map `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED` to a conflict `Khoản cọc này đã được dùng để cấn trừ hoặc hoàn tiền, không thể sửa hoặc xoá.` with `{ reason: 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED' }`. Also map the pre-existing `CHECKOUT_RECEIPT_ALLOCATED` the same way if it is currently unmapped.

**Steps (TDD):**
1. Write failing tests:
   - The mapper accepts a bundle without the new keys, accepts valid keys, and rejects a negative `depositShortfall`.
   - The service calls the repository with the contract id and actor id after the permission gate, and a viewer without write permission is rejected before the RPC.
   - Each error code maps to the status and message listed above.
   - The missing RPC maps to 503 `CHECKOUT_DEPOSIT_ACK_NOT_READY`.
   - Deleting a deposit receipt maps `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED` to 409.
2. Run them — expected FAIL.
3. Implement.
4. Run the touched test files and `npx vue-tsc -b --noEmit` — expected PASS.
5. Commit `feat(deposit): wire shortfall acknowledgement through API`.

---

### Task 5: Checkout deposit UI — agreed, received, held and shortfall acknowledgement

**Files:**
- Modify: `app/components/contracts/ContractCheckoutSection.vue`, plus the composable that drives checkout actions (find it with `grep -rln "checkout/refunds" app/composables`).
- Modify: `app/pages/dashboard/contracts/[code]/settlement/print.vue` (show the agreed and received rows on the printed settlement only when the keys are present).
- Tests: the existing component/composable tests for the checkout section (find them with `grep -rln "ContractCheckoutSection\|Cọc đang giữ" tests`).

**Interfaces:**
- Consumes: the types and `POST /api/contracts/:id/checkout/deposit-shortfall-ack` from Task 4.
- Produces: the composable action `ackDepositShortfall(reason: string): Promise<void>`. It sends `{ operation_id, amount: bundle.depositShortfall, reason }` and reuses one operation id across retries of the same reason with `createRetryOperation()` from `app/utils/retry-operation.ts` (key = `${contractId}:${amount}:${reason.trim()}`). It replaces the bundle with the response.

**Behavior:**
- **Breakdown rows:** where the breakdown currently shows `Cọc đang giữ`, show three rows in this order when `depositAgreed` is present: `Cọc theo hợp đồng`, `Cọc đã nhận`, `Cọc đang giữ`. When the keys are absent, keep today's single row.
- **Warning callout:** when `depositShortfall > 0` and the ack is missing or its amount differs from `depositShortfall`, show a warning callout using the existing callout/alert primitive and the warning tone already used in this section. Text: `Mới nhận {received} / {agreed} tiền cọc. Ghi nhận khoản cọc còn thiếu ở mục Thanh toán, hoặc xác nhận số cọc thực nhận để tiếp tục quyết toán.` It has a secondary button `Xác nhận số cọc thực nhận`.
- **Confirm dialog:** the button opens the existing confirm-modal pattern (`docs/capabilities/confirm-modal.md`):
  - It contains a required reason textarea (max 500) and a summary line `Thiếu {shortfall} so với hợp đồng`.
  - Submitting disables the action while pending.
  - On error it shows the server message inline and keeps the typed reason.
- **After a valid ack:** replace the callout with a muted line `Đã xác nhận thiếu cọc {amount}: {reason}`.
- **Confirm button:** the existing settlement confirm button stays disabled while the preview has blockers. That is already the case; verify the new blocker is listed with a readable Vietnamese label in the existing blocker label map (add `CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED: 'Cần đối soát tiền cọc thực nhận'`).

**Steps (TDD):**
1. Write failing tests:
   - The three rows render when the keys are present, and only the single row when they are absent.
   - The callout shows only for an unacknowledged or stale shortfall.
   - The ack sends the exact payload and reuses the operation id on retry after a failure.
   - The blocker label renders.
2. Run them — expected FAIL.
3. Implement, following the UI polish workflow (states: loading, error, acknowledged, stale ack, no shortfall; mobile width).
4. Run the touched tests and `npx vue-tsc -b --noEmit`.
5. Commit `feat(deposit): show received deposit and shortfall acknowledgement in checkout`.

---

### Task 6: Same-month turnover settlement fixture (P05-3)

**Files:**
- Create: `supabase/tests/p05-3-same-month-turnover.sql`
- Create: `tests/config/p05-3-turnover-fixture.test.ts` (structure only: `begin;` … `rollback;` frame, no `commit`, mentions `contract_checkout_preview`, and contains the readings `1200`, `1280` and `1400`).

**Behavior to pin (rollback-only, no migration):** build a room with a monthly electricity baseline of 1200 on the first contract. Then:
1. Contract A moves out on day 15 with a final reading of 1280. `contract_checkout_preview` for A charges usage 80 for the departing segment.
2. An existing unpaid invoice for A stays in `existingDebt`/`invoices`; it is not dropped or moved.
3. Contract B starts on day 15 with `handover_in` 1280. The billing draft for that month gives B usage 120 at a month-end reading of 1400. If the draft engine call is not reachable from SQL, assert B's baseline row equals 1280 and document that the 120 is pinned by `tests/server/billing/draft-service.test.ts` (Wave 1 Task 6).
4. All fixture rows disappear after `rollback`.

Build the fixture by copying the setup blocks from `supabase/tests/contract-checkout-settlement.sql`, which already exercises preview with readings. Steps:
1. Write the structure test.
2. It fails.
3. Write the fixture.
4. The structure test passes.
5. Commit `test(checkout): pin same-month turnover settlement fixture`.

The controller runs the fixture.

---

### Controller-only steps after Tasks 1–6 (not dispatched)

1. **Reconciliation:** run Task 1 against production through the read-only endpoint and record the summary per issue class in `verification.md`.
2. **Task 2 fixture:** run migration `20261210090000` + its fixture in one `BEGIN…ROLLBACK` and confirm every check, with production counts unchanged. Ask the owner to approve the apply of that single file, apply it, re-run the fixture and record the evidence.
3. **Task 3 fixture:** repeat step 2 for `20261210100000` with its fixture.
4. **Task 6 fixture:** run the fixture (rollback-only) and record the result.
5. **History and types:**
   - Insert the two versions into `supabase_migrations.schema_migrations` the same way as Wave 1.
   - Regenerate the types, then format them with `npx prettier --parser typescript --no-semi`.
   - Drop any RPC `as never` casts that the regenerated types make unnecessary.
6. **Capabilities (after acceptance, in the same change):**
   - Rewrite "Held funds and protected allocations" in `docs/capabilities/contract-payments.md` to the D-11 model, including the shortfall acknowledgement scenario.
   - Update `contract-checkout-settlement.md` (the new blocker and preview keys) and `contract-renewal.md` (the deposit source always moves, and held follows chain receipts).
   - Tick P05-4 and P05-3 in `implementation-plan.md` and update R-007 in `risk-register.md`.
   - Run `npm run knowledge:check`.
7. **Browser check:** check the contract detail checkout section on one contract without a receipt and one with a full receipt. Do not confirm or settle any real contract.
