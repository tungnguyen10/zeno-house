---
type: Implementation Plan
title: "V2 Wave 2b execution plan — deposit reconciliation screen and deposit receipt at contract create"
status: draft
tags: [v2, deposit, contracts, sdd]
---

# V2 Wave 2b Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps are numbered, not checkboxes; the status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress lives in the SDD ledger.

**Goal:** Stop managers from entering deposit receipts one contract at a time. Two parts:
- A reconciliation screen lets the owner confirm many historical deposits in one action.
- A new contract records how much deposit was actually received in the same transaction that creates it (P03-4, D-06).

**Architecture:**
- **Reconciliation RPC:** a new `security invoker` RPC, `contract_deposit_reconcile`, inserts `deposit` receipts for several contracts in one transaction.
  - It locks the contracts in id order and caps each receipt at the current shortfall (D-11).
  - It replays by `operation_id` with a payload fingerprint stored in `audit_operations`, following the same pattern as `record_bulk_payments_idempotent`, and audits each receipt.
- **Contract creation:** `create_contract_full` keeps its signature and reads an optional `deposit_received` key from `p_contract`. When the value is positive, it inserts one `deposit` receipt in the same transaction.
- **Client and server layers:** API, service and UI follow the existing contract-payments layering.

**Tech Stack:** Nuxt 4 + Nitro, TypeScript, Zod, Vitest (happy-dom), Supabase Postgres 17.

**Spec:** [implementation-plan.md](./implementation-plan.md) D-06, D-11, P03-4; [contract-payments.md](../../capabilities/contract-payments.md) (received-funds held deposit); owner choice 2026-12-04: "A — màn hình Đối soát cọc" plus pulling P03-4 forward with the default "thu đủ".

**Production facts (read-only, 2026-12-04):**
- 14 non-renewed contracts have agreed deposit > 0 and no deposit receipt: 13 active and 1 terminated, with a total shortfall of 77,550,000.
- No contract is partially received.
- `create_contract_full(jsonb,jsonb,jsonb,jsonb,jsonb,uuid,uuid)` is the create path used by `server/repositories/contracts/index.ts` (`createFull`).

**Live bodies:** `.superpowers/sdd/wave-2b-plan/live-defs/` (git-ignored) holds:
- `create_contract_full.sql`;
- `record_bulk_payments_idempotent.sql`, the idempotency pattern to copy;
- `contract_checkout_payment_guard.sql`;
- `contract_deposit_received.sql`.

## Global Constraints

- **Layering:**
  - Flow: page/component → composable → `server/api/**` → service → repository → Supabase.
  - Services own permissions (`can(user, 'contracts.update')`) and building scope (`assertBuildingScope(event, user, buildingId, 'write')` for every contract in a batch). Repositories only query or persist.
  - Validators live in `app/utils/validators/**`.
  - Never edit `app/types/database.types.ts` by hand.
- **Production database:**
  - Subagents never connect to it.
  - The controller runs read-only queries and `BEGIN…ROLLBACK` fixtures.
  - Every migration file needs the owner's approval before it is applied.
  - No `db push`, no backfill, and no data repair outside the owner-confirmed reconciliation action itself.
- **D-11 rules:**
  - A receipt can never exceed the shortfall. Shortfall = `greatest(agreed − contract_deposit_received(contract_id), 0)`, where agreed is the approved amount of the contract's deposit source (`source_type = 'deposit' and payment_id is null`), or 0 if it has none.
  - Contracts with a settlement statement (`contract_checkout_statements` via `contract_checkouts`) or with status `renewed` are rejected.
  - Nothing is assumed paid without an explicit user action. In the create form, "thu đủ" is a visible default the user can change.
- **SQL conventions:**
  - New and replaced functions are `security invoker` with `set search_path = ''`.
  - The new RPC revokes execute from `public, anon, authenticated` and grants it to `service_role`.
  - A replaced function keeps its signature and grants and changes only the lines this plan names.
  - A migration starts with `begin;` and `set local lock_timeout = '5s';` and ends with `commit;`.
