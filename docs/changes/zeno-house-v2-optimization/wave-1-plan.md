---
type: Implementation Plan
title: "V2 Wave 1 execution plan — safety and move-in/billing correctness"
status: draft
tags: [v2, safety, billing, contracts, sdd]
---

# V2 Wave 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change).

**Goal:** Close the remaining source-level safety gaps (payment replay, reconciliation, stale cron) and the contract move-in retry/autosave gaps, and pin same-month multi-contract billing with tests.

**Architecture:** Additive only. New database behavior arrives as new security-invoker RPCs that wrap existing ones; existing RPCs, tables, triggers and grants are not altered. Clients reuse one operation id across retries of the same intent so the server can replay. Every database change is verified in one `BEGIN…ROLLBACK` transaction before an owner-approved, per-file apply.

**Tech Stack:** Nuxt 4 + Nitro, TypeScript, Zod, Vitest (happy-dom), Supabase Postgres 17 (PL/pgSQL), Supabase Management API for read-only and rollback-only checks.

**Spec:** [implementation-plan.md](./implementation-plan.md) (tasks S2, S3, S7, P03-1, P03-2, P04-1 and Decision Register), [risk-register.md](./risk-register.md) (R-002, R-006, R-008), [project-standards.md](../../architecture/project-standards.md) (ZS-01–12 and the production database safety policy).

## Global Constraints

- Flow is page/component → composable → `server/api/**` → service → repository → Supabase. Services own rules, permissions and audit; repositories only query/persist.
- Validators live in `app/utils/validators/**` and are shared by client and server. Never edit `app/types/database.types.ts` by hand.
- Production database: no subagent connects to it. The controller runs read-only queries and `BEGIN…ROLLBACK` fixtures only. Applying any migration needs the owner's approval for that specific file. Never run `supabase db push`, backfills, data repair or destructive SQL.
- New RPCs: `language plpgsql`, `security invoker`, `set search_path = ''`, `revoke all … from public, anon, authenticated;` and `grant execute … to service_role;`. Migrations start with `begin;` and `set local lock_timeout = '5s';` and end with `commit;`.
- New migration files use the fixed names given in each task (they must sort after `20261209090000`). If you create them with `supabase migration new`, rename to the given name.
- Missing RPC at runtime (Postgres `42883` or PostgREST `PGRST202`) returns HTTP 503 with a specific `*_NOT_READY` code; never fall back to a non-atomic path.
- User-facing copy is Vietnamese with full diacritics; if unsure, use English. No unaccented Vietnamese.
- Do not inline `<svg>`; icons come from `app/assets/icons/` via nuxt-svgo components.
- UI changes follow `.agents/skills/zeno-house/references/ui-polish-workflow.md` and reuse existing `Ui*` primitives; no new tokens, themes or primitives.
- Commits: one per task, message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`. In this sandbox the husky hook cannot run ESLint; commit with `HUSKY=0` and rely on CI for lint/typecheck.
- Test command: `npx vitest run <paths>` (ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines; they are sandbox noise and tests still run).

## Review Focus

1. A retried payment after a lost response (same `operation_id`, same payload) must return the original payment rows and must not add a second payment. Pinned in Task 2 fixture check 2 and Task 3 composable test.
2. The same `operation_id` reused with a different payload or by another actor must be rejected with a conflict, never silently replayed. Pinned in Task 2 fixture checks 3–4 and Task 3 service test.
3. Reloading the contract create page after a lost create response must resubmit with the same `request_id` so the server replays instead of creating a second contract. Pinned in Task 4 page test.
4. An autosave failure must be visible to the user, and a later successful save must clear it. Pinned in Task 5 composable test.
5. A room with two or three contracts in one month must bill each tenancy only its own meter segment (example 1200 → 1280 → 1400 gives 80 and 120). Pinned in Task 6 tests.

---

### Task 1: Shared retry operation id helper

Unissue (S1) already keeps an operation id across a failed attempt inline. Payments (Task 3) need the same behavior, so extract one helper and reuse it (ZS-03).

**Files:**
- Create: `app/utils/retry-operation.ts`
- Create: `tests/utils/retry-operation.test.ts`
- Modify: `app/composables/billing/useBillingPeriodWorkspace.ts` (the `pendingUnissue` block inside `unissue`)

**Interfaces:**
- Produces: `createRetryOperation(): { idFor(key: string): string; settle(): void }`. `idFor` returns the same id while the key is unchanged and the operation has not settled; a different key or a call after `settle()` returns a new UUID.

**Step 1: Write the failing test** — `tests/utils/retry-operation.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import { createRetryOperation } from '~/utils/retry-operation'