- **Missing RPC:** a missing RPC returns 503 with `DEPOSIT_RECONCILE_NOT_READY`.
- **UI rules:**
  - Copy is Vietnamese with full diacritics.
  - No inline `<svg>`.
  - Follow `.agents/skills/zeno-house/references/ui-polish-workflow.md` and reuse existing `Ui*` primitives; no new tokens or primitives.
- **Commits and tests:**
  - One commit per task, committed with `HUSKY=0`. The message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
  - Run tests with `npx vitest run <paths>`. Typecheck with `npx vue-tsc -b --noEmit`.

## Review Focus

1. **Double submit:** submitting the reconciliation twice (double click or retry after a lost response) creates each receipt once. The same `operation_id` with a different payload is rejected (`DEPOSIT_RECONCILE_CONFLICT`). Pinned in Task 1 fixture checks 3–4 and the Task 3 composable test.
2. **Amount above shortfall:** an amount above the current shortfall (including after someone else recorded a receipt meanwhile) rejects the whole batch with `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL`; nothing is partially written. Pinned in Task 1 fixture check 5.
3. **Out-of-scope building:** a manager without write scope on one contract's building cannot reconcile it, and the batch is rejected before the RPC. Pinned in Task 2 service test.
4. **Create with deposit received:** creating a contract with "thu đủ" makes held deposit equal the agreed deposit immediately. "Chưa thu" creates no receipt. Replaying the same `request_id` does not create a second receipt. Pinned in Task 1 fixture checks 7–9 and the Task 4 tests.
5. **Partial amount above agreed:** a partial amount above the agreed deposit is rejected by the validator and by the RPC. Pinned in Task 4 validator test and Task 1 fixture check 10.

---

### Task 1: Database — reconciliation RPC and deposit received at create

**Files:**
- Create: `supabase/migrations/20261210110000_deposit_reconcile_and_create_receipt.sql`
- Create: `supabase/tests/p03-4-deposit-reconcile.sql`
- Create: `tests/server/contracts/deposit-reconcile-migration.test.ts`

**Interfaces (produced):**
- `public.contract_deposit_reconcile(p_actor_id uuid, p_operation_id uuid, p_items jsonb, p_note text) returns jsonb`
  - `p_items` is an array of `{ "contract_id": uuid, "amount": number, "paid_at": "YYYY-MM-DD" }`, with 1–200 items and no duplicate `contract_id`.
  - It returns `{ "replayed": boolean, "created": [{ "contract_id", "payment_id", "amount" }] }`.
  - It raises these codes: `DEPOSIT_RECONCILE_ITEMS_INVALID` (empty, too many, duplicates, bad shape, amount ≤ 0, missing date), `DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND`, `DEPOSIT_RECONCILE_CONTRACT_LOCKED` (renewed or settled), `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL` and `DEPOSIT_RECONCILE_CONFLICT`.
- `create_contract_full`: `p_contract->>'deposit_received'` is optional; null or absent means 0.
  - When the value is greater than 0, the function inserts one `contract_payments` row with `payment_type 'deposit'`, that amount, `paid_at` equal to the contract `start_date` and note `Thu cọc khi ký hợp đồng`. This happens only on the first-create path, never on the replay path.
  - A value that is negative or greater than the contract deposit raises `CONTRACT_DEPOSIT_RECEIVED_INVALID`.

**RPC behavior, in order:**
1. Validate the shape. If `p_operation_id` is null, raise `DEPOSIT_RECONCILE_ITEMS_INVALID`.
2. Copy the idempotency pattern from `live-defs/record_bulk_payments_idempotent.sql`:
   - Take an advisory transaction lock on `'contracts.deposit_reconcile:' || p_operation_id`.
   - Look up the `audit_operations` marker. If the fingerprint (actor + payload) matches, return the stored result with `replayed: true`; if it differs, raise `DEPOSIT_RECONCILE_CONFLICT`.
   - Use the same table and columns as that function.
3. Lock the contracts with `select … from public.contracts where id = any(ids) order by id for update`. Any id that is not found raises `DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND`.
4. For each item:
   - A contract with status `renewed`, or with any statement, raises `DEPOSIT_RECONCILE_CONTRACT_LOCKED`.
   - Compute the shortfall as defined in Global Constraints. If `amount > shortfall`, raise `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL`.
   - Insert the receipt with `payment_type 'deposit'`, `paid_at`, the trimmed `p_note` (default `Đối soát cọc lịch sử`) and `payment_method` null.
   - Insert an `audit_events` row with action `contract.deposit_receipt.reconciled`, entity `contract`, `operation_id = p_operation_id`, and `after_data` holding `{payment_id, amount, paid_at, agreed, received_before}`. Copy the column list from `contract_checkout_audit`, or call `public.contract_checkout_audit(contract_id, p_actor_id, 'contract.deposit_receipt.reconciled', p_operation_id, data)`.
5. Store the completed marker and the result, then return.

**Steps (TDD):**
1. Write a failing structure test. Assert:
   - the migration frame;
   - the signature, `security invoker`, `search_path`, and the revoke/grant;
   - every error code;
   - `for update` with `order by id`;
   - the advisory lock, and `audit_operations`;
   - `create_contract_full` still has the live signature and contains `deposit_received` and `CONTRACT_DEPOSIT_RECEIVED_INVALID`;
   - no data-changing statement outside function bodies.
2. Run it: it fails.
3. Write the migration, starting `create_contract_full` from its live body and changing only the added lines.
4. Write the rollback-only fixture with the frame `begin;` / timeouts / one `do $$…$$` block / `rollback;`, using only fictional rows. Model it on `supabase/tests/p05-4-deposit-held-received.sql` (already proven on production). Checks:
   1. Two contracts with agreed 5,000,000 and 3,000,000 and no receipts. Reconcile both for their full amounts: two receipts are created and `contract_deposit_received` equals agreed for each.
   2. The audit rows exist, one per contract.
   3. Replaying with the same operation id and payload returns `replayed: true`, and the receipt count is unchanged.
   4. The same operation id with a different amount raises `DEPOSIT_RECONCILE_CONFLICT`.
   5. A new operation with an amount above the remaining shortfall (now 0) raises `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL`. In a batch where one item is valid and one exceeds, no receipt is inserted.
   6. A duplicate `contract_id`, an empty array or an amount ≤ 0 raises `DEPOSIT_RECONCILE_ITEMS_INVALID`.
   7. `create_contract_full` with `deposit_received` equal to the deposit: one deposit receipt, and held = agreed (`contract_checkout_source_balance`). Copy the call shape from `server/repositories/contracts/index.ts` and the live body.
   8. `create_contract_full` with `deposit_received` 0 or absent: no receipt.
   9. A replay of check 7 with the same `p_request_id` returns `replayed`, and there is still one receipt.
   10. `deposit_received` greater than the deposit raises `CONTRACT_DEPOSIT_RECEIVED_INVALID`.
5. The structure test passes. Commit `feat(deposit): bulk deposit reconciliation RPC and deposit received at create`.

---

### Task 2: Server — reconciliation list and submit API