describe('createRetryOperation', () => {
  it('keeps one id for the same intent until it settles', () => {
    const op = createRetryOperation()
    const first = op.idFor('pay:invoice-1:500000')
    expect(op.idFor('pay:invoice-1:500000')).toBe(first)
    op.settle()
    expect(op.idFor('pay:invoice-1:500000')).not.toBe(first)
  })

  it('starts a new id when the intent changes', () => {
    const op = createRetryOperation()
    const first = op.idFor('a')
    const second = op.idFor('b')
    expect(second).not.toBe(first)
    expect(second).toMatch(/^[0-9a-f-]{36}$/)
  })
})
```

**Step 2: Run it and confirm it fails** — `npx vitest run tests/utils/retry-operation.test.ts` → FAIL (module not found).

**Step 3: Implement** — `app/utils/retry-operation.ts`

```ts
/**
 * Keeps one operation id per user intent across failed attempts, so a retry
 * after a lost response replays on the server instead of acting twice.
 */
export function createRetryOperation() {
  let pending: { key: string, id: string } | null = null
  return {
    idFor(key: string): string {
      if (pending?.key !== key) pending = { key, id: crypto.randomUUID() }
      return pending.id
    },
    settle(): void {
      pending = null
    },
  }
}
```

**Step 4: Refactor unissue to use it.** In `useBillingPeriodWorkspace.ts`, replace the comment and `let pendingUnissue …` line with `const unissueOperation = createRetryOperation()` (import from `~/utils/retry-operation`), replace the `if (pendingUnissue?.reason !== reason) …` line and `operation_id: pendingUnissue.operationId` with `operation_id: unissueOperation.idFor(reason)`, and replace `pendingUnissue = null` with `unissueOperation.settle()`.

**Step 5: Run** `npx vitest run tests/utils/retry-operation.test.ts tests/composables/billing-workspace-performance.test.ts` → all PASS (the existing unissue retry test must still pass unchanged).

**Step 6: Commit** — `git add app/utils/retry-operation.ts tests/utils/retry-operation.test.ts app/composables/billing/useBillingPeriodWorkspace.ts && HUSKY=0 git commit -m "refactor(billing): share retry operation id helper"` (plus the co-author trailer).

---

### Task 2: Idempotent payment recording RPC (S2 / R-002, database part)

`record_bulk_payments` creates a new correlation id per call, so a retry after a lost response records the payment twice. Add a wrapper RPC that binds an operation id to a payload fingerprint and records the outcome in `audit_operations` in the same transaction. Do not modify `record_bulk_payments`.

`audit_operations` facts (from `20260812150000_harden_event_audit.sql`): `idempotency_key text unique not null`, `action`/`entity_type` non-empty text, `status in ('pending','executing','completed','unresolved')`, `intent_data jsonb`, `outcome_data jsonb`, `completed_at`. The reconcile cron only processes `pending`/`executing`, so rows inserted directly as `completed` are never touched by it.

**Files:**
- Create: `supabase/migrations/20261209100000_billing_payment_idempotency.sql`
- Create: `supabase/tests/s2-billing-payment-idempotency.sql`
- Create: `tests/server/billing/payment-idempotency-migration.test.ts`

**Interfaces:**
- Produces: `public.record_bulk_payments_idempotent(p_actor_id uuid, p_payments jsonb, p_operation_id uuid) returns setof public.invoice_payments`. Same payload shape and error behavior as `record_bulk_payments`. Raises `PAYMENT_OPERATION_ID_REQUIRED` (22023) when `p_operation_id` is null and `PAYMENT_OPERATION_CONFLICT` (23505) when the id was used by another actor or for a different payload.

**Step 1: Write the failing structure test** — `tests/server/billing/payment-idempotency-migration.test.ts`

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261209100000_billing_payment_idempotency.sql'),
  'utf8',
).toLowerCase()
const signature = 'public.record_bulk_payments_idempotent(uuid, jsonb, uuid)'

describe('payment idempotency migration', () => {
  it('is a hardened, service-role-only invoker function', () => {
    expect(sql).toContain('security invoker')
    expect(sql).toContain("set search_path = ''")
    expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated;`)
    expect(sql).toContain(`grant execute on function ${signature} to service_role;`)
  })

  it('serializes one operation id and binds it to a payload fingerprint', () => {
    expect(sql).toContain('pg_advisory_xact_lock')
    expect(sql).toContain("'billing.payments:'")
    expect(sql).toContain('sha256')
    expect(sql).toContain('payment_operation_conflict')
  })

  it('wraps the existing bulk payment rpc instead of replacing it', () => {
    expect(sql).toContain('from public.record_bulk_payments(p_actor_id, p_payments, p_operation_id)')
    expect(sql).not.toMatch(/create or replace function public\.record_bulk_payments\(/)
  })
})
```

**Step 2: Run** `npx vitest run tests/server/billing/payment-idempotency-migration.test.ts` → FAIL (file missing).

**Step 3: Write the migration** — `supabase/migrations/20261209100000_billing_payment_idempotency.sql`

```sql
-- S2 / R-002: replay-safe payment recording.
-- Additive: one new RPC wrapping public.record_bulk_payments. No existing object changes.
-- The operation id is bound to a fingerprint of (actor, payload). A retry with the
-- same id and payload returns the original payment rows without new writes; a
-- different actor or payload is rejected. The payments, their audit events and the
-- operation marker commit in one transaction.
-- Rollback: drop function public.record_bulk_payments_idempotent(uuid, jsonb, uuid);
-- the app then returns 503 BILLING_PAYMENT_NOT_READY (no non-idempotent fallback).
begin;
set local lock_timeout = '5s';

create or replace function public.record_bulk_payments_idempotent(
  p_actor_id uuid,
  p_payments jsonb,
  p_operation_id uuid
)
returns setof public.invoice_payments
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_fingerprint text;
  v_op public.audit_operations%rowtype;
  v_ids uuid[];
begin
  if p_operation_id is null then
    raise exception 'PAYMENT_OPERATION_ID_REQUIRED' using errcode = '22023';
  end if;

  v_key := 'billing.payments:' || p_operation_id::text;
  v_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.jsonb_build_array(p_actor_id, p_payments)::text, 'UTF8')), 'hex');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key, 0));

  select * into v_op from public.audit_operations where idempotency_key = v_key;
  if found then
    if v_op.actor_id is distinct from p_actor_id
       or v_op.status <> 'completed'
       or (v_op.intent_data->>'fingerprint') is distinct from v_fingerprint then
      raise exception 'PAYMENT_OPERATION_CONFLICT' using errcode = '23505';
    end if;
    select pg_catalog.array_agg(value::uuid order by ordinality)
      into v_ids
      from pg_catalog.jsonb_array_elements_text(v_op.outcome_data->'payment_ids') with ordinality;
    return query
      select payment.* from public.invoice_payments payment
       where payment.id = any(coalesce(v_ids, array[]::uuid[]))
       order by pg_catalog.array_position(v_ids, payment.id);
    return;
  end if;

  select pg_catalog.array_agg(recorded.id order by recorded.ordinality)
    into v_ids
    from public.record_bulk_payments(p_actor_id, p_payments, p_operation_id) with ordinality as recorded;

  insert into public.audit_operations (
    idempotency_key, actor_id, action, entity_type, intent_data, status, outcome_data, completed_at
  ) values (
    v_key, p_actor_id, 'billing.payments.record', 'invoice_payment_batch',
    pg_catalog.jsonb_build_object('fingerprint', v_fingerprint),
    'completed',
    pg_catalog.jsonb_build_object('payment_ids', pg_catalog.to_jsonb(coalesce(v_ids, array[]::uuid[]))),
    pg_catalog.clock_timestamp()
  );

  return query
    select payment.* from public.invoice_payments payment
     where payment.id = any(coalesce(v_ids, array[]::uuid[]))
     order by pg_catalog.array_position(v_ids, payment.id);
end;
$$;