**Files:**
- Modify: `app/utils/validators/contract-payments.ts` (or a new `app/utils/validators/deposit-reconciliation.ts` if that file's purpose is narrower), `app/types/` (new DTOs)
- Create: `server/repositories/contracts/deposit-reconciliation.ts`, `server/services/contracts/deposit-reconciliation.ts`
- Create: `server/api/contracts/deposit-reconciliation.get.ts`, `server/api/contracts/deposit-reconciliation.post.ts`
- Tests next to the existing contract-payments service tests.

**Interfaces:**
- **DTO** `DepositReconciliationRow`: `{ contractId, contractCode, buildingId, buildingName, roomLabel, tenantName, startDate, status, agreed, received, shortfall }`. All amounts are integers.
- **GET** `/api/contracts/deposit-reconciliation?building_id=<uuid optional>`:
  - Returns `{ data: DepositReconciliationRow[] }` for contracts in the user's visible buildings (use the existing scope helper the contracts list uses, e.g. `getVisibleBuildingIds`).
  - Includes contracts with status `active`, `expired` or `terminated` that have no statement, are not `renewed`, and have shortfall > 0.
  - Ordered by building name, then contract code.
  - Requires `contracts.read`.
  - The repository computes `received` with the chain-aware DB function `contract_deposit_received`, through one SQL view-like RPC or a query. Prefer a read-only RPC only if the repository cannot express it; otherwise query `contract_payments` and the chain in TypeScript. **Ruling for the implementer:** sum the contract's own `deposit` receipts plus its predecessors' receipts by following `previous_contract_id` in TypeScript (there are 0 successors in production today), and add a code comment pointing to `contract_deposit_received`.
- **POST** `/api/contracts/deposit-reconciliation`:
  - Body `{ operation_id: uuid, items: [{ contract_id: uuid, amount: int > 0, paid_at: 'YYYY-MM-DD' }] (1–200, unique contract_id), note?: string ≤ 200 }`.
  - Returns `{ data: { replayed, created } }`.
  - The service requires `can(user, 'contracts.update')`, loads each contract, and calls `assertBuildingScope(event, user, buildingId, 'write')` for every distinct building before calling the RPC.
- **Error mapping:**
  - `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL` → 409 `Số tiền vượt phần cọc còn thiếu (có thể vừa có người ghi nhận). Tải lại danh sách và thử lại.`
  - `DEPOSIT_RECONCILE_CONTRACT_LOCKED` → 409 `Có hợp đồng đã quyết toán hoặc đã gia hạn, không thể đối soát cọc.`
  - `DEPOSIT_RECONCILE_CONFLICT` → 409 `Thao tác này đã được ghi với nội dung khác.`
  - `DEPOSIT_RECONCILE_ITEMS_INVALID` → 400 `Danh sách đối soát không hợp lệ.`
  - `DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND` → 404.
  - A missing RPC → 503 `DEPOSIT_RECONCILE_NOT_READY`.
  - Each keeps `{ reason: code }`.
- **Cache:** invalidate any contract or dashboard cache that the contract-payments create path invalidates (follow `server/services/contract-payments.ts`).

**Steps (TDD):**
1. Write failing tests:
   - validator: limits, duplicates, date format;
   - list service: scope filter, shortfall computation incl. a partial receipt, excludes renewed, settled and fully received;
   - submit service: permission, per-building scope rejection before the RPC, RPC args;
   - error mappings;
   - 503.
2. Implement until the tests pass.
3. Run `npx vue-tsc -b --noEmit`.
4. Commit `feat(deposit): deposit reconciliation API`.

---

### Task 3: UI — "Đối soát cọc" screen

**Files:**
- Create: `app/pages/dashboard/contracts/deposit-reconciliation.vue`, `app/composables/contracts/useDepositReconciliation.ts`
- Modify: the contracts list page (`app/pages/dashboard/contracts/index.vue`) to add an entry point, and `app/components/contracts/ContractDetailHero.vue` so the "Đã nhận … theo hợp đồng" hint links to the screen filtered to that contract's building.
- Tests: the composable and page/component tests alongside the existing contracts tests.

**Behavior:**
- **Header:** title `Đối soát tiền cọc`. Subtitle `Hợp đồng có tiền cọc theo hợp đồng nhưng chưa ghi nhận đủ phiếu thu. Xác nhận số đã thu thực tế để hệ thống tính đúng cọc đang giữ.` Building filter reusing the existing building selector.
- **Table:**
  - One row per contract: checkbox (checked by default), contract code (link), building / room, tenant, start date, `Theo hợp đồng`, `Đã nhận`, `Thu bổ sung` (an editable VND amount input defaulting to the shortfall, between 1 and the shortfall), and `Ngày thu` (a date input defaulting to start date).
  - Header checkbox to select or clear all.
  - Mobile: stacked cards, using the existing responsive table/list pattern.
- **Sticky footer:** `Đã chọn {n} hợp đồng · Tổng {sum}`, with the primary button `Xác nhận đã thu`. It is disabled when n = 0 or any selected amount is invalid; the invalid row's input shows an inline error.
- **Confirmation:** the existing confirm modal pattern with body `Tạo {n} phiếu thu cọc, tổng {sum}. Thao tác được ghi lịch sử và không tự hoàn tác.`
- **Submit:**
  - The composable sends one POST, reusing one operation id across retries of the same selection via `createRetryOperation()` from `app/utils/retry-operation.ts`. The key is the sorted `contract_id:amount:paid_at` list.
  - Success: toast `Đã ghi nhận cọc cho {n} hợp đồng`, then reload the list.
  - Error: show the server message in an inline alert; keep the selection and amounts.
- **Other states:**
  - Empty: `Không còn hợp đồng nào cần đối soát cọc.`
  - Loading: skeleton rows.
  - Load error: retry.
- **Entry point:** on the contracts list page, when the GET returns at least one row for the current building filter, show a compact warning line `{n} hợp đồng chưa đối soát tiền cọc` with a link `Đối soát` to the screen. Fetch lazily without blocking the list.

**Steps (TDD):**
1. Write failing tests:
   - composable payload and operation-id reuse;
   - default selection and amounts;
   - invalid-amount blocking;
   - success reload;
   - error keeps state;
   - empty state;
   - list entry point hidden at 0 rows.
2. Implement following the UI polish workflow.
3. Typecheck.
4. Commit `feat(deposit): deposit reconciliation screen`.

---

### Task 4: Create contract — record deposit received (P03-4)

**Files:**
- Modify: `app/utils/validators/contracts.ts` (create schema), `app/utils/validators/contract-create-draft.ts`, `app/composables/contracts/useContractForm.ts`, the deposit field area of the contract create form component (find it from `app/pages/dashboard/contracts/create.vue`), `server/services/contracts/index.ts` and `server/repositories/contracts/index.ts` (`createFull` payload `contract`).
- Tests: the existing contract create validator, service and page tests.

**Behavior:**
- **Field:** next to `Tiền đặt cọc`, add `Đã thu cọc` as a segmented choice: `Thu đủ` (default), `Một phần` and `Chưa thu`. `Một phần` reveals a VND input `Số đã thu`, which must be > 0 and < deposit.
- **Hidden when deposit is 0.** When the deposit is 0 the control is hidden and the submitted value is 0.
- **Submission:** the form submits `deposit_received` as deposit for "thu đủ", 0 for "chưa thu", or the typed value for "một phần".
- **Validation:** the create schema accepts optional `deposit_received` (an integer ≥ 0) and refines it to ≤ `deposit` with the message `Số đã thu không được lớn hơn tiền đặt cọc`.
- **Draft:** the draft schema persists the choice and the amount.
- **Server:** the service passes `deposit_received` inside the `contract` object to `create_contract_full`. If it is absent (old clients), it sends nothing, so no receipt is created and the contract appears on the reconciliation screen.
- **Error mapping:** map `CONTRACT_DEPOSIT_RECEIVED_INVALID` to 400 `Số tiền cọc đã thu không hợp lệ.`
- **Helper text** under the control, muted: `Hệ thống tạo phiếu thu cọc cùng lúc với hợp đồng.`

**Steps (TDD):**
1. Write failing tests:
   - validator bounds;
   - the form computes `deposit_received` for each choice, including when the deposit changes after picking "thu đủ";
   - the hidden state when the deposit is 0;
   - draft round-trip;
   - the service forwards the key;
   - error mapping.
2. Implement following the UI polish workflow.
3. Typecheck.
4. Commit `feat(contracts): record deposit received at contract create (P03-4)`.

---

### Controller-only steps

1. Run the Task 1 migration body + fixture on production in one `BEGIN…ROLLBACK`, including one run with `set local role service_role` (actor pre-selected into a temp table). Add a negative control.
2. Ask the owner to approve applying `20261210110000`. Apply it, verify grants and counts, re-run the fixture, and insert the migration history row.
3. Browser check on `https://localhost:3000`. Open the reconciliation screen and confirm it lists the 14 contracts with the correct amounts. The owner performs the actual "Xác nhận đã thu", since it is a real data action. The controller does not submit it unless the owner explicitly asks.
4. Update `contract-payments.md` (reconciliation and receipt-at-create scenarios) and `contracts-*` capability text for the create field. Tick P03-4. Record evidence in `verification.md`. Run `npm run knowledge:check`.