revoke all on function public.record_bulk_payments_idempotent(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.record_bulk_payments_idempotent(uuid, jsonb, uuid) to service_role;

commit;
```

**Step 4: Write the rollback-only fixture** — `supabase/tests/s2-billing-payment-idempotency.sql`. It must start with `begin;`, `set local lock_timeout = '3s';`, `set local statement_timeout = '30s';`, collect results in a temp table and end with `select … ; rollback;`. Follow `supabase/tests/s1-billing-unissue-atomic.sql` for structure (template contract as FK source, fictional year 2099, `s2-` code prefixes). Checks, each one row in the result table:

1. `first call records one payment` — call with one item `{invoice_id, amount: 1000, payment_date: '2099-09-10', payment_method: 'cash'}` on an issued 2099-09 invoice of 100000. Expect one row returned, invoice `paid_amount = 1000`, one `audit_operations` row with key `'billing.payments:' || op` and status `completed`.
2. `replay returns the same payment without new writes` — same actor, same payload, same op. Expect the same payment id, invoice `paid_amount` still 1000, payment count for the invoice still 1.
3. `different payload with same op is rejected` — amount 2000, same op → `PAYMENT_OPERATION_CONFLICT`.
4. `different actor with same op is rejected` — `gen_random_uuid()` as actor, same payload → `PAYMENT_OPERATION_CONFLICT`.
5. `failed batch leaves no marker and no payment` — new op, two items where the second amount exceeds its invoice balance → the error from `record_bulk_payments`; expect no `audit_operations` row for that op and no new payment on the first invoice.
6. `null operation id rejected` → `PAYMENT_OPERATION_ID_REQUIRED`.

Payload inserts must not trigger outbound work: invoices are inserted with fictional 2099 data and everything rolls back before any worker reads them (same reasoning as the S1 fixture header comment, which you copy and adapt).

**Step 5: Run** `npx vitest run tests/server/billing/payment-idempotency-migration.test.ts` → PASS.

**Step 6: Commit** — `git add` the three files and `HUSKY=0 git commit -m "feat(billing): add replay-safe payment recording rpc (prepared, not applied)"` with trailer.

**Controller step (not the implementer):** run the migration body and the fixture together in one `BEGIN…ROLLBACK` through the Management API (same method as S1), confirm all checks pass and row counts for `invoices`, `invoice_payments`, `audit_operations`, `billing_audit_events` are unchanged, and record it in the ledger. Applying the migration waits for owner approval after the wave.

---

### Task 3: Wire replay-safe payments through API and client (S2, application part)

**Files:**
- Modify: `app/utils/validators/billing.ts` (`invoicePaymentCreateSchema`, `bulkPaymentsBodySchema`)
- Modify: `server/services/billing/payments.ts` (`record`, `recordBatch`)
- Modify: `app/composables/billing/useBillingInvoiceActions.ts` (`recordPayment`, `recordBulkPayments`)
- Modify: `tests/server/billing/bulk-payment-service.test.ts`
- Create: `tests/composables/billing-payment-retry.test.ts`

**Interfaces:**
- Consumes: `createRetryOperation` (Task 1); `record_bulk_payments_idempotent(p_actor_id, p_payments, p_operation_id)` (Task 2).
- Produces: both payment endpoints accept optional `operation_id: string (uuid)`. Error code `BILLING_PAYMENT_NOT_READY` (503) when the RPC is missing; HTTP 409 with message `Mã thao tác thanh toán đã được dùng cho dữ liệu khác. Vui lòng tải lại và thử lại.` on `PAYMENT_OPERATION_CONFLICT`.

**Step 1: Update the service tests first** in `tests/server/billing/bulk-payment-service.test.ts`:
- Change every expectation of `'record_bulk_payments'` to `'record_bulk_payments_idempotent'`.
- Add:

```ts
  it('passes the caller operation id so a retry replays', async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null })
    const { InvoicePaymentService } = await import('../../../server/services/billing/payments')
    await InvoicePaymentService.recordBatch(event(), user(), {
      operation_id: '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f',
      payments: [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }],
    })
    expect(rpcMock.mock.calls[0]![1]).toMatchObject({ p_operation_id: '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f' })
  })

  it('generates an operation id when the caller does not send one', async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null })
    const { InvoicePaymentService } = await import('../../../server/services/billing/payments')
    await InvoicePaymentService.recordBatch(event(), user(), {
      payments: [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }],
    })
    expect(rpcMock.mock.calls[0]![1].p_operation_id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('maps an operation conflict to 409', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'PAYMENT_OPERATION_CONFLICT', code: '23505' } })
    const { InvoicePaymentService } = await import('../../../server/services/billing/payments')
    await expect(InvoicePaymentService.recordBatch(event(), user(), {
      payments: [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }],
    })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('returns 503 instead of a non-idempotent fallback when the rpc is missing', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'Could not find the function', code: 'PGRST202' } })
    const { InvoicePaymentService } = await import('../../../server/services/billing/payments')
    await expect(InvoicePaymentService.recordBatch(event(), user(), {
      payments: [{ invoice_id: 'invoice-1', amount: 1_000, payment_date: '2026-06-02' }],
    })).rejects.toMatchObject({ statusCode: 503 })
    expect(rpcMock).toHaveBeenCalledTimes(1)
  })
```

- In the existing single-payment test (`records single cash payments through the atomic transaction too…`) add `operation_id: '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f'` to the input and assert the RPC args contain `p_operation_id` with that value.

**Step 2: Run** `npx vitest run tests/server/billing/bulk-payment-service.test.ts` → FAIL.

**Step 3: Implement.**
- Validators: add `operation_id: z.string().uuid().optional(),` to both `invoicePaymentCreateSchema` and `bulkPaymentsBodySchema`.
- `record`: pass `operation_id: input.operation_id` in the object given to `this.recordBatch` (next to `payments`).
- `recordBatch`: call
  ```ts
  const { data, error } = await client.rpc('record_bulk_payments_idempotent' as never, {
    p_actor_id: user.id ?? null,
    p_payments: payload,
    p_operation_id: body.operation_id ?? newCorrelationId(),
  } as never)
  ```
  and at the top of `if (error) { … }` add, before the existing CONFLICT mapping:
  ```ts
  const code = (error as { code?: string }).code
  if (code === '42883' || code === 'PGRST202') {
    throw createError({
      statusCode: 503,
      data: { error: { code: 'BILLING_PAYMENT_NOT_READY', message: 'Chức năng ghi nhận thanh toán đang chờ cập nhật cơ sở dữ liệu. Vui lòng thử lại sau.' } },
    })
  }
  if (error.message?.includes('PAYMENT_OPERATION_CONFLICT')) {
    throwConflict('Mã thao tác thanh toán đã được dùng cho dữ liệu khác. Vui lòng tải lại và thử lại.')
  }
  ```
  Update the JSDoc above `recordBatch` to name the new RPC and replay behavior.
- Composable `useBillingInvoiceActions.ts`: create `const paymentOperation = createRetryOperation()` once inside the composable. In `recordPayment` use key `JSON.stringify(['single', invoiceId, input])`; in `recordBulkPayments` use key `JSON.stringify(['bulk', payments])`. Send `operation_id: paymentOperation.idFor(key)` in the body (`{ ...input, operation_id }` and `{ payments, operation_id }`), call `paymentOperation.settle()` after a successful response, and let errors propagate without settling.

**Step 4: Composable test** — `tests/composables/billing-payment-retry.test.ts`. Stub the network exactly like `tests/composables/billing-workspace-performance.test.ts` (`vi.stubGlobal('$fetch', fetchMock)`; `apiFetch` wraps `$fetch`). Cases:
- first `recordBulkPayments(items)` rejects (network), second resolves → both bodies carry the same `operation_id`; a third successful call with the same items carries a different id.
- `recordBulkPayments(itemsA)` rejects, then `recordBulkPayments(itemsB)` → different ids.
- same two cases for `recordPayment(invoiceId, input)`.

**Step 5: Run** `npx vitest run tests/server/billing tests/composables/billing-payment-retry.test.ts tests/utils/retry-operation.test.ts` → PASS.

**Step 6: Commit** — `HUSKY=0 git commit -m "fix(billing): replay payment retries with a stable operation id"` with trailer.

Deployment order note for the verification record: apply the Task 2 migration before deploying this code; deploying first makes payments return 503 until the migration exists.

---

### Task 4: Contract create retry survives reload (P03-1 / R-008)

`useContractForm` keeps `requestId` only for the life of the page. After a lost response and a reload, the restored server draft gets a new id, so a resubmit can create a second contract or fail with a room conflict instead of replaying. Persist the id in the server draft.

**Files:**
- Modify: `app/utils/validators/contract-create-draft.ts` (add `request_id: z.string().uuid().optional()` to `contractCreateDraftSchema`)
- Modify: `app/composables/contracts/useContractForm.ts` (lines ~206–279)
- Modify: `app/pages/dashboard/contracts/create.vue` (restore and autosave)
- Modify: `tests/composables/useContractForm-create.test.ts`
- Modify: `tests/pages/contract-create-handoff.spec.ts`

**Interfaces:**
- Produces: `useContractForm()` returns `requestId: Readonly<Ref<string>>` and `useRequestId(id: string): void`. `submitCreate` sends `requestId.value`.

**Step 1: Failing tests.**
- In `tests/composables/useContractForm-create.test.ts` add:
  ```ts
  it('submits a restored request id', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: 'c-1' }, meta: { replayed: true } })
    const { useContractForm } = await import('~/composables/contracts/useContractForm')
    const f = useContractForm({ draftKey: { mode: 'create' } })
    f.useRequestId('5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d')
    await f.submitCreate(input)
    expect(fetchMock.mock.calls[0]![1].body.request_id).toBe('5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d')
  })
  ```
- In `tests/pages/contract-create-handoff.spec.ts`, extend the `useContractForm` stub with `requestId: ref('11111111-1111-4111-8111-111111111111')` and `useRequestId: useRequestIdMock` (a `vi.fn()` declared with the other mocks and reset in `beforeEach`). Add:
  ```ts
  it('reuses the request id saved in the draft after a reload', async () => {
    restoreDraft.mockResolvedValue({ request_id: '22222222-2222-4222-8222-222222222222' })
    const wrapper = mountPage()
    await flushPromises()
    expect(useRequestIdMock).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222')
    wrapper.unmount()
  })

  it('autosaves the current request id with the draft', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await input(wrapper, 'Ghi chú').setValue('x')
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ request_id: '11111111-1111-4111-8111-111111111111' }))
    wrapper.unmount()
  })
  ```
  If no input labelled `Ghi chú` exists in the page, use any existing labelled input already used in this spec file (for example `Giá thuê (đ)` after picking a room the way other tests do).

**Step 2: Run** `npx vitest run tests/composables/useContractForm-create.test.ts tests/pages/contract-create-handoff.spec.ts` → the new tests FAIL.

**Step 3: Implement.**
- `useContractForm.ts`: replace the `const requestId = …` line with
  ```ts
  const requestId = ref(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`)
  /** Adopt the id saved with a restored draft so a resubmit replays the earlier create. */
  function useRequestId(id: string) {
    requestId.value = id
  }
  ```
  keep the existing comment above it, use `request_id: requestId.value` in `submitCreate`, and return `requestId: readonly(requestId), useRequestId` (replace the existing `requestId,` entry).
- `create.vue`: destructure `requestId, useRequestId` from `useContractForm()`. In `restoreForAccount`, right after the `if (!isCurrent()) return` that follows `Promise.all`, add `if (restored?.request_id) useRequestId(restored.request_id)` — before the room checks, so a preserved draft for another room still keeps its id. In the autosave watcher's `draft.schedule({ … })` object add `request_id: requestId.value,`.

**Step 4: Run** the same tests plus `npx vitest run tests/pages/contract-create-page.spec.ts tests/composables/contracts.test.ts` → PASS.

**Step 5: Commit** — `HUSKY=0 git commit -m "fix(contracts): keep create request id in the server draft"` with trailer.

---

### Task 5: Visible autosave status on contract create (P03-2)

`useContractCreateDraft` swallows save errors (`catch { /* autosave is best effort */ }`), so the user can believe a draft is saved when it is not. Expose the error and show a compact status line. Server draft expiry (30 days, `server/services/contracts/create-draft.ts`) already exists; do not change it.

**Files:**
- Modify: `app/composables/contracts/useContractCreateDraft.ts`
- Modify: `app/pages/dashboard/contracts/create.vue` (status line under the page header, only when `draftReady`)
- Create: `tests/composables/useContractCreateDraft-status.test.ts`
- Modify: `tests/pages/contract-create-handoff.spec.ts` (stub returns `saving`, `lastSavedAt`, `saveError` refs)

**Interfaces:**
- Produces: `useContractCreateDraft` additionally returns `saveError: Readonly<Ref<string | null>>`. It is set to `'Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.'` when a PUT fails for the current account, cleared on the next successful save, on `clear()` and on account change.

**Step 1: Failing composable test** — `tests/composables/useContractCreateDraft-status.test.ts`. Use `vi.useFakeTimers()` to pass the 1000 ms debounce and stub the network with `vi.stubGlobal('$fetch', fetchMock)` as in `tests/composables/billing-workspace-performance.test.ts`. Cases:
- PUT rejects → after `vi.advanceTimersByTimeAsync(1000)` and flushing, `saveError.value` equals the message above and `saving.value` is false.
- next `schedule()` with PUT resolving `{ data: { updatedAt: '2026-12-04T03:00:00Z' } }` → `saveError.value` is null and `lastSavedAt.value` is `'2026-12-04T03:00:00Z'`.
- after a failure, changing the account id clears `saveError`.

**Step 2: Run** → FAIL.

**Step 3: Implement.**
- Composable: `const saveError = ref<string | null>(null)`; in the account watcher and in `clear()` set it to `null`; in the flush `try` after the successful PUT set it to `null` when `isCurrent()`; replace the empty catch with `catch { if (isCurrent()) saveError.value = DRAFT_SAVE_ERROR }` where `const DRAFT_SAVE_ERROR = 'Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.'` sits at module top. Return `saveError: readonly(saveError)`.
- Page: before editing, read `.agents/skills/zeno-house/references/ui-polish-workflow.md` and apply it at "narrow UI edit" depth. Render one line directly below `UiPageHeader`, inside the `draftReady` branch, with `role="status"` and `aria-live="polite"`, using existing text tokens (`text-xs text-ui-muted`; error uses the existing danger text class used elsewhere in this page or `UiAlert` conventions). States: saving → `Đang lưu bản nháp…`; saved → `Đã lưu bản nháp lúc HH:mm` (format with `toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })`); error → the `saveError` message; nothing before the first save. Hide the line while `savedDraftPreserved` is true (autosave is paused then).

**Step 4: Page test** — in `contract-create-handoff.spec.ts`, make the `useContractCreateDraft` stub return `saving: ref(false), lastSavedAt: ref(null), saveError: ref(null)` from module-level refs, and add one test that sets `saveError.value` to the message and asserts the `[role="status"]` element shows it.

**Step 5: Run** `npx vitest run tests/composables/useContractCreateDraft-status.test.ts tests/pages/contract-create-handoff.spec.ts tests/pages/contract-create-page.spec.ts` → PASS.

**Step 6: Commit** — `HUSKY=0 git commit -m "feat(contracts): show contract draft autosave status"` with trailer.

---

### Task 6: Pin same-month multi-contract utility billing (P04-1)

Characterization tests for `BillingDraftService.calculateDraft` (`server/services/billing/drafts.ts`). Current behavior to pin, from source lines ~159–252 and ~346–520:
- Contracts whose checkout has `financial_mode = 'legacy'` are excluded from `activeContracts`.
- A contract with a non-legacy checkout `returned` inside the period becomes a checkout row (`CHECKOUT_REQUIRED` blocker, lines from `checkout.charges`), not a meter-based row.
- A contract that starts inside the period uses its own `handover_in` reading as the previous value (`previousFor`), otherwise the room's previous-month `monthly` reading.
- Current readings and overrides are keyed by `room_id::meter_type`.

Read the existing test `uses the new occupant contract handover instead of the preceding occupant monthly baseline` in `tests/server/billing/draft-service.test.ts` and build the new cases with the same fixture helpers.

**Files:**
- Modify: `tests/server/billing/draft-service.test.ts`

**Step 1: Add these tests** (electricity `per_kwh`, rate 3000, same room `R`, period 2026-07; contract `A` 2026-06-01 … returned 2026-07-15; `B` starts 2026-07-16 with handover_in 1280; room previous-month reading 1200; current monthly reading 1400):
1. `bills the successor only its own segment after a returned predecessor` — A has a non-legacy checkout `returned` on 2026-07-15 with an electricity charge for 80 kWh (quantity 80, unit price 3000). Expect A's draft is the checkout row (blocker `CHECKOUT_REQUIRED`, one electricity line amount 240000); B's electricity line quantity 120, amount 360000.
2. `three tenancies in one month split 1200 → 1250 → 1320 → 1400` — A returned 2026-07-10 (checkout charge 50 kWh), B handover 1250 returned 2026-07-20 (checkout charge 70 kWh), C handover 1320 active. Expect C electricity quantity 80 and the checkout rows for A and B carry 50 and 70.
3. `a room override applies to the active tenancy only` — scenario 1 plus an approved electricity override for room `R` with usage 100. Expect B uses 100; A's checkout row is unchanged.
4. `legacy checkout contracts are not billed from meters` — A has a `legacy` checkout. Expect no draft row for A and B still bills 120.

**Step 2: Run** `npx vitest run tests/server/billing/draft-service.test.ts`.
- If all pass, the behavior is pinned. Commit.
- If any fails, do not change `drafts.ts` in this task. Mark the failing case with `it.fails(...)`, write in the report the exact expected vs actual values and the code line that causes it, and return status `DONE_WITH_CONCERNS`. The controller turns it into a follow-up fix task.

**Step 3: Commit** — `HUSKY=0 git commit -m "test(billing): pin same-month multi-contract utility split"` with trailer.

---

### Task 7: Read-only financial reconciliation query (S3 / R-006)

**Files:**
- Create: `supabase/verification/s3_financial_reconciliation.sql`
- Create: `tests/config/s3-reconciliation-readonly.test.ts`

**Interfaces:**
- Produces: one `SELECT` statement (CTEs allowed, single result set, so the Management API returns it) with columns `check_name text, issue_count bigint, sample_ids uuid[]` (at most 5 ids per check, no names, phones, amounts of individuals or other PII).

**Step 1: Failing guard test** — `tests/config/s3-reconciliation-readonly.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/verification/s3_financial_reconciliation.sql', 'utf8').toLowerCase()
const body = sql.replace(/--.*$/gm, '')

describe('S3 reconciliation query', () => {
  it('contains no write or DDL statement', () => {
    expect(body).not.toMatch(/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|call)\b/)
  })

  it('returns the agreed columns', () => {
    expect(body).toContain('check_name')
    expect(body).toContain('issue_count')
    expect(body).toContain('sample_ids')
  })
})
```

**Step 2: Run** → FAIL.

**Step 3: Write the query.** Verify every column you use exists in `supabase/migrations/*.sql` (`invoices.paid_amount`, `balance_amount`, `total_amount`, `status`, `billing_period_id`; `invoice_payments.amount`, `deleted_at`, `funding_source`, `paid_at`; `billing_periods.status`, `closed_at`). Checks (one `union all` branch each, read through CTEs):
1. `invoice_paid_amount_mismatch` — non-void invoices where `paid_amount` ≠ sum of payments with `deleted_at is null`.
2. `invoice_balance_mismatch` — non-void invoices where `balance_amount` ≠ `total_amount - paid_amount`.
3. `invoice_status_inconsistent` — `paid` with `balance_amount > 0`; `partial` with `paid_amount = 0` or `balance_amount <= 0`; `issued` with `paid_amount > 0`.
4. `void_invoice_with_active_payments` — `status = 'void'` and any payment with `deleted_at is null`.
5. `duplicate_active_invoice` — more than one non-void invoice per `(billing_period_id, contract_id)`.
6. `payment_after_period_closed` — payments with `deleted_at is null` whose `created_at` is later than their period's `closed_at` while the period is `closed`.
7. `future_dated_payment` — `paid_at` later than `current_date + 1`.
Start the file with a comment: purpose, "read-only; results are reported, never repaired; any fix needs a separate owner-approved plan".

**Step 4: Run** `npx vitest run tests/config/s3-reconciliation-readonly.test.ts` → PASS.

**Step 5: Commit** — `HUSKY=0 git commit -m "chore(billing): add read-only financial reconciliation query"` with trailer.

**Controller step:** run the query through the read-only Management API endpoint and record the per-check counts (not the ids) in `verification.md`. Do not repair anything.

---

### Task 8: Remove the stale monthly invoice cron job (S7, prepared only)

Live catalog (read 2026-12-04): job `send-monthly-invoices`, schedule `0 1 1 * *`, posts to `nitro_scheduler_base_url || '/api/cron/send-invoices'` with header `x-cron-secret` from Vault secret `invoice_email_dispatch_secret`. No `server/api/cron/**` route exists, so it only produces 404s. Invoice email delivery runs through `invoice-email-dispatch-every-minute`.

**Files:**
- Create: `supabase/migrations/20261209110000_remove_stale_monthly_invoice_cron.sql`
- Create: `tests/config/stale-cron-migration.test.ts`

**Step 1: Failing test** — read the file, strip `--` comment lines (the rollback recipe lives in comments), then assert the remaining SQL contains `cron.unschedule('send-monthly-invoices')`, guards it with `where jobname = 'send-monthly-invoices'`, contains no `cron.schedule(` call and no other job name from this list: `invoice-email-dispatch-every-minute`, `operations-report-auto-close`, `tenant-notifications-dispatch`, `audit-operation-reconcile`.

**Step 2: Write the migration**

```sql
-- S7: remove the stale send-monthly-invoices job. It posts to /api/cron/send-invoices,
-- which does not exist (404 every month). Invoice email delivery is handled by
-- invoice-email-dispatch-every-minute and is not affected.
-- Rollback (recreates the previous job exactly):
--   select cron.schedule('send-monthly-invoices', '0 1 1 * *', $job$
--     select net.http_post(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'nitro_scheduler_base_url') || '/api/cron/send-invoices',
--       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
--         (select decrypted_secret from vault.decrypted_secrets where name = 'invoice_email_dispatch_secret')),
--       body := '{}'::jsonb);
--   $job$);
begin;
set local lock_timeout = '5s';

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-monthly-invoices') then
    perform cron.unschedule('send-monthly-invoices');
  end if;
end;
$$;

commit;
```

**Step 3: Run** `npx vitest run tests/config/stale-cron-migration.test.ts` → PASS.

**Step 4: Commit** — `HUSKY=0 git commit -m "chore(cron): prepare removal of stale monthly invoice job"` with trailer.

**Controller step:** none until the owner approves applying it.

---

## After the wave (controller)

1. Push the branch and confirm CI passes at the exact head.
2. Present to the owner, per file: `20261209100000_billing_payment_idempotency.sql` (with the rollback-only fixture evidence) and `20261209110000_remove_stale_monthly_invoice_cron.sql`. Apply only approved files, one at a time, then run post-migration verification and the fixture again, and record the versions in migration history the same way as D-02.
3. Record evidence in [verification.md](./verification.md) and tick S2, S3, S7, P03-1, P03-2, P04-1 in [implementation-plan.md](./implementation-plan.md) only for what has evidence.

Later waves (P02-*, P03-3/4, P05-4, P06-*, P07-*, P08-*, P09-*, P10-*) get their own plan after this wave, because several of them depend on its results (for example P05-4 builds on the S3 reconciliation output).
