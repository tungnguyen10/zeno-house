---
type: Implementation Plan
title: "V2 Wave 4 execution plan — move-in and contract"
status: draft
tags: [v2, contracts, contract-documents, tenants, billing, move-in, sdd]
---

# V2 Wave 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps are numbered, not checkboxes: the single status checklist stays in [implementation-plan.md](./implementation-plan.md) and progress during execution lives in the SDD ledger (repository rule: one checklist per change).

**Goal:** After a contract is created, the operator sees what is really done and what is left; DOCX issuing fails loudly and per template; two people creating the same tenant at the same moment never get a 500; and every billing blocker points at the row that fixes it.
- **P03-3 (D-05):** the contract-create Done screen becomes an action list built only from server state: deposit receipt (D-11 received chain), contract DOCX, tenant portal account and room handover. Each pending item links to the exact place that resolves it. Nothing is reported as done unless the server says so, and no step is mandatory.
- **P02-3 (D-03):** every DOCX template declares its own required fields in the manifest. Check, preview, issue and the create-page readiness all evaluate the same declaration, and issue rejects with the full list of missing fields. Contract creation is never blocked.
- **P02-2 (P02-C):** a concurrent quick-create of the same tenant returns one profile or a clear `TENANT_DUPLICATE` / `TENANT_IDENTITY_CONFLICT` 409 — never a 500 and never an auto-merge.
- **P04-3 (P04-D):** the billing draft grid gets an exception review that lists every blocker and warning with a human label and takes the operator to the exact row, cell, modal or settings page that fixes it, reusing the existing draft codes.
- **P03-4** (listed in roadmap row 4) is already done in Wave 2b and is only consumed here.

**Architecture:**
- **Move-in status (read-only, server-composed).** A new `GET /api/contracts/[id]/move-in-status` → `ContractMoveInService.getStatus` → `ContractMoveInRepository` (+ existing `ContractDocumentRepository`, `TenantAccountService`, `BuildingRepository`). Deposit received comes from the live D-11 SQL function `public.contract_deposit_received(uuid)` (applied in `20261210090000`), so the chain logic is never re-implemented. Each item degrades to `unavailable` when the caller lacks the capability or full tenant access; `unavailable` is never shown as done. No migration.
- **Per-template DOCX rules.** `TemplateManifestEntry.requiredFields` declares rule ids (`lessor.identity`, `invoice_profile`, `terms.notice_days`, …). `collectMissing(sources, template)` runs only the declared rules. Existing missing codes stay stable; three new rules close silent-blank gaps (`building.address`, `room.number`, blank invoice bank fields).
- **Tenant code race.** Production indexes are created in this order (`pg_class.oid`): `tenants_code_uq` 34707 → `tenants_phone_uq` 40666 → `tenants_id_number_uq` 40667. Two same-name tenants created at once compute the same `code`, so the loser fails on `tenants_code_uq` first, which `throwDbError` turns into a 500 — even when the real problem is a duplicate phone. The repository now retries a `tenants_code_uq` violation with a fresh code (bounded), which surfaces the true identity violation on retry. No migration: the identity unique indexes already exist (`20261109155706_harden_tenant_identity_data.sql`).
- **Exception review.** The server adds `meta.meter_type` to every meter-scoped blocker and warning (codes unchanged). A pure client builder maps each blocker/warning to a target (`reading` cell, `override` modal, `detail` drawer or `link`). The grid step renders the review and focuses the target.

**Tech Stack:** Nuxt 4 + Nitro, TypeScript, Zod, Vitest (happy-dom), docxtemplater + pizzip, Supabase Postgres 17, Supabase Management API for read-only and rollback-only checks.

**Spec:**
- [implementation-plan.md](./implementation-plan.md): P02-2, P02-3, P03-3, P04-3, decisions D-03, D-05, D-06, D-11 and Wave roadmap row 4.
- [risk-register.md](./risk-register.md): R-004 (service role, scope enforced in services), R-008 (quick-create journeys), R-013 (no backups: no migration in this wave).
- [contracts-api.md](../../capabilities/contracts-api.md) ("Create contract endpoint", "Correlated audit for contract side effects") and [contracts-ui.md](../../capabilities/contracts-ui.md).
- [contract-payments.md](../../capabilities/contract-payments.md): held/received deposit per D-11.
- [tenants-api.md](../../capabilities/tenants-api.md): "Normalized, scoped identity conflicts" — "Identity unique-index races SHALL follow the same policy".
- [tenant-account-provisioning.md](../../capabilities/tenant-account-provisioning.md): portal account control requires `tenant.account.provision` + full tenant access.
- [billing-client.md](../../capabilities/billing-client.md): "Charge review UI" → "Blockers visible".
- [contract-documents design](../contract-documents/design.md) §4.4 ("UI liệt kê và dẫn link sửa") and its [verification](../contract-documents/verification.md).
- [project-standards.md](../../architecture/project-standards.md): production database safety policy.

**Production data at planning time** (read-only, 2026-12-04):

| Item | Value |
|---|---|
| Tenants | 64; duplicate phones 0; duplicate ID numbers 0; un-normalized phones 0; 40 without ID number |
| Tenant identity indexes | `tenants_phone_uq (phone)`, `tenants_id_number_uq (id_number) where id_number is not null` — present, so **no unique-index migration is needed** |
| Tenant code prefixes | 25 initials prefixes; up to 12 tenants share one prefix, so same-prefix concurrent creates are realistic |
| Active contracts | 43; 2 with an issued/signed contract DOCX; 3 whose primary tenant has a portal link (4 links total) |
| `contract_documents` | 3 rows, all `hop-dong-thue-phong` v1: 1 signed, 1 issued, 1 voided |
| Handover readings | 3 active contracts have contract-linked `handover_in` for both meters; 13 more have legacy room-level `handover_in` with `contract_id is null` (only new contracts reach the Done screen) |
| `contract_inventory_items` | 2 active contracts have handover inventory |
| Building contract profiles | All 4 buildings have one; 3 of 4 still miss lessor identity/terms, so their DOCX issue is already blocked today |
| Invoice profiles | All 4 present, no blank bank name / holder / account number; no blank room numbers. The new rules block nothing in production |
| Live functions | `contract_deposit_received(p_contract_id uuid)`, `create_contract_full(…, p_request_id uuid)`, `find_handover_inventory(uuid)` |

**Source anchors (verified on `master-implementation-plan@c5462de5`):**
- `app/pages/dashboard/contracts/create.vue`: `create()` lines 412-480 (best-effort DOCX issue after create, `issuedDoc` / `issueError`); Done screen lines 605-628 (title, replay alert, "Tải hợp đồng DOCX", "Xem hợp đồng"); readiness hint lines 822-826.
- `server/services/contracts/index.ts:132-268` `ContractService.create` (never touches documents). `server/repositories/contracts/index.ts:332` calls `create_contract_full`.
- `supabase/migrations/20261210090000_deposit_held_received_funds.sql:7-26` `contract_deposit_received(uuid)` (service-role only).
- `server/services/contract-documents/index.ts`: `check` 72-79, `preview` 81-92, `issue` 94-160 (422 `CONTRACT_DOCUMENT_INCOMPLETE` with `details.missing`), `readiness` 218-230. `server/services/contract-documents/missing.ts` (one fixed rule list for every template). `server/assets/contract-templates/manifest.ts` (`requiredPaths` only checks placeholders exist). `server/services/contract-documents/build-data.ts` turns null/blank into `''`, so a blank address or bank number renders silently.
- `server/services/tenant-portal/accounts.ts:64-69` `TenantAccountService.getStatus` (capability + `manage_account` full access). `server/services/tenants/authorization.ts:54` `resolveAccess`.
- `app/pages/dashboard/settings/tenant-accounts.vue:119-127` `openProvision()` (no query support today).
- `app/pages/dashboard/contracts/[code]/index.vue:206` section ids `overview … payments … meter-readings, handover …`; the page never scrolls to an initial `#hash` after load.
- `server/repositories/tenants/index.ts:70-96` `buildUniqueTenantCode`, `insert` 549-583, `insertMany` 291-339. `server/repositories/tenants/identity-errors.ts` (`tenants_code_uq` deliberately ignored). `server/utils/errors.ts:69-112` `throwDbError` → 500 for unknown 23505.
- `server/services/tenants/index.ts:181-204` `create` (unique violation → `rejectUniqueViolation`), 297-306 `bulkCreate` (`insertMany` failure → `unexpected_error` rows).
- `server/services/billing/drafts.ts` meter blockers/warnings at 395, 450-485 (electricity) and 556, 612-647 (water); `server/services/billing/grid.ts:112-137` `findUtilityBlocker` guesses the meter from the message text. `server/services/billing/rules.ts:399-403` already sets `meta.meter_type`.
- `app/components/billing/BillingDraftGridStep.vue` (filters 139-160, navigation 465-474, desktop reading inputs 862/902, mobile cards 1100-1127, drawer 1129-1147, inline summary 1149-1158), `app/components/billing/BillingDraftGridExpandedRow.vue:44-57` (raw code as alert title), `app/components/billing/BillingMobileDraftRow.vue:95` (no cell attribute), `app/composables/billing/useBillingDraftGridNavigation.ts:47-54` `focusReadingCell`.
- `app/utils/routes/operational.ts`: `contractPath`, `invoicePath`, `buildingSettingsPath`; `app/utils/building-setup-steps.ts` step ids `lessor-profile`, `contract-terms`, `basics`, `invoice-profile`.

## Move-in status contract (D-05) — what "done" means

| Item | `done` when (server state only) | `pending` otherwise, links to | `unavailable` when |
|---|---|---|---|
| Deposit | `contract_deposit_received(contract) >= contracts.deposit` (D-11 chain) | `contractPath#payments` ("Ghi nhận cọc"), shows agreed / received / outstanding | RPC missing (`42883`/`PGRST202`) |
| — | `not_required` when the agreed deposit is 0 | — | — |
| Contract DOCX | latest non-voided `type = 'contract'`, no amendment, status `issued` or `signed` | `#documents`; shows missing labels from the template check (`failed` → "Tạo lại file") | caller lacks `contract-documents.read` |
| Portal account | primary tenant has `tenant_user_links` with healthy auth and `status = 'active'` | `/dashboard/settings/tenant-accounts?provision=<tenantCode>` (none) or `?q=<tenantCode>` (disabled / missing auth) | caller lacks `tenant.account.provision` or full access to the tenant |
| Handover | a contract-linked `handover_in` exists for every meter that bills by reading (electricity unless `fixed`; water only `per_m3`) | `#meter-readings` ("Ghi số bàn giao"), lists the missing meters | — |

Inventory count is shown as context in the handover row and never makes it pending (an empty room is valid).

## Global Constraints

- **Layering:**
  - Flow: page/component → composable → `server/api/**` → service → repository → Supabase.
  - Services own permissions, building scope, tenant access level and all derivation. Repositories only query.
  - DTOs live in `app/types/**`; shared constants in `app/utils/constants/**`; pure client helpers in `app/utils/**`.
  - Never edit `app/types/database.types.ts` by hand. Functions missing from it are called with `as never` casts, as in `server/repositories/contracts/deposit-reconciliation.ts`.
  - No browser Supabase table queries.
- **Scope is security:**
  - `move-in-status` requires `contracts.read` and `assertBuildingScope(…, 'read')` before any other read. Sub-items never widen access: portal state needs `tenant.account.provision` **and** `full` tenant access; DOCX missing labels need `contract-documents.issue` (they come from the same `check`).
  - Nothing in this wave writes data except the existing create/issue/provision paths.
- **Production database access:**
  - This wave has **no migration**. Subagents never connect to the database. The controller runs read-only queries and the single `BEGIN…ROLLBACK` fixture in Task 1.
  - Never run `supabase db push`, backfills, data repair or destructive SQL.
- **Behavior compatibility:**
  - Existing missing codes (`lessor.*`, `tenant.*`, `occupant[i].*`, `invoice_profile`, `billing.schedule`, `terms.*`) keep their exact strings and labels.
  - Existing blocker/warning `code` values and `message` strings stay unchanged; only `meta.meter_type` is added.
  - The 409 shapes `TENANT_DUPLICATE` / `TENANT_IDENTITY_CONFLICT` and the 422 `CONTRACT_DOCUMENT_INCOMPLETE` keep their current fields; new fields are additive.
- **UI and copy:**
  - Copy is Vietnamese with full diacritics; if unsure, use English. No unaccented Vietnamese.
  - Icons only through nuxt-svgo components from `app/assets/icons/` (`IconCheckCircle`, `IconAlertCircle`, `IconInfoCircle`, `IconArrowRight` exist); no inline `<svg>`.
  - Follow `.agents/skills/zeno-house/references/ui-polish-workflow.md` (`frontend-design` + Hallmark at focused depth) and reuse `UiSurfacePanel`, `UiBadge`, `UiButton`, `UiAlert`, `UiSkeleton`, `UiSection`. No new tokens, themes or primitives.
- **Lint (CI gate; ESLint cannot run in this sandbox):**
  - Exactly one `import … from 'vitest'` line per test file.
  - Vue attribute order: `v-if`/`v-for` → `key` → `v-model` → other attributes → events.
  - Keep the existing import order style.
- **Commits and tests:**
  - One commit per task with `HUSKY=0 git commit`. The message ends with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
  - Run tests with `npx vitest run <paths>`. Ignore the `EPERM … /Users/thanhtung.nguyen/package.json` and `MISSING DEPENDENCY happy-dom` banner lines.
  - Typecheck with `npx vue-tsc -b --noEmit` (`npm run typecheck` is equivalent if `vue-tsc -b` is unavailable).

## Review Focus

1. **A follow-up reported as done without server state.** The Done screen must never show a green item from client memory (`issuedDoc`, the deposit mode the user picked, a cached response from another contract or account). Loading and error states show no item as done, and `unavailable` is neutral. Pinned in Task 4 service tests ("unavailable never done", "deposit uses the RPC, not the form"), Task 5 component tests (loading/error render zero done badges) and Task 6 page test (status refreshes after the DOCX issue settles and is keyed by contract id).
2. **Scope or privacy leak through move-in status.** A manager or a basic-access owner must not learn the tenant's portal account state, and an out-of-scope caller must get 403/404 before any sub-read. Pinned in Task 4 ("manager sees portal unavailable", "basic access stays unavailable without reading the link", "scope check runs before any repository read").
3. **Tenant code race masking an identity conflict.** A same-name, same-phone race must end as `TENANT_DUPLICATE`/`TENANT_IDENTITY_CONFLICT`, never 500, and the retry must be bounded and must not swallow non-code errors. Pinned in Task 1 repository tests (four cases) and the controller fixture proving `tenants_code_uq` fires first.
4. **DOCX rules drifting from templates.** Readiness on the create page, `check`, `preview` and `issue` must evaluate the same template declaration; the appendix must not inherit contract-only rules; a blank address or bank number must not render silently. Pinned in Task 2 (coverage table, appendix isolation) and Task 3 (every entry point passes the template; 422 lists every missing field and the template).
5. **Exception links landing on the wrong row or cell.** Room keys are shared by sequential tenancies; the current filter can hide the row; the mobile input is a different element; meter type used to be guessed from message text. Pinned in Task 7 (`meta.meter_type` on every meter code), Task 8 builder tests and Task 9 grid tests (filter widening, desktop and mobile focus, override modal opens with the right meter).

## Open decisions / rulings (docs are silent; recommended defaults applied in this plan)

| ID | Question | Ruling applied (recommended default) | Alternative |
|---|---|---|---|
| R1 | Whose portal account does the Done screen track? | The primary tenant only. Roommates are managed later from the account settings. | One row per occupant. |
| R2 | When is the deposit item done? | `received >= agreed` using `contract_deposit_received` (D-11). Agreed 0 → `not_required`. Partial → pending with outstanding amount. | Done when any receipt exists. |
| R3 **(owner confirms)** | What counts as "room handover" done? | Contract-linked `handover_in` readings for every metered utility (electricity unless `fixed`, water only `per_m3`). Inventory is context only. Handover readings stay optional at create. | Also require ≥ 1 handover inventory item, or a signed handover document (none exists today). |
| R4 | Is the DOCX item done at `issued` or only at `signed`? | `issued` or `signed` (signing is tracked on the contract page and is not part of move-in). | Done only at `signed`. |
| R5 | How are missing permissions shown? | `unavailable`: neutral icon, a one-line reason, no link, never counted as done or pending. | Hide the row. |
| R6 | Tenant code race handling | Retry `tenants_code_uq` up to 3 attempts with a recomputed code; then 409 `TENANT_CODE_CONFLICT` with `details.retryable = true`. No advisory lock, no migration. | Advisory lock per prefix in an RPC (needs a migration). |
| R7 | Unique index for phone/ID | Not needed: both indexes exist in production with 0 duplicates. | — |
| R8 | Appendix template rules | `lessor.identity` + `tenant.identity` only. Appendix issuing stays disabled (`assertContractType`). | Mirror the contract template. |
| R9 | New contract-template rules | Add `building.address`, `room.number` and non-blank invoice bank name / account holder / account number. Production impact: none (checked). | Keep the old rule list. |
| R10 | Which rows feed the exception review? | Rows that still need a draft decision (same as the `Cần xử lý` filter: not vacant baseline, not issued/paid/partial). Blockers first, then warnings, by room number. | All rows including issued. |
| R11 | Where do rate blockers link? | Building settings `#basics` (rates live there); checkout → `row.checkoutHref`; duplicate invoice → `invoicePath`; occupant fallback → `contractPath#occupants`. | Open the row drawer only. |
| R12 | Fix links for DOCX missing items | The Done screen and `#documents` show labels; per-field deep links into tenant/building settings are a follow-up (Wave 5 deep-link helper P08-2). | Add `fixHref` per missing item now. |

Only **R3** needs the owner's confirmation before Task 10. Everything else is implementable as ruled; the controller records R1–R12 in the verification record.

---

### Task 1: Tenant code race no longer masks identity conflicts (P02-2)

**Files:**
- Modify: `server/repositories/tenants/identity-errors.ts`, `server/repositories/tenants/index.ts` (`insert`, `insertMany`, a shared payload builder)
- Test: `tests/server/tenants/identity-repository.test.ts` (append a `describe`)
- Create (controller-only fixture): `supabase/tests/p02-2-tenant-identity-index-order.sql`

**Interfaces:**
- Consumes: `buildUniqueTenantCode` (unchanged), `throwIfTenantIdentityViolation` (unchanged), `TenantService.create` / `bulkCreate` (unchanged).
- Produces:
  - `isTenantCodeViolation(error: unknown): boolean` — `23505` whose message or details name `tenants_code_uq`.
  - `TENANT_CODE_ATTEMPTS = 3`.
  - `TenantRepository.insert` / `insertMany` retry a code violation with recomputed codes; an identity violation on any attempt throws `TenantIdentityUniqueViolation`; after 3 code violations they throw 409 `{ code: 'TENANT_CODE_CONFLICT', message: 'Hệ thống đang tạo nhiều hồ sơ cùng lúc. Vui lòng thử lại.', details: { retryable: true } }`.
  - The quick-create dialog needs no change: `useTenantQuickCreate` already maps any other 409 to `{ kind: 'conflict', message }`.

**Step 1: Write the failing tests** — append to `tests/server/tenants/identity-repository.test.ts` (it already imports `describe, expect, it, vi` from `vitest` and mocks `../../../server/utils/db`):

```ts
describe('tenant code race', () => {
  const codeError = { code: '23505', message: 'duplicate key value violates unique constraint "tenants_code_uq"' }
  const phoneError = { code: '23505', message: 'duplicate key value violates unique constraint "tenants_phone_uq"' }
  const year = new Date().getUTCFullYear()
  const row = (code: string) => ({
    id: 't-new', code, full_name: 'Fictional Tenant', phone: '0900000000', email: null, id_number: null,
    status: 'active', created_at: '2026-12-04T00:00:00Z', updated_at: '2026-12-04T00:00:00Z',
  })

  // One fake `tenants` table: code lookups read `existing[n]`, writes consume `results` in order.
  async function fakeTenants(results: Array<{ data: unknown; error: unknown }>, existing: string[][]) {
    const { db } = await import('../../../server/utils/db')
    const inserted: Array<Record<string, unknown>> = []
    let reads = 0
    vi.mocked(db).mockReturnValue({
      from: () => {
        let payload: unknown = null
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'eq', 'like', 'ilike']) query[method] = () => query
        query.insert = (value: unknown) => { payload = value; return query }
        query.single = () => {
          inserted.push(payload as Record<string, unknown>)
          return Promise.resolve(results.shift())
        }
        query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (payload) {
            inserted.push(...(payload as Array<Record<string, unknown>>))
            return Promise.resolve(results.shift()).then(resolve, reject)
          }
          const codes = existing[Math.min(reads++, existing.length - 1)] ?? []
          return Promise.resolve({ data: codes.map(code => ({ code })), error: null }).then(resolve, reject)
        }
        return query
      },
    } as never)
    return inserted
  }

  const input = { full_name: 'Fictional Tenant', phone: '0900000000' }

  it('retries a code collision with a fresh code and returns the tenant', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: row(`ft-${year}-0002`), error: null }],
      [[], [`ft-${year}-0001`]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const tenant = await TenantRepository.insert({} as never, input)
    expect(tenant.code).toBe(`ft-${year}-0002`)
    expect(inserted.map(payload => payload.code)).toEqual([`ft-${year}-0001`, `ft-${year}-0002`])
  })

  it('surfaces the identity conflict that the code collision was hiding', async () => {
    await fakeTenants([{ data: null, error: codeError }, { data: null, error: phoneError }], [[], [`ft-${year}-0001`]])
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toBeInstanceOf(TenantIdentityUniqueViolation)
  })

  it('stops after three code collisions with a retryable 409', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: null, error: codeError }, { data: null, error: codeError }],
      [[]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toMatchObject({
      statusCode: 409,
      data: { error: { code: 'TENANT_CODE_CONFLICT', details: { retryable: true } } },
    })
    expect(inserted).toHaveLength(3)
  })

  it('retries a bulk insert whose codes collided', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: [row(`ft-${year}-0002`)], error: null }],
      [[], [`ft-${year}-0001`]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const created = await TenantRepository.insertMany({} as never, [input])
    expect(created).toHaveLength(1)
    expect(inserted.map(payload => payload.code)).toEqual([`ft-${year}-0001`, `ft-${year}-0002`])
  })

  it('does not retry other database errors', async () => {
    const inserted = await fakeTenants([{ data: null, error: { code: '42501', message: 'permission denied' } }], [[]])
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toMatchObject({ statusCode: 500 })
    expect(inserted).toHaveLength(1)
  })
})
```

`insertMany` reads codes with `.like('code', '%-<year>-%')` and `insert` with `.ilike('code', '<prefix>-%')`; the fake answers both with `existing[n]`. If `mapTenant` needs more row fields, add them to `row()`; do not change the assertions.

**Step 2:** Run `npx vitest run tests/server/tenants/identity-repository.test.ts`. Expected: FAIL (first case gets a 500 from `throwDbError`; the 409 case is missing).

**Step 3: Implement**

`server/repositories/tenants/identity-errors.ts` — add:

```ts
export function isTenantCodeViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown; details?: unknown }
  return record.code === '23505' && `${String(record.message ?? '')} ${String(record.details ?? '')}`.includes('tenants_code_uq')
}

export function throwTenantCodeConflict(): never {
  throw createError({
    statusCode: 409,
    data: { error: { code: 'TENANT_CODE_CONFLICT', message: 'Hệ thống đang tạo nhiều hồ sơ cùng lúc. Vui lòng thử lại.', details: { retryable: true } } },
  })
}
```

`server/repositories/tenants/index.ts`:

```ts
import { isTenantCodeViolation, throwIfTenantIdentityViolation, throwTenantCodeConflict, type TenantIdentityField } from './identity-errors'

// Same-initials creates race on `tenants_code_uq`, which Postgres checks before the identity
// indexes; retrying with a fresh code surfaces the real identity conflict (or succeeds).
const TENANT_CODE_ATTEMPTS = 3

function tenantInsertPayload(input: TenantCreateInput) {
  return {
    full_name: input.full_name,
    phone: input.phone,
    email: input.email ?? null,
    id_number: input.id_number ?? null,
    date_of_birth: input.date_of_birth ?? null,
    permanent_address: input.permanent_address ?? null,
    notes: input.notes ?? null,
    gender: input.gender ?? null,
    occupation: input.occupation ?? null,
    id_issued_date: input.id_issued_date ?? null,
    id_issued_place: input.id_issued_place ?? null,
    id_card_front_path: null,
    id_card_back_path: null,
    emergency_contact_name: input.emergency_contact_name ?? null,
    emergency_contact_phone: input.emergency_contact_phone ?? null,
  }
}
```

`insert`:

```ts
async insert(event: H3Event, input: TenantCreateInput): Promise<Tenant> {
  const client = await serverSupabaseClient(event)
  for (let attempt = 1; ; attempt++) {
    const code = await buildUniqueTenantCode(event, input.full_name, new Date().toISOString())
    const { data, error } = await client
      .from('tenants')
      .insert({ code, ...tenantInsertPayload(input) } as never)
      .select()
      .single()
    if (!error) return mapTenant(data)
    throwIfTenantIdentityViolation(error)
    if (!isTenantCodeViolation(error)) throwDbError(error, 'tenants.insert')
    if (attempt >= TENANT_CODE_ATTEMPTS) throwTenantCodeConflict()
  }
},
```

`insertMany`: move the existing code-allocation block (the `like('code', …)` read, `nextByPrefix` and payload mapping) inside the same bounded loop, build each payload as `{ code, ...tenantInsertPayload(input) }`, and apply the same three-way error handling with context `'tenants.insertMany'`. Keep `throwIfTenantIdentityViolation` first so an identity violation is never retried.

**Step 4:** Run `npx vitest run tests/server/tenants tests/server/tenants.api.test.ts tests/composables/useTenantQuickCreate.test.ts tests/components/tenants/TenantQuickCreateDialog.test.ts`. Expected: PASS. Run the typecheck.

**Step 5: Write the controller-only fixture** `supabase/tests/p02-2-tenant-identity-index-order.sql` (not run by subagents). It documents why the retry is needed and that the identity indexes still enforce normalized uniqueness:

```sql
-- P02-2: a same-code + same-phone insert is reported by tenants_code_uq (checked first), and a
-- fresh code then hits tenants_phone_uq / tenants_id_number_uq after normalization.
-- Rollback only. Every row is fictional (codes zz-2099-*, phones 0999…). Run in ONE transaction.
-- Negative control: drop `tenants_code_uq` from the expected name in CHECK 1 and the run must fail.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';
do $$
declare
  v_constraint text;
begin
  insert into public.tenants (code, full_name, phone, id_number)
  values ('zz-2099-0001', 'Khách Giả Lập', '0999000001', 'ZZTEST0001');

  begin
    insert into public.tenants (code, full_name, phone) values ('zz-2099-0001', 'Khách Giả Lập', '0999000001');
    raise exception 'CHECK 1 FAILED: duplicate code and phone were accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_code_uq' then raise exception 'CHECK 1 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 1 ok: % reports first', v_constraint;
  end;

  begin
    insert into public.tenants (code, full_name, phone) values ('zz-2099-0002', 'Khách Giả Lập', '+84 999 000 001');
    raise exception 'CHECK 2 FAILED: normalized duplicate phone was accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_phone_uq' then raise exception 'CHECK 2 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 2 ok';
  end;

  begin
    insert into public.tenants (code, full_name, phone, id_number) values ('zz-2099-0003', 'Khách Giả Lập', '0999000002', 'zz test 0001');
    raise exception 'CHECK 3 FAILED: normalized duplicate id number was accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_id_number_uq' then raise exception 'CHECK 3 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 3 ok';
  end;
end $$;
rollback;
```

If `public.tenants` requires more non-null columns, add fictional values; keep the three checks unchanged.

**Step 6:** Commit `fix(tenants): retry tenant code collisions so identity conflicts surface (P02-2)` with the trailer.

---

### Task 2: Per-template DOCX required fields (P02-3, D-03)

**Files:**
- Modify: `server/assets/contract-templates/manifest.ts`, `server/services/contract-documents/missing.ts`
- Create: `tests/__fixtures__/contract-document-sources.ts` (moves the `party` / `sources` helpers out of `build-data.test.ts`)
- Modify: `tests/server/contract-documents/build-data.test.ts` (import the fixture; pass the template to `collectMissing`)
- Test: create `tests/server/contract-documents/required-fields.test.ts`

**Interfaces:**
- Produces:
  - `DOC_REQUIRED_FIELDS` (readonly tuple) and `type DocRequiredField` in `manifest.ts`: `'lessor.identity' | 'tenant.identity' | 'occupants.identity' | 'building.address' | 'room.number' | 'invoice_profile' | 'billing.schedule' | 'terms.notice_days' | 'terms.deposit_refund_days' | 'terms.renewal_months' | 'terms.extra_occupant_fee' | 'terms.drilling_fee' | 'terms.fingerprint_reset_fee'`.
  - `TemplateManifestEntry.requiredFields: readonly DocRequiredField[]`.
    - `hop-dong-thue-phong`: all thirteen, in that order.
    - `phu-luc-hop-dong`: `['lessor.identity', 'tenant.identity']` (ruling R8).
  - `collectMissing(src: ContractDocumentSources, template: Pick<TemplateManifestEntry, 'requiredFields'>): MissingItem[]`.
  - New missing codes: `building.address` ("Địa chỉ tòa nhà"), `room.number` ("Số phòng"), `invoice_profile.bank_name` ("Tên ngân hàng trên hồ sơ thanh toán"), `invoice_profile.account_holder` ("Chủ tài khoản trên hồ sơ thanh toán"), `invoice_profile.account_number` ("Số tài khoản trên hồ sơ thanh toán"). All existing codes and labels are unchanged.
- `manifest.ts` must not import from `server/services/**` (assets stay dependency-free); `missing.ts` imports the type from the manifest.

**Step 1: Move the fixture.** Create `tests/__fixtures__/contract-document-sources.ts` exporting `docParty(name, overrides?)` and `contractDocumentSources(overrides?)` with the exact bodies of `party()` and `sources()` from `tests/server/contract-documents/build-data.test.ts:10-43`, typed with `ContractDocumentSources` / `DocParty` from `server/services/contract-documents/build-data`. Replace the local helpers in `build-data.test.ts` with imports (alias `const party = docParty; const sources = contractDocumentSources`) and change the three `collectMissing(sources(…))` calls to `collectMissing(sources(…), CONTRACT_TEMPLATES['hop-dong-thue-phong'])`.

**Step 2: Write the failing test** — `tests/server/contract-documents/required-fields.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { CONTRACT_TEMPLATES, DOC_REQUIRED_FIELDS } from '../../../server/assets/contract-templates/manifest'
import { collectMissing } from '../../../server/services/contract-documents/missing'
import { contractDocumentSources as sources, docParty as party } from '../../__fixtures__/contract-document-sources'

const contract = CONTRACT_TEMPLATES['hop-dong-thue-phong']
const appendix = CONTRACT_TEMPLATES['phu-luc-hop-dong']
const codes = (template: typeof contract, overrides: Parameters<typeof sources>[0]) =>
  collectMissing(sources(overrides), template).map(item => item.code)

describe('template required-field declarations', () => {
  it('every template declares known, unique required fields', () => {
    for (const entry of Object.values(CONTRACT_TEMPLATES)) {
      expect(entry.requiredFields.length, entry.key).toBeGreaterThan(0)
      expect(new Set(entry.requiredFields).size, entry.key).toBe(entry.requiredFields.length)
      for (const field of entry.requiredFields) expect(DOC_REQUIRED_FIELDS).toContain(field)
    }
  })

  it('a complete source passes every template', () => {
    for (const entry of Object.values(CONTRACT_TEMPLATES)) expect(collectMissing(sources(), entry), entry.key).toEqual([])
  })

  it('the appendix does not inherit contract-only rules', () => {
    const base = sources()
    expect(codes(appendix, {
      invoiceProfile: null,
      building: { ...base.building, address: '', paymentDueDay: null },
      lessor: { ...base.lessor!, noticeDays: null as never },
      occupants: [party('Người Ở', { idNumber: null })],
    })).toEqual([])
    expect(codes(appendix, { lessor: null })).toContain('lessor.full_name')
    expect(codes(appendix, { tenant: party('Khách', { phone: null }) })).toEqual(['tenant.phone'])
  })
})

describe('contract template rules — a blank source never renders silently', () => {
  const base = sources()
  const cases: Array<[string, Parameters<typeof sources>[0], string]> = [
    ['lessor identity', { lessor: { ...base.lessor!, lessorIdNumber: null as never } }, 'lessor.id_number'],
    ['tenant identity', { tenant: party('Khách', { permanentAddress: '  ' }) }, 'tenant.permanent_address'],
    ['roommate identity', { occupants: [party('Người Ở B', { idIssuedDate: null })] }, 'occupant[1].id_issued_date'],
    ['building address', { building: { ...base.building, address: ' ' } }, 'building.address'],
    ['room number', { contract: { ...base.contract, roomNumber: '' } }, 'room.number'],
    ['invoice profile', { invoiceProfile: null }, 'invoice_profile'],
    ['bank name', { invoiceProfile: { ...base.invoiceProfile!, bankName: '' } }, 'invoice_profile.bank_name'],
    ['account holder', { invoiceProfile: { ...base.invoiceProfile!, accountHolder: ' ' } }, 'invoice_profile.account_holder'],
    ['account number', { invoiceProfile: { ...base.invoiceProfile!, accountNumber: '' } }, 'invoice_profile.account_number'],
    ['billing schedule', { building: { ...base.building, paymentDueDay: null } }, 'billing.schedule'],
    ['notice days', { lessor: { ...base.lessor!, noticeDays: null as never } }, 'terms.notice_days'],
    ['fingerprint fee', { lessor: { ...base.lessor!, fingerprintResetFee: null as never } }, 'terms.fingerprint_reset_fee'],
  ]
  it.each(cases)('%s', (_name, overrides, code) => {
    expect(codes(contract, overrides)).toContain(code)
  })

  it('keeps the existing labels for existing codes', () => {
    const missing = collectMissing(sources({ invoiceProfile: null }), contract)
    expect(missing).toContainEqual({ code: 'invoice_profile', label: 'Hồ sơ thanh toán trên hóa đơn' })
  })
})
```

**Step 3:** Run `npx vitest run tests/server/contract-documents/required-fields.test.ts tests/server/contract-documents/build-data.test.ts`. Expected: FAIL (`DOC_REQUIRED_FIELDS` and the second argument do not exist).

**Step 4: Implement**

`manifest.ts`:

```ts
export const DOC_REQUIRED_FIELDS = [
  'lessor.identity', 'tenant.identity', 'occupants.identity', 'building.address', 'room.number',
  'invoice_profile', 'billing.schedule', 'terms.notice_days', 'terms.deposit_refund_days', 'terms.renewal_months',
  'terms.extra_occupant_fee', 'terms.drilling_fee', 'terms.fingerprint_reset_fee',
] as const
export type DocRequiredField = typeof DOC_REQUIRED_FIELDS[number]

export interface TemplateManifestEntry {
  key: 'hop-dong-thue-phong' | 'phu-luc-hop-dong'
  version: number
  file: string
  /** Placeholders that must exist in the DOCX (checked by tests). */
  requiredPaths: string[]
  /** Data rules checked at issue time (D-03); issuing is rejected while any rule reports a gap. */
  requiredFields: readonly DocRequiredField[]
}
```

Add `requiredFields: DOC_REQUIRED_FIELDS` to `hop-dong-thue-phong` and `requiredFields: ['lessor.identity', 'tenant.identity']` to `phu-luc-hop-dong`.

`missing.ts` (replace `collectMissing`; keep `PARTY_FIELDS`, `FIELD_CODE`, `partyMissing`):

```ts
import type { DocRequiredField, TemplateManifestEntry } from '../../assets/contract-templates/manifest'

type Rule = (src: ContractDocumentSources) => MissingItem[]
const blank = (value: unknown) => value == null || String(value).trim() === ''

function lessorParty(src: ContractDocumentSources): DocPartySource {
  const l = src.lessor
  return {
    fullName: l?.lessorFullName ?? null, dateOfBirth: l?.lessorDateOfBirth ?? null,
    permanentAddress: l?.lessorPermanentAddress ?? null, idNumber: l?.lessorIdNumber ?? null,
    idIssuedDate: l?.lessorIdIssuedDate ?? null, idIssuedPlace: l?.lessorIdIssuedPlace ?? null, phone: l?.lessorPhone ?? null,
  }
}

function term(field: 'noticeDays' | 'depositRefundDays' | 'renewalMonths' | 'extraOccupantFee' | 'drillingFee' | 'fingerprintResetFee', code: string, label: string): Rule {
  return src => (src.lessor == null || src.lessor[field] == null ? [{ code, label }] : [])
}

const INVOICE_FIELDS = [
  ['bankName', 'invoice_profile.bank_name', 'Tên ngân hàng trên hồ sơ thanh toán'],
  ['accountHolder', 'invoice_profile.account_holder', 'Chủ tài khoản trên hồ sơ thanh toán'],
  ['accountNumber', 'invoice_profile.account_number', 'Số tài khoản trên hồ sơ thanh toán'],
] as const

const RULES: Record<DocRequiredField, Rule> = {
  'lessor.identity': src => partyMissing('lessor', 'bên cho thuê', lessorParty(src)),
  'tenant.identity': src => partyMissing('tenant', 'khách đứng tên', src.tenant),
  'occupants.identity': src => src.occupants.flatMap((o, i) =>
    partyMissing(`occupant[${i + 1}]`, o.fullName ? `người ở ${o.fullName}` : `người ở cùng #${i + 1}`, o)),
  'building.address': src => (blank(src.building.address) ? [{ code: 'building.address', label: 'Địa chỉ tòa nhà' }] : []),
  'room.number': src => (blank(src.contract.roomNumber) ? [{ code: 'room.number', label: 'Số phòng' }] : []),
  'invoice_profile': (src) => {
    const profile = src.invoiceProfile
    if (!profile) return [{ code: 'invoice_profile', label: 'Hồ sơ thanh toán trên hóa đơn' }]
    return INVOICE_FIELDS.filter(([key]) => blank(profile[key])).map(([, code, label]) => ({ code, label }))
  },
  'billing.schedule': src => (formatPaymentWindow(src.building) ? [] : [{ code: 'billing.schedule', label: 'Ngày phát hành hóa đơn và hạn thanh toán' }]),
  'terms.notice_days': term('noticeDays', 'terms.notice_days', 'Số ngày báo trước'),
  'terms.deposit_refund_days': term('depositRefundDays', 'terms.deposit_refund_days', 'Số ngày hoàn cọc'),
  'terms.renewal_months': term('renewalMonths', 'terms.renewal_months', 'Số tháng tự gia hạn'),
  'terms.extra_occupant_fee': term('extraOccupantFee', 'terms.extra_occupant_fee', 'Phí người ở vượt'),
  'terms.drilling_fee': term('drillingFee', 'terms.drilling_fee', 'Phí khoan tường'),
  'terms.fingerprint_reset_fee': term('fingerprintResetFee', 'terms.fingerprint_reset_fee', 'Phí làm lại vân tay'),
}

/** Runs only the rules the template declares, in declaration order. */
export function collectMissing(src: ContractDocumentSources, template: Pick<TemplateManifestEntry, 'requiredFields'>): MissingItem[] {
  return template.requiredFields.flatMap(field => RULES[field](src))
}
```

`partyMissing` must also treat whitespace-only strings as missing (it already uses `String(...).trim() === ''`).

**Step 5:** Keep the service compiling: in `server/services/contract-documents/index.ts` pass `CONTRACT_TEMPLATES['hop-dong-thue-phong']` as the second argument of the four existing `collectMissing(sources)` calls (Task 3 replaces this with the per-type template). Run `npx vitest run tests/server/contract-documents` and the typecheck. Expected: PASS (`service.test.ts` mocks `collectMissing`).

**Step 6:** Commit `feat(contract-documents): per-template required fields checked at issue (P02-3, D-03)`.

---

### Task 3: Every DOCX entry point evaluates the template's own rules (P02-3)

**Files:**
- Modify: `server/services/contract-documents/index.ts`, `app/types/contract-documents.ts`
- Test: `tests/server/contract-documents/service.test.ts` (append), `tests/server/contracts/create-never-blocked-by-docx.test.ts` (create)

**Interfaces:**
- Consumes: `collectMissing(src, template)` (Task 2), `CONTRACT_TEMPLATES`, `TEMPLATE_KEY_BY_TYPE`.
- Produces:
  - `templateFor(type: DocType): TemplateManifestEntry` (module-private).
  - `check`, `preview`, `issue` use `templateFor(input.type)`; `readiness` uses `templateFor('contract')`.
  - `ContractDocumentReadiness` gains `template: { key: string; version: number }`.
  - 422 `CONTRACT_DOCUMENT_INCOMPLETE` details become `{ reason, missing, template: { key, version } }` (additive).
  - `ContractService.create` stays free of any contract-document import (creation is never blocked by DOCX).

**Step 1: Write the failing tests** — append to `tests/server/contract-documents/service.test.ts`:

```ts
describe('per-template required fields (D-03)', () => {
  const template = expect.objectContaining({ key: 'hop-dong-thue-phong', requiredFields: expect.any(Array) })

  it('check, preview, issue and readiness all evaluate the contract template', async () => {
    gatherReadinessSources.mockResolvedValue({ buildingId: 'b-1', sources: { any: true } })
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.check(ev(), owner, 'c-1', { type: 'contract' })
    await ContractDocumentService.preview(ev(), owner, 'c-1', { type: 'contract', signed_date: '2026-11-12' })
    await ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)
    await ContractDocumentService.readiness(ev(), owner, { room_id: 'r-1', tenant_id: 't-1', occupant_tenant_ids: [] })
    expect(collectMissing).toHaveBeenCalledTimes(4)
    for (const call of collectMissing.mock.calls) expect(call[1]).toEqual(template)
  })

  it('issue rejects with every missing field and the template, before reserving', async () => {
    const missing = [
      { code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' },
      { code: 'invoice_profile.account_number', label: 'Số tài khoản trên hồ sơ thanh toán' },
    ]
    collectMissing.mockReturnValue(missing)
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toMatchObject({
      statusCode: 422,
      data: { error: { details: { reason: 'CONTRACT_DOCUMENT_INCOMPLETE', missing, template: { key: 'hop-dong-thue-phong', version: 1 } } } },
    })
    expect(repo.reserve).not.toHaveBeenCalled()
  })

  it('check reports the template it evaluated', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const result = await ContractDocumentService.check(ev(), owner, 'c-1', { type: 'contract' })
    expect(result).toEqual({ ready: true, missing: [], template: { key: 'hop-dong-thue-phong', version: 1 } })
  })
})
```

Check the 422 error shape produced by `throwValidationError(message, details)` in `server/utils/errors.ts`; if it nests details differently, match that shape in the assertion (do not change the helper).

`tests/server/contracts/create-never-blocked-by-docx.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('contract creation is never blocked by DOCX readiness (D-03)', () => {
  it('the create service and RPC wrapper do not depend on contract documents', () => {
    for (const file of ['server/services/contracts/index.ts', 'server/repositories/contracts/index.ts']) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8')
      expect(source, file).not.toMatch(/contract-documents|collectMissing|CONTRACT_DOCUMENT_INCOMPLETE/)
    }
  })
})
```

**Step 2:** Run `npx vitest run tests/server/contract-documents/service.test.ts tests/server/contracts/create-never-blocked-by-docx.test.ts`. Expected: FAIL (single-argument calls, no `template`).

**Step 3: Implement** in `server/services/contract-documents/index.ts`:

```ts
function templateFor(type: DocType): TemplateManifestEntry {
  return CONTRACT_TEMPLATES[TEMPLATE_KEY_BY_TYPE[type]]
}

function templateRef(entry: TemplateManifestEntry) {
  return { key: entry.key, version: entry.version }
}

function assertComplete(missing: MissingItem[], entry: TemplateManifestEntry) {
  if (missing.length > 0) {
    throwValidationError('Thiếu thông tin để xuất tài liệu', { reason: 'CONTRACT_DOCUMENT_INCOMPLETE', missing, template: templateRef(entry) })
  }
}
```

- `check`: `const template = templateFor(input.type)`, `const missing = collectMissing(sources, template)`, return `{ ready: missing.length === 0, missing, template: templateRef(template) }`.
- `preview` / `issue`: replace the inline checks with `assertComplete(collectMissing(sources, template), template)`. In `issue`, reuse that same `template` for `loadTemplate` (pass the entry instead of re-resolving it).
- `readiness`: `templateFor('contract')`, same return shape as `check`.
- Import `MissingItem` from `./missing`.
- `app/types/contract-documents.ts`: add `template: { key: string; version: number }` to `ContractDocumentReadiness`. Fix test fixtures typed as `ContractDocumentReadiness` (create-page and dialog tests) by adding `template: { key: 'hop-dong-thue-phong', version: 1 }`.

**Step 4:** Run `npx vitest run tests/server/contract-documents tests/server/contracts tests/components/contracts/ContractDocumentIssueDialog.test.ts tests/pages/contract-create-docx.spec.ts`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(contract-documents): check, preview, issue and readiness share the template rules (P02-3)`.

---

### Task 4: Server move-in status endpoint (P03-3, D-05)

**Files:**
- Create: `app/types/contract-move-in.ts`, `server/repositories/contracts/move-in-status.ts`, `server/services/contracts/move-in-status.ts`, `server/api/contracts/[id]/move-in-status.get.ts`
- Test: create `tests/server/contracts/move-in-status.test.ts`

**Interfaces:**
- Consumes: `ContractRepository.findByIdentifier`, `BuildingRepository.findById`, `ContractDocumentRepository.listByContract`, `ContractDocumentService.check` (Task 3), `TenantAuthorizationService.resolveAccess`, `TenantAccountService.getStatus`, `assertBuildingScope`, `can`, `requireCapability`, live RPC `contract_deposit_received(p_contract_id uuid)`.
- Produces:
  - DTO `ContractMoveInStatus` (below), served as `{ data }` by `GET /api/contracts/:id/move-in-status` (`:id` = UUID or contract code, like the other contract routes).
  - `ContractMoveInRepository.depositReceived(event, contractId): Promise<number | null>` (`null` when the RPC is not deployed), `handoverInMeters(event, contractId): Promise<MeterType[]>`, `inventoryCount(event, contractId): Promise<number>`.
  - Pure, exported for tests: `depositStatus(agreed, received)`, `requiredHandoverMeters(building)`, `handoverStatus(required, recorded, inventoryCount)`.
  - No audit (read-only), no cache.

`app/types/contract-move-in.ts`:

```ts
import type { ContractDocumentMissing } from './contract-documents'
import type { TenantAccountStatus } from './tenant-accounts'

export type MoveInItemState = 'done' | 'pending' | 'not_required' | 'unavailable'
export type MoveInMeter = 'electricity' | 'water'

export interface ContractMoveInStatus {
  contractId: string
  contractCode: string
  tenantCode: string
  deposit: { state: MoveInItemState; agreed: number; received: number | null; outstanding: number | null }
  document: {
    state: MoveInItemState
    status: 'issued' | 'signed' | 'failed' | 'pending' | 'not_issued' | null
    documentId: string | null
    missing: ContractDocumentMissing[]
  }
  portalAccount: { state: MoveInItemState; accountStatus: TenantAccountStatus | null; hasAccount: boolean }
  handover: { state: MoveInItemState; missingMeters: MoveInMeter[]; inventoryCount: number }
  checkedAt: string
}
```

**Step 1: Write the failing tests** — `tests/server/contracts/move-in-status.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const findContract = vi.fn()
const findBuilding = vi.fn()
const assertBuildingScope = vi.fn()
const listDocuments = vi.fn()
const checkDocument = vi.fn()
const resolveAccess = vi.fn()
const accountStatus = vi.fn()
const moveInRepo = { depositReceived: vi.fn(), handoverInMeters: vi.fn(), inventoryCount: vi.fn() }

vi.mock('../../../server/repositories/contracts', () => ({ ContractRepository: { findByIdentifier: findContract } }))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: { findById: findBuilding } }))
vi.mock('../../../server/repositories/contract-documents', () => ({ ContractDocumentRepository: { listByContract: listDocuments } }))
vi.mock('../../../server/repositories/contracts/move-in-status', () => ({ ContractMoveInRepository: moveInRepo }))
vi.mock('../../../server/services/contract-documents', () => ({ ContractDocumentService: { check: checkDocument } }))
vi.mock('../../../server/services/tenants/authorization', () => ({ TenantAuthorizationService: { resolveAccess } }))
vi.mock('../../../server/services/tenant-portal/accounts', () => ({ TenantAccountService: { getStatus: accountStatus } }))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope }))

const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'm-1', app_metadata: { role: 'manager' } } as AuthUser
const ev = () => ({ context: {} }) as never
const contract = {
  id: 'c-1', contractCode: 'hd-zh-2026-0001', buildingId: 'b-1', tenantId: 't-1', deposit: 5_000_000,
  tenant: { id: 't-1', code: 'nva-2026-0001', fullName: 'Khách Giả Lập', phone: '0999000001' },
}
const docRow = (over: Record<string, unknown>) => ({ id: 'd-1', type: 'contract', amendment_id: null, version_no: 1, status: 'issued', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', (user: AuthUser, cap: string) => {
    const role = String(user.app_metadata?.role)
    if (cap === 'tenant.account.provision') return role === 'owner' || role === 'admin'
    return ['owner', 'admin', 'manager'].includes(role)
  })
  findContract.mockResolvedValue(contract)
  findBuilding.mockResolvedValue({ id: 'b-1', electricityPricingType: 'per_kwh', waterPricingType: 'per_m3' })
  assertBuildingScope.mockResolvedValue(undefined)
  listDocuments.mockResolvedValue([])
  checkDocument.mockResolvedValue({ ready: false, missing: [{ code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' }], template: { key: 'hop-dong-thue-phong', version: 1 } })
  resolveAccess.mockResolvedValue({ level: 'full', tenant: { id: 't-1' } })
  accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: false, email: null, status: null, linkedAt: null, health: 'none' })
  moveInRepo.depositReceived.mockResolvedValue(2_000_000)
  moveInRepo.handoverInMeters.mockResolvedValue(['electricity'])
  moveInRepo.inventoryCount.mockResolvedValue(3)
})

async function service() {
  return (await import('../../../server/services/contracts/move-in-status')).ContractMoveInService
}

describe('ContractMoveInService.getStatus', () => {
  it('builds every item from server state', async () => {
    const status = await (await service()).getStatus(ev(), owner, 'hd-zh-2026-0001')
    expect(status).toMatchObject({
      contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
      deposit: { state: 'pending', agreed: 5_000_000, received: 2_000_000, outstanding: 3_000_000 },
      document: { state: 'pending', status: 'not_issued', documentId: null, missing: [{ code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' }] },
      portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
      handover: { state: 'pending', missingMeters: ['water'], inventoryCount: 3 },
    })
    expect(moveInRepo.depositReceived).toHaveBeenCalledWith(expect.anything(), 'c-1')
  })

  it('checks capability and building scope before any other read', async () => {
    assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    await expect((await service()).getStatus(ev(), owner, 'c-1')).rejects.toMatchObject({ statusCode: 403 })
    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), owner, 'b-1', 'read')
    for (const fn of [findBuilding, listDocuments, resolveAccess, accountStatus, ...Object.values(moveInRepo)]) expect(fn).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown contract', async () => {
    findContract.mockResolvedValue(null)
    await expect((await service()).getStatus(ev(), owner, 'missing')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('marks done only from server rows', async () => {
    moveInRepo.depositReceived.mockResolvedValue(5_000_000)
    moveInRepo.handoverInMeters.mockResolvedValue(['electricity', 'water'])
    listDocuments.mockResolvedValue([docRow({ id: 'd-old', version_no: 1, status: 'voided' }), docRow({ id: 'd-2', version_no: 2, status: 'signed' })])
    accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: true, email: 'x@example.test', status: 'active', linkedAt: 't', health: 'linked' })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.deposit.state).toBe('done')
    expect(status.document).toEqual({ state: 'done', status: 'signed', documentId: 'd-2', missing: [] })
    expect(status.portalAccount).toEqual({ state: 'done', accountStatus: 'active', hasAccount: true })
    expect(status.handover.state).toBe('done')
    expect(checkDocument).not.toHaveBeenCalled()
  })

  it('keeps a failed document, a disabled account and a broken auth link pending', async () => {
    listDocuments.mockResolvedValue([docRow({ status: 'failed' })])
    accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: true, email: null, status: 'active', linkedAt: 't', health: 'missing_auth' })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.document).toMatchObject({ state: 'pending', status: 'failed', documentId: 'd-1' })
    expect(status.portalAccount.state).toBe('pending')
  })

  it('shows the portal account as unavailable to a manager without reading it', async () => {
    const status = await (await service()).getStatus(ev(), manager, 'c-1')
    expect(status.portalAccount).toEqual({ state: 'unavailable', accountStatus: null, hasAccount: false })
    expect(resolveAccess).not.toHaveBeenCalled()
    expect(accountStatus).not.toHaveBeenCalled()
  })

  it('keeps basic tenant access unavailable and never reads the link', async () => {
    resolveAccess.mockResolvedValue({ level: 'basic', tenant: { id: 't-1' } })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.portalAccount.state).toBe('unavailable')
    expect(accountStatus).not.toHaveBeenCalled()
  })

  it('degrades a missing deposit RPC to unavailable instead of guessing', async () => {
    moveInRepo.depositReceived.mockResolvedValue(null)
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.deposit).toEqual({ state: 'unavailable', agreed: 5_000_000, received: null, outstanding: null })
  })

  it('hides DOCX missing fields from a caller who cannot issue', async () => {
    vi.stubGlobal('can', (_user: AuthUser, cap: string) => cap === 'contracts.read' || cap === 'contract-documents.read')
    const status = await (await service()).getStatus(ev(), manager, 'c-1')
    expect(status.document).toEqual({ state: 'pending', status: 'not_issued', documentId: null, missing: [] })
    expect(checkDocument).not.toHaveBeenCalled()
  })
})

describe('move-in derivations', () => {
  it('deposit: none, partial, full, over and not required', async () => {
    const { depositStatus } = await import('../../../server/services/contracts/move-in-status')
    expect(depositStatus(5_000_000, 0)).toEqual({ state: 'pending', agreed: 5_000_000, received: 0, outstanding: 5_000_000 })
    expect(depositStatus(5_000_000, 4_999_000).state).toBe('pending')
    expect(depositStatus(5_000_000, 5_000_000)).toEqual({ state: 'done', agreed: 5_000_000, received: 5_000_000, outstanding: 0 })
    expect(depositStatus(5_000_000, 6_000_000).outstanding).toBe(0)
    expect(depositStatus(0, 0).state).toBe('not_required')
  })

  it('handover requires only metered utilities (ruling R3)', async () => {
    const { requiredHandoverMeters, handoverStatus } = await import('../../../server/services/contracts/move-in-status')
    expect(requiredHandoverMeters({ electricityPricingType: 'per_kwh', waterPricingType: 'per_m3' })).toEqual(['electricity', 'water'])
    expect(requiredHandoverMeters({ electricityPricingType: 'tiered', waterPricingType: 'per_person' })).toEqual(['electricity'])
    expect(requiredHandoverMeters({ electricityPricingType: 'fixed', waterPricingType: 'fixed_per_room' })).toEqual([])
    expect(handoverStatus([], [], 0)).toEqual({ state: 'done', missingMeters: [], inventoryCount: 0 })
    expect(handoverStatus(['electricity', 'water'], ['water'], 0)).toEqual({ state: 'pending', missingMeters: ['electricity'], inventoryCount: 0 })
  })
})
```

**Step 2:** Run `npx vitest run tests/server/contracts/move-in-status.test.ts`. Expected: FAIL (modules missing).

**Step 3: Implement**

`server/repositories/contracts/move-in-status.ts`:

```ts
import type { H3Event } from 'h3'
import type { MoveInMeter } from '~/types/contract-move-in'
import { db } from '../../utils/db'

const RECEIVED_RPC = 'contract_deposit_received'

export const ContractMoveInRepository = {
  /** D-11 received chain for one contract; `null` when the function is not deployed yet. */
  async depositReceived(event: H3Event, contractId: string): Promise<number | null> {
    const { data, error } = await db(event).rpc(RECEIVED_RPC as never, { p_contract_id: contractId } as never)
    if (error) {
      const { code, message } = error as { code?: string; message?: string }
      if ((code === '42883' || code === 'PGRST202') && String(message ?? '').includes(RECEIVED_RPC)) return null
      throwDbError(error, 'contracts.moveIn.depositReceived')
    }
    return Number(data ?? 0)
  },

  async handoverInMeters(event: H3Event, contractId: string): Promise<MoveInMeter[]> {
    const { data, error } = await db(event)
      .from('meter_readings')
      .select('meter_type')
      .eq('contract_id', contractId)
      .eq('reading_type', 'handover_in')
    if (error) throwDbError(error, 'contracts.moveIn.handoverInMeters')
    const meters = new Set((data ?? []).map(row => row.meter_type))
    return (['electricity', 'water'] as const).filter(meter => meters.has(meter))
  },

  async inventoryCount(event: H3Event, contractId: string): Promise<number> {
    const { count, error } = await db(event)
      .from('contract_inventory_items')
      .select('id', { count: 'exact', head: true })
      .eq('contract_id', contractId)
    if (error) throwDbError(error, 'contracts.moveIn.inventoryCount')
    return count ?? 0
  },
}
```

Match the `db` import/call style of `server/repositories/inventory.ts` (it calls `db(event).from(…)` synchronously).

`server/services/contracts/move-in-status.ts`:

```ts
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { Building } from '~/types/buildings'
import type { ContractMoveInStatus, MoveInMeter } from '~/types/contract-move-in'
import { ContractRepository } from '../../repositories/contracts'
import { BuildingRepository } from '../../repositories/buildings'
import { ContractDocumentRepository } from '../../repositories/contract-documents'
import { ContractMoveInRepository } from '../../repositories/contracts/move-in-status'
import { assertBuildingScope } from '../../utils/scope'
import { ContractDocumentService } from '../contract-documents'
import { TenantAuthorizationService } from '../tenants/authorization'
import { TenantAccountService } from '../tenant-portal/accounts'

type Status = ContractMoveInStatus

export function depositStatus(agreed: number, received: number | null): Status['deposit'] {
  if (agreed <= 0) return { state: 'not_required', agreed, received, outstanding: received === null ? null : 0 }
  if (received === null) return { state: 'unavailable', agreed, received: null, outstanding: null }
  const outstanding = Math.max(agreed - received, 0)
  return { state: outstanding === 0 ? 'done' : 'pending', agreed, received, outstanding }
}

export function requiredHandoverMeters(building: Pick<Building, 'electricityPricingType' | 'waterPricingType'>): MoveInMeter[] {
  const meters: MoveInMeter[] = []
  if (building.electricityPricingType !== 'fixed') meters.push('electricity')
  if (building.waterPricingType === 'per_m3') meters.push('water')
  return meters
}

export function handoverStatus(required: MoveInMeter[], recorded: MoveInMeter[], inventoryCount: number): Status['handover'] {
  const missingMeters = required.filter(meter => !recorded.includes(meter))
  return { state: missingMeters.length === 0 ? 'done' : 'pending', missingMeters, inventoryCount }
}

async function documentStatus(event: H3Event, user: AuthUser, contractId: string): Promise<Status['document']> {
  if (!can(user, 'contract-documents.read')) return { state: 'unavailable', status: null, documentId: null, missing: [] }
  const current = (await ContractDocumentRepository.listByContract(event, contractId))
    .filter(row => row.type === 'contract' && !row.amendment_id && row.status !== 'voided')
    .sort((a, b) => b.version_no - a.version_no)[0]
  if (current?.status === 'issued' || current?.status === 'signed') {
    return { state: 'done', status: current.status, documentId: current.id, missing: [] }
  }
  if (current) return { state: 'pending', status: current.status as 'failed' | 'pending', documentId: current.id, missing: [] }
  const missing = can(user, 'contract-documents.issue')
    ? (await ContractDocumentService.check(event, user, contractId, { type: 'contract' })).missing
    : []
  return { state: 'pending', status: 'not_issued', documentId: null, missing }
}

async function portalStatus(event: H3Event, user: AuthUser, tenantId: string): Promise<Status['portalAccount']> {
  const unavailable = { state: 'unavailable' as const, accountStatus: null, hasAccount: false }
  if (!can(user, 'tenant.account.provision')) return unavailable
  const access = await TenantAuthorizationService.resolveAccess(event, user, tenantId)
  if (access?.level !== 'full') return unavailable
  const account = await TenantAccountService.getStatus(event, user, tenantId)
  const active = account.hasAccount && account.health === 'linked' && account.status === 'active'
  return { state: active ? 'done' : 'pending', accountStatus: account.status, hasAccount: account.hasAccount }
}

export const ContractMoveInService = {
  async getStatus(event: H3Event, user: AuthUser, identifier: string): Promise<ContractMoveInStatus> {
    requireCapability(user, 'contracts.read', 'Không có quyền xem hợp đồng')
    const contract = await ContractRepository.findByIdentifier(event, identifier)
    if (!contract) throwNotFound('Không tìm thấy hợp đồng')
    await assertBuildingScope(event, user, contract.buildingId, 'read')

    const [building, received, recordedMeters, inventoryCount, document, portalAccount] = await Promise.all([
      BuildingRepository.findById(event, contract.buildingId),
      ContractMoveInRepository.depositReceived(event, contract.id),
      ContractMoveInRepository.handoverInMeters(event, contract.id),
      ContractMoveInRepository.inventoryCount(event, contract.id),
      documentStatus(event, user, contract.id),
      portalStatus(event, user, contract.tenantId),
    ])
    if (!building) throwNotFound('Không tìm thấy tòa nhà')

    return {
      contractId: contract.id,
      contractCode: contract.contractCode,
      tenantCode: contract.tenant.code,
      deposit: depositStatus(contract.deposit, received),
      document,
      portalAccount,
      handover: handoverStatus(requiredHandoverMeters(building), recordedMeters, inventoryCount),
      checkedAt: new Date().toISOString(),
    }
  },
}
```

`server/api/contracts/[id]/move-in-status.get.ts`:

```ts
import { ContractMoveInService } from '../../../services/contracts/move-in-status'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  return { data: await ContractMoveInService.getStatus(event, user, getRouterParam(event, 'id')!) }
})
```

Notes: `ContractDocumentService.check` re-resolves the contract and asserts `read` scope again; that duplicate read is accepted for a one-shot screen. `throwNotFound` / `requireCapability` / `can` are Nitro auto-imports, as in the other services.

**Step 4:** Run `npx vitest run tests/server/contracts tests/server/contract-documents tests/server/tenant-portal/accounts.test.ts`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(contracts): server move-in status for the create Done screen (P03-3, D-05)`.

---

### Task 5: Move-in checklist — helper, composable and component (P03-3)

**Files:**
- Create: `app/utils/contracts/move-in-items.ts`, `app/composables/contracts/useContractMoveInStatus.ts`, `app/components/contracts/ContractMoveInChecklist.vue`
- Test: create `tests/utils/contract-move-in-items.test.ts`, `tests/components/contracts/ContractMoveInChecklist.spec.ts`

**Interfaces:**
- Consumes: `ContractMoveInStatus` (Task 4), `GET /api/contracts/:id/move-in-status`, `contractPath`, `formatCurrency`.
- Produces:
  - `MoveInItem { key: 'deposit' | 'document' | 'portal' | 'handover'; state: MoveInItemState; title: string; detail: string | null; href: string | null; actionLabel: string | null; downloadDocumentId: string | null }`.
  - `buildMoveInItems(status: ContractMoveInStatus): MoveInItem[]` (fixed order deposit → document → portal → handover) and `pendingCount(items)`.
  - `useContractMoveInStatus(contractId: MaybeRefOrGetter<string | null>)` → `{ status, loading, error, refresh }`. `refresh()` ignores a response whose contract id no longer matches the current one and clears `status` before loading, so a previous contract's state is never shown.
  - `<ContractMoveInChecklist :status :loading :error @retry @download>`.

**Copy and links** (each pending item has exactly one action):

| Item | done | pending | not_required / unavailable |
|---|---|---|---|
| deposit | "Đã thu đủ tiền cọc" · `Đã thu {received} / {agreed}` | "Thu tiền cọc" · `Đã thu {received} / {agreed} · còn thiếu {outstanding}` → `contractPath#payments`, "Ghi nhận cọc" | "Hợp đồng không có tiền cọc" / "Chưa kiểm tra được tiền cọc" |
| document | "Đã xuất hợp đồng DOCX" (+ " · đã ký" when signed), action "Tải DOCX" (`downloadDocumentId`) | not issued: "Xuất hợp đồng DOCX" · missing ? `Còn thiếu: a, b, c và N mục khác` : "Đủ thông tin để xuất" → `#documents`, "Mở tài liệu"; failed/pending: "Tạo lại file DOCX" → `#documents` | "Bạn không có quyền xem tài liệu hợp đồng" |
| portal | "Khách đã có tài khoản cổng khách thuê" | no account: "Cấp tài khoản cổng khách thuê" → `/dashboard/settings/tenant-accounts?provision={tenantCode}`, "Cấp tài khoản"; has account: "Kiểm tra tài khoản cổng khách thuê" · disabled → "Tài khoản đang bị khóa" → `?q={tenantCode}`, "Quản lý tài khoản" | "Chủ nhà hoặc quản trị viên cấp tài khoản cổng khách thuê" |
| handover | "Đã ghi số bàn giao" · `{n} món nội thất bàn giao` (or "Không có nội thất bàn giao") | "Ghi số bàn giao" · `Thiếu: Điện, Nước` → `contractPath#meter-readings`, "Ghi số bàn giao" | — |

**Step 1: Write the failing tests**

`tests/utils/contract-move-in-items.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { ContractMoveInStatus } from '~/types/contract-move-in'
import { buildMoveInItems, pendingCount } from '~/utils/contracts/move-in-items'

function status(over: Partial<ContractMoveInStatus> = {}): ContractMoveInStatus {
  return {
    contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
    deposit: { state: 'pending', agreed: 5_000_000, received: 2_000_000, outstanding: 3_000_000 },
    document: { state: 'pending', status: 'not_issued', documentId: null, missing: [
      { code: 'a', label: 'Họ tên bên cho thuê' }, { code: 'b', label: 'Ngày sinh bên cho thuê' },
      { code: 'c', label: 'Số ngày báo trước' }, { code: 'd', label: 'Số ngày hoàn cọc' },
    ] },
    portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
    handover: { state: 'pending', missingMeters: ['electricity', 'water'], inventoryCount: 0 },
    checkedAt: '2026-12-04T00:00:00Z',
    ...over,
  }
}

describe('buildMoveInItems', () => {
  it('links every pending item to the place that resolves it', () => {
    const items = buildMoveInItems(status())
    expect(items.map(i => [i.key, i.state, i.href])).toEqual([
      ['deposit', 'pending', '/dashboard/contracts/hd-zh-2026-0001#payments'],
      ['document', 'pending', '/dashboard/contracts/hd-zh-2026-0001#documents'],
      ['portal', 'pending', '/dashboard/settings/tenant-accounts?provision=nva-2026-0001'],
      ['handover', 'pending', '/dashboard/contracts/hd-zh-2026-0001#meter-readings'],
    ])
    expect(items[0]!.detail).toContain('còn thiếu')
    expect(items[1]!.detail).toBe('Còn thiếu: Họ tên bên cho thuê, Ngày sinh bên cho thuê, Số ngày báo trước và 1 mục khác')
    expect(items[3]!.detail).toBe('Thiếu: Điện, Nước')
    expect(pendingCount(items)).toBe(4)
  })

  it('never links or counts done, not-required or unavailable items', () => {
    const items = buildMoveInItems(status({
      deposit: { state: 'not_required', agreed: 0, received: 0, outstanding: 0 },
      document: { state: 'done', status: 'signed', documentId: 'd-2', missing: [] },
      portalAccount: { state: 'unavailable', accountStatus: null, hasAccount: false },
      handover: { state: 'done', missingMeters: [], inventoryCount: 3 },
    }))
    expect(items.every(i => i.href === null)).toBe(true)
    expect(items[1]).toMatchObject({ title: 'Đã xuất hợp đồng DOCX · đã ký', downloadDocumentId: 'd-2' })
    expect(items[2]!.title).toBe('Chủ nhà hoặc quản trị viên cấp tài khoản cổng khách thuê')
    expect(items[3]!.detail).toBe('3 món nội thất bàn giao')
    expect(pendingCount(items)).toBe(0)
  })

  it('sends a disabled account to the account list instead of provisioning', () => {
    const [, , portal] = buildMoveInItems(status({ portalAccount: { state: 'pending', accountStatus: 'disabled', hasAccount: true } }))
    expect(portal).toMatchObject({ detail: 'Tài khoản đang bị khóa', href: '/dashboard/settings/tenant-accounts?q=nva-2026-0001', actionLabel: 'Quản lý tài khoản' })
  })
})
```

`tests/components/contracts/ContractMoveInChecklist.spec.ts`:

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ContractMoveInChecklist from '~/components/contracts/ContractMoveInChecklist.vue'
import type { ContractMoveInStatus } from '~/types/contract-move-in'

const stubs = {
  UiSurfacePanel: { template: '<div><slot /></div>' },
  UiAlert: { template: '<div role="alert"><slot /></div>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiSkeleton: { template: '<div data-test="skeleton" />' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconCheckCircle: true, IconAlertCircle: true, IconInfoCircle: true, IconArrowRight: true,
}

const done: ContractMoveInStatus = {
  contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
  deposit: { state: 'done', agreed: 5_000_000, received: 5_000_000, outstanding: 0 },
  document: { state: 'done', status: 'issued', documentId: 'd-1', missing: [] },
  portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
  handover: { state: 'done', missingMeters: [], inventoryCount: 0 },
  checkedAt: '2026-12-04T00:00:00Z',
}

const mountWith = (props: Record<string, unknown>) => mount(ContractMoveInChecklist, { props, global: { stubs } })

describe('ContractMoveInChecklist', () => {
  it('renders the four items, one pending action and the summary', async () => {
    const wrapper = mountWith({ status: done, loading: false, error: null })
    expect(wrapper.findAll('[data-test="move-in-item"]')).toHaveLength(4)
    expect(wrapper.text()).toContain('Còn 1 việc cần làm')
    expect(wrapper.get('a[href="/dashboard/settings/tenant-accounts?provision=nva-2026-0001"]').text()).toContain('Cấp tài khoản')
    await wrapper.get('[data-test="move-in-download"]').trigger('click')
    expect(wrapper.emitted('download')?.[0]).toEqual(['d-1'])
  })

  it('shows no item as done while loading', () => {
    const wrapper = mountWith({ status: null, loading: true, error: null })
    expect(wrapper.findAll('[data-test="skeleton"]').length).toBeGreaterThan(0)
    expect(wrapper.find('[data-variant="success"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="move-in-item"]')).toHaveLength(0)
  })

  it('shows an error with retry and no done items when the status cannot load', async () => {
    const wrapper = mountWith({ status: null, loading: false, error: 'Không tải được trạng thái' })
    expect(wrapper.get('[role="alert"]').text()).toContain('Không tải được')
    expect(wrapper.find('[data-variant="success"]').exists()).toBe(false)
    await wrapper.get('[data-test="move-in-retry"]').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('says everything is done only when the server says so', () => {
    const allDone = { ...done, portalAccount: { state: 'done', accountStatus: 'active', hasAccount: true } } as ContractMoveInStatus
    expect(mountWith({ status: allDone, loading: false, error: null }).text()).toContain('Đã hoàn tất các việc sau khi tạo hợp đồng')
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/contract-move-in-items.test.ts tests/components/contracts/ContractMoveInChecklist.spec.ts`. Expected: FAIL.

**Step 3: Implement**

`app/utils/contracts/move-in-items.ts`:

```ts
import type { ContractMoveInStatus, MoveInItemState, MoveInMeter } from '~/types/contract-move-in'
import { formatCurrency } from '~/utils/format/currency'
import { contractPath } from '~/utils/routes/operational'

export interface MoveInItem {
  key: 'deposit' | 'document' | 'portal' | 'handover'
  state: MoveInItemState
  title: string
  detail: string | null
  href: string | null
  actionLabel: string | null
  downloadDocumentId: string | null
}

const METER_LABELS: Record<MoveInMeter, string> = { electricity: 'Điện', water: 'Nước' }
const MAX_LISTED = 3

function item(key: MoveInItem['key'], state: MoveInItemState, title: string, detail: string | null = null, href: string | null = null, actionLabel: string | null = null): MoveInItem {
  return { key, state, title, detail, href: state === 'pending' ? href : null, actionLabel: state === 'pending' ? actionLabel : null, downloadDocumentId: null }
}

function listMissing(labels: string[]): string {
  const shown = labels.slice(0, MAX_LISTED).join(', ')
  return labels.length > MAX_LISTED ? `Còn thiếu: ${shown} và ${labels.length - MAX_LISTED} mục khác` : `Còn thiếu: ${shown}`
}

export function buildMoveInItems(status: ContractMoveInStatus): MoveInItem[] {
  const contract = contractPath({ id: status.contractId, contractCode: status.contractCode })
  const { deposit, document, portalAccount, handover } = status
  const money = (value: number | null) => formatCurrency(value ?? 0)

  const depositItem = deposit.state === 'done'
    ? item('deposit', 'done', 'Đã thu đủ tiền cọc', `Đã thu ${money(deposit.received)} / ${money(deposit.agreed)}`)
    : deposit.state === 'pending'
      ? item('deposit', 'pending', 'Thu tiền cọc', `Đã thu ${money(deposit.received)} / ${money(deposit.agreed)} · còn thiếu ${money(deposit.outstanding)}`, `${contract}#payments`, 'Ghi nhận cọc')
      : item('deposit', deposit.state, deposit.state === 'not_required' ? 'Hợp đồng không có tiền cọc' : 'Chưa kiểm tra được tiền cọc')

  let documentItem: MoveInItem
  if (document.state === 'done') {
    documentItem = { ...item('document', 'done', document.status === 'signed' ? 'Đã xuất hợp đồng DOCX · đã ký' : 'Đã xuất hợp đồng DOCX'), downloadDocumentId: document.documentId }
  }
  else if (document.state === 'pending') {
    documentItem = document.status === 'not_issued'
      ? item('document', 'pending', 'Xuất hợp đồng DOCX', document.missing.length ? listMissing(document.missing.map(m => m.label)) : 'Đủ thông tin để xuất', `${contract}#documents`, 'Mở tài liệu')
      : item('document', 'pending', 'Tạo lại file DOCX', 'Lần xuất trước chưa hoàn tất', `${contract}#documents`, 'Mở tài liệu')
  }
  else documentItem = item('document', 'unavailable', 'Bạn không có quyền xem tài liệu hợp đồng')

  const code = encodeURIComponent(status.tenantCode)
  const portalItem = portalAccount.state === 'done'
    ? item('portal', 'done', 'Khách đã có tài khoản cổng khách thuê')
    : portalAccount.state === 'pending'
      ? portalAccount.hasAccount
        ? item('portal', 'pending', 'Kiểm tra tài khoản cổng khách thuê', portalAccount.accountStatus === 'disabled' ? 'Tài khoản đang bị khóa' : 'Tài khoản chưa liên kết đăng nhập', `/dashboard/settings/tenant-accounts?q=${code}`, 'Quản lý tài khoản')
        : item('portal', 'pending', 'Cấp tài khoản cổng khách thuê', 'Khách xem hóa đơn và hợp đồng trên cổng khách thuê', `/dashboard/settings/tenant-accounts?provision=${code}`, 'Cấp tài khoản')
      : item('portal', 'unavailable', 'Chủ nhà hoặc quản trị viên cấp tài khoản cổng khách thuê')

  const inventory = handover.inventoryCount > 0 ? `${handover.inventoryCount} món nội thất bàn giao` : 'Không có nội thất bàn giao'
  const handoverItem = handover.state === 'done'
    ? item('handover', 'done', 'Đã ghi số bàn giao', inventory)
    : item('handover', 'pending', 'Ghi số bàn giao', `Thiếu: ${handover.missingMeters.map(m => METER_LABELS[m]).join(', ')}`, `${contract}#meter-readings`, 'Ghi số bàn giao')

  return [depositItem, documentItem, portalItem, handoverItem]
}

export function pendingCount(items: MoveInItem[]): number {
  return items.filter(i => i.state === 'pending').length
}
```

`app/composables/contracts/useContractMoveInStatus.ts`:

```ts
import type { ApiSuccess } from '~/types/api'
import type { ContractMoveInStatus } from '~/types/contract-move-in'
import { getApiErrorMessage } from '~/utils/api-error'

export function useContractMoveInStatus(contractId: MaybeRefOrGetter<string | null>) {
  const status = ref<ContractMoveInStatus | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function refresh() {
    const id = toValue(contractId)
    status.value = null
    error.value = null
    if (!id) return
    loading.value = true
    try {
      const res = await apiFetch<ApiSuccess<ContractMoveInStatus>>(`/api/contracts/${encodeURIComponent(id)}/move-in-status`)
      if (toValue(contractId) === id) status.value = res.data
    }
    catch (cause) {
      if (toValue(contractId) === id) error.value = getApiErrorMessage(cause, 'Không tải được trạng thái việc cần làm. Hãy thử lại.')
    }
    finally {
      if (toValue(contractId) === id) loading.value = false
    }
  }

  return { status, loading, error, refresh }
}
```

`app/components/contracts/ContractMoveInChecklist.vue` — props `status: ContractMoveInStatus | null`, `loading: boolean`, `error: string | null`; emits `retry`, `download(documentId: string)`.
- Header line: `Còn {n} việc cần làm` when `pendingCount > 0`, else `Đã hoàn tất các việc sau khi tạo hợp đồng` (only rendered when `status` exists and every item is `done` or `not_required`; with an `unavailable` item it reads `Không còn việc nào bạn có thể làm ở đây`).
- List (`<ul role="list">`, one `<li data-test="move-in-item">` per item, divided rows inside a `UiSurfacePanel density="compact"`): leading icon by state (`IconCheckCircle` text-status-success for done, `IconAlertCircle` text-status-warning for pending, `IconInfoCircle` text-ui-muted otherwise, all `aria-hidden`), title (`text-sm font-medium`), detail (`text-xs text-ui-muted`, wraps), a `UiBadge size="sm"` (`success` "Đã xong", `warning` "Cần làm", `neutral` "Không cần" / "Không khả dụng"), and on the right either `<NuxtLink :to="href">` styled like the existing text links (`text-sm font-medium text-ui-accent hover:underline focus-visible:ring-2 focus-visible:ring-ui-accent/40`, with `IconArrowRight`) or a `UiButton variant="secondary" size="sm" data-test="move-in-download"` "Tải DOCX".
- Loading: four `UiSkeleton class="h-12 w-full"` rows; error: `UiAlert severity="warning"` with the message and a `UiButton size="sm" variant="secondary" data-test="move-in-retry"` "Thử lại".
- Mobile (≤ 375 px): the action moves under the text (`flex-col sm:flex-row`), touch targets ≥ 44 px (`min-h-11` on the link/button), no truncation of titles.
- Apply the UI polish workflow (focused depth, new component in an existing surface): light/dark, focus-visible on every link/button, reduced motion (no animation added), long Vietnamese labels wrap.

**Step 4:** Run the two tests. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(contracts): move-in checklist built from server status (P03-3)`.

---

### Task 6: Wire the Done screen and its destinations (P03-3)

**Files:**
- Modify: `app/pages/dashboard/contracts/create.vue` (Done screen and post-create sequence), `app/pages/dashboard/settings/tenant-accounts.vue` (`?provision=` and `?q=`), `app/pages/dashboard/contracts/[code]/index.vue` (scroll to the initial `#hash` once loaded)
- Create: `app/utils/contracts/section-hash.ts`
- Test: create `tests/pages/contract-create-done-screen.spec.ts`, `tests/utils/contract-section-hash.test.ts`

**Interfaces:**
- Consumes: `useContractMoveInStatus`, `ContractMoveInChecklist` (Task 5), `documentsApi.download` (existing).
- Produces:
  - `sectionFromHash(hash: string, known: readonly string[]): string | null` — returns the id without `#` when it is a known section.
  - Create page: after a successful create (and after the optional DOCX issue settles, success or failure), `moveIn.refresh()` runs once; the Done screen renders `ContractMoveInChecklist` instead of the old "Tải hợp đồng DOCX" button. The replay alert and `issueError` alert stay. Primary action "Xem hợp đồng" is unchanged; there is no new mandatory step.
  - Tenant accounts page: `?q=<text>` prefills the list search; `?provision=<tenantCode>` opens the provision modal, searches that code and preselects the exact match only when it is selectable (`accessLevel !== 'basic'` and not already linked). Both parameters are removed from the URL after use (`router.replace`).
  - Contract detail: when the route has a known section hash, scroll it into view once after `contract` first loads.

**Step 1: Write the failing tests**

`tests/utils/contract-section-hash.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { sectionFromHash } from '~/utils/contracts/section-hash'

const known = ['overview', 'documents', 'payments', 'meter-readings'] as const

describe('sectionFromHash', () => {
  it('accepts a known section with or without #', () => {
    expect(sectionFromHash('#payments', known)).toBe('payments')
    expect(sectionFromHash('meter-readings', known)).toBe('meter-readings')
  })
  it('rejects unknown, empty and selector-like hashes', () => {
    expect(sectionFromHash('', known)).toBeNull()
    expect(sectionFromHash('#checkout', known)).toBeNull()
    expect(sectionFromHash('#payments"],img', known)).toBeNull()
  })
})
```

`tests/pages/contract-create-done-screen.spec.ts` (source assertions, following `tests/pages/contract-create-docx.spec.ts`):

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')
const createPage = read('app/pages/dashboard/contracts/create.vue')
const accountsPage = read('app/pages/dashboard/settings/tenant-accounts.vue')
const detailPage = read('app/pages/dashboard/contracts/[code]/index.vue')

describe('contract create Done screen (D-05)', () => {
  it('renders the checklist from the server move-in status, keyed by the created contract', () => {
    expect(createPage).toContain('useContractMoveInStatus(() => createdContract.value?.id ?? null)')
    expect(createPage).toContain('<ContractMoveInChecklist')
    expect(createPage).toContain('@retry="moveIn.refresh()"')
  })

  it('refreshes the status only after the optional DOCX issue has settled', () => {
    const create = createPage.slice(createPage.indexOf('async function create('), createPage.indexOf('onMounted(() => { void restoreForAccount() })'))
    expect(create.lastIndexOf('documentsApi.issue')).toBeGreaterThan(-1)
    expect(create.lastIndexOf('moveIn.refresh()')).toBeGreaterThan(create.lastIndexOf('documentsApi.issue'))
  })

  it('no longer decides DOCX state from client memory', () => {
    expect(createPage).not.toContain('data-test="done-download"')
    expect(createPage).not.toMatch(/v-if="issuedDoc"/)
  })

  it('keeps the contract page as the single primary next step', () => {
    expect(createPage).toContain('Xem hợp đồng')
  })
})

describe('Done screen destinations', () => {
  it('tenant accounts honour ?provision= and ?q=', () => {
    expect(accountsPage).toContain('route.query.provision')
    expect(accountsPage).toContain('route.query.q')
  })
  it('contract detail scrolls to a known section hash after load', () => {
    expect(detailPage).toContain('sectionFromHash(route.hash, sectionIds)')
  })
})
```

**Step 2:** Run `npx vitest run tests/utils/contract-section-hash.test.ts tests/pages/contract-create-done-screen.spec.ts`. Expected: FAIL.

**Step 3: Implement**

`app/utils/contracts/section-hash.ts`:

```ts
export function sectionFromHash(hash: string, known: readonly string[]): string | null {
  const id = hash.startsWith('#') ? hash.slice(1) : hash
  return known.includes(id) ? id : null
}
```

`create.vue`:
- Add `const moveIn = useContractMoveInStatus(() => createdContract.value?.id ?? null)`.
- In `create()`, after the `if (canExport) { … }` block, add `if (accountId.value === author) await moveIn.refresh()`. When `canExport` is false the refresh runs right after the draft clear and prefs save.
- On account switch (the existing `watch(accountId, …)` reset block), `createdContract.value = null` already clears the id; also set `moveIn.status.value = null` there.
- Replace the Done screen body (lines 605-628):

```vue
<section v-if="createdContract" class="space-y-4">
  <div class="rounded-xl border border-ui-border bg-ui-surface p-5">
    <template v-if="createdEarlier">
      <p class="text-base font-semibold text-ui-primary">Hợp đồng {{ createdContract.contractCode }}</p>
      <UiAlert severity="info" class="mt-3">Hợp đồng này đã được tạo trước đó nên không có hợp đồng mới nào được tạo thêm.</UiAlert>
    </template>
    <template v-else>
      <p class="text-base font-semibold text-ui-primary">Đã tạo hợp đồng {{ createdContract.contractCode }}</p>
      <p class="mt-1 text-sm text-ui-muted">Các việc dưới đây có thể làm ngay hoặc sau, không bắt buộc để hợp đồng có hiệu lực.</p>
    </template>
    <UiAlert v-if="issueError" severity="warning" class="mt-3">{{ issueError }}</UiAlert>
  </div>
  <ContractMoveInChecklist
    :status="moveIn.status.value"
    :loading="moveIn.loading.value"
    :error="moveIn.error.value"
    @retry="moveIn.refresh()"
    @download="documentsApi.download($event)"
  />
  <div class="flex justify-end">
    <NuxtLink :to="`/dashboard/contracts/${createdContract.contractCode}`">
      <UiButton variant="primary">Xem hợp đồng</UiButton>
    </NuxtLink>
  </div>
</section>
```

  Keep `issuedDoc` only if another code path still reads it; otherwise remove the ref and its reset.
- `tenant-accounts.vue`:
  - `const route = useRoute(); const router = useRouter()`.
  - On mount, `if (typeof route.query.q === 'string') query.value = route.query.q`.
  - `const provisionCode = typeof route.query.provision === 'string' ? route.query.provision.trim() : ''`; when present and the user can provision, call `openProvision()` and then `await runSearch(provisionCode)`; after it resolves, `selectedTenant.value = availableTenants.value.find(t => t.code === provisionCode) ?? null`.
  - Then `router.replace({ query: { ...route.query, provision: undefined, q: undefined } })` so a reload does not reopen the modal.
  - Change `openProvision(initialQuery = '')` to pass `initialQuery` to `runSearch` instead of `''`.
- `[code]/index.vue`: `const route = useRoute()` (if not present); add

```ts
const stopInitialScroll = watch(contract, async (value) => {
  if (!value) return
  stopInitialScroll()
  const section = sectionFromHash(route.hash, sectionIds)
  if (!section) return
  await nextTick()
  document.getElementById(section)?.scrollIntoView({ block: 'start' })
}, { immediate: true })
```

  Place it after `sectionIds` is declared (line 206). It runs once, so later hash links from `beginCheckout` keep their current behavior.
- **Polish** (focused depth, existing page with a new state): verify on `https://localhost:3000` (or the dev server the controller uses) a fresh create with deposit `Một phần`, with `Tạo & xuất DOCX` on a building whose DOCX data is incomplete, and as a manager (portal row `unavailable`). Check 375 px and 1280 px, light and dark, keyboard order (summary → items → "Xem hợp đồng").

**Step 4:** Run `npx vitest run tests/utils/contract-section-hash.test.ts tests/pages/contract-create-done-screen.spec.ts tests/pages/contract-create-docx.spec.ts tests/pages/contract-create-page.spec.ts tests/pages/contract-create-handoff.spec.ts`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(contracts): action-oriented create Done screen from server state (P03-3, D-05)`.

---

### Task 7: Meter type on every meter-scoped draft code (P04-3, server)

**Files:**
- Modify: `server/services/billing/drafts.ts` (electricity block ~350-490, water block ~515-650), `server/services/billing/grid.ts` (`findUtilityBlocker`, exported)
- Test: `tests/server/billing/draft-service.test.ts` (append one case), create `tests/server/billing/draft-meter-meta.test.ts`

**Interfaces:**
- Produces: `meta.meter_type: 'electricity' | 'water'` on `missing_current_reading`, `missing_previous_reading`, `negative_consumption`, `missing_electricity_rate`, `tiered_electricity_unsupported`, `missing_water_rate`, `usage_override_applied`, `handover_fallback_previous` and `occupant_fallback_to_contract`. Codes and messages are unchanged; existing meta keys stay (`rules.ts` already uses the same key for `missing_billing_reference`).
- `export function findUtilityBlocker(blockers, type)` prefers `meta.meter_type` and falls back to the old message keyword only when the meta is absent (drafts computed before this change, e.g. stored issue snapshots).

**Step 1: Write the failing tests**

Append inside `describe('BillingDraftService.calculateDraft', …)` in `tests/server/billing/draft-service.test.ts`:

```ts
it('tags meter-scoped blockers with meta.meter_type (P04-3)', async () => {
  const { BillingDraftService } = await import('../../../server/services/billing/drafts')
  const base = await loadSnapshot()
  loadSnapshot.mockResolvedValueOnce({
    ...base,
    readings: [
      { id: 'current-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 90 },
      { id: 'previous-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 100 },
      { id: 'previous-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 10 },
    ],
  })
  const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')
  expect(result.drafts[0]!.blockers).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'negative_consumption', meta: expect.objectContaining({ meter_type: 'electricity', room_id: 'room-1' }) }),
    expect.objectContaining({ code: 'missing_current_reading', meta: expect.objectContaining({ meter_type: 'water', room_id: 'room-1' }) }),
  ]))
})
```

`tests/server/billing/draft-meter-meta.test.ts`:

```ts
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findUtilityBlocker } from '../../../server/services/billing/grid'

const METER_CODES = [
  'MISSING_CURRENT_READING', 'MISSING_PREVIOUS_READING', 'NEGATIVE_CONSUMPTION', 'MISSING_ELECTRICITY_RATE',
  'TIERED_ELECTRICITY_UNSUPPORTED', 'MISSING_WATER_RATE', 'USAGE_OVERRIDE_APPLIED', 'HANDOVER_FALLBACK_PREVIOUS',
  'OCCUPANT_FALLBACK_TO_CONTRACT',
]

describe('draft meter meta', () => {
  it('every meter-scoped push in drafts.ts sets meta.meter_type', () => {
    const source = readFileSync(resolve(process.cwd(), 'server/services/billing/drafts.ts'), 'utf8')
    const pushes = source.split(/code: BILLING_(?:BLOCKER|WARNING)_CODES\./).slice(1)
    const meterPushes = pushes.filter(chunk => METER_CODES.some(code => chunk.startsWith(`${code},`)))
    expect(meterPushes.length).toBeGreaterThanOrEqual(15)
    for (const chunk of meterPushes) expect(chunk.slice(0, chunk.indexOf('})')), chunk.slice(0, 40)).toContain('meter_type')
  })

  it('findUtilityBlocker trusts meta before message text', () => {
    const blockers = [{ code: 'missing_current_reading', message: 'Thiếu chỉ số điện kỳ này', meta: { meter_type: 'water' } }] as never
    expect(findUtilityBlocker(blockers, 'water')).toBe('missing_current_reading')
    expect(findUtilityBlocker(blockers, 'electricity')).toBeNull()
  })

  it('falls back to the message for drafts without meta', () => {
    const blockers = [{ code: 'missing_previous_reading', message: 'Thiếu chỉ số nước kỳ trước' }] as never
    expect(findUtilityBlocker(blockers, 'water')).toBe('missing_previous_reading')
  })
})
```

Adjust the `toBeGreaterThanOrEqual(15)` floor to the actual number of meter-scoped pushes once counted (two meters × the shared codes plus the per-meter rate codes); the assertion's purpose is "no meter push is missed", so never lower it below the real count.

**Step 2:** Run `npx vitest run tests/server/billing/draft-service.test.ts tests/server/billing/draft-meter-meta.test.ts`. Expected: FAIL.

**Step 3: Implement**
- In `drafts.ts` add `meter_type: 'electricity'` to the meta of every push in the electricity block and `meter_type: 'water'` in the water block (create `meta` where a push had none). Example:

```ts
blockers.push({
  code: BILLING_BLOCKER_CODES.MISSING_CURRENT_READING,
  message: 'Thiếu chỉ số nước kỳ này',
  meta: { room_id: contract.room_id, meter_type: 'water' },
})
```

- In `grid.ts`:

```ts
function blockerMeter(blocker: BillingDraftBlocker): 'electricity' | 'water' | null {
  const meter = blocker.meta?.meter_type
  return meter === 'electricity' || meter === 'water' ? meter : null
}

export function findUtilityBlocker(blockers: BillingDraftBlocker[], type: 'electricity' | 'water'): BillingBlockerCode | null {
  const tagged = blockers.find(blocker => blockerMeter(blocker) === type)
  if (tagged) return tagged.code
  // Drafts computed before meter_type existed: keep the old code- and message-based matching.
  …existing body, but skip blockers whose blockerMeter() is non-null…
}
```

**Step 4:** Run `npx vitest run tests/server/billing`. Expected: PASS (update any `toEqual` on a full blocker object by adding `meter_type`; never relax assertions). Run the typecheck.

**Step 5:** Commit `feat(billing): tag meter-scoped draft codes with meta.meter_type (P04-3)`.

---

### Task 8: Exception review model (P04-3, client)

**Files:**
- Create: `app/utils/billing/draft-exceptions.ts`
- Test: create `tests/utils/billing-draft-exceptions.test.ts`

**Interfaces:**
- Consumes: `BillingDraftGridRow`, `BILLING_BLOCKER_CODES`, `BILLING_WARNING_CODES`, `contractPath`, `invoicePath`, `buildingSettingsPath`.
- Produces:
  - `BILLING_EXCEPTION_LABELS: Record<BillingBlockerCode | BillingWarningCode, string>`.
  - `type DraftExceptionTarget = { kind: 'reading'; meterType: MeterType } | { kind: 'override'; meterType: MeterType | null } | { kind: 'detail' } | { kind: 'link'; href: string }`.
  - `interface DraftExceptionItem { id: string; severity: 'blocker' | 'warning'; code: string; label: string; message: string; rowKey: string; roomNumber: string | null; tenantName: string | null; meterType: MeterType | null; target: DraftExceptionTarget; actionLabel: string }`.
  - `buildDraftExceptions(rows: BillingDraftGridRow[], ctx: { buildingId: string }): DraftExceptionItem[]`.
  - `exceptionMeter(entry): MeterType | null` (meta first, message keyword fallback).

**Rules** (ruling R10/R11):

| Code | Target | Action label |
|---|---|---|
| `missing_current_reading` | `reading` when the row and that meter cell are editable, else `detail` | "Nhập chỉ số" |
| `missing_previous_reading`, `negative_consumption`, `missing_billing_reference`, `usage_override_applied` | `override` (with meter) when `row.editable`, else `detail` | "Điều chỉnh chỉ số" |
| `missing_electricity_rate`, `missing_water_rate`, `tiered_electricity_unsupported` | `link` → `buildingSettingsPath({ id: buildingId })#basics` | "Mở cài đặt giá" |
| `checkout_required` | `link` → `row.checkoutHref` (fallback `contractPath#checkout`) | "Quyết toán" |
| `duplicate_invoice` | `link` → `invoicePath({ id: meta.invoice_id })`, else `detail` | "Xem hóa đơn" |
| `occupant_fallback_to_contract` | `link` → `contractPath#occupants` | "Xem người ở" |
| `handover_fallback_previous` | `detail` | "Xem chi tiết" |

Rows considered: not `vacant_baseline` and status not `issued` / `paid` / `partial`. Order: blockers before warnings, then room number (`localeCompare(…, 'vi', { numeric: true })`), then code. `id = ${rowKey}:${severity}:${code}:${meterType ?? '-'}`; a row repeating the same code for the same meter appears once.

Labels: `checkout_required` "Cần quyết toán trả phòng"; `missing_current_reading` "Thiếu chỉ số kỳ này"; `missing_previous_reading` "Thiếu chỉ số kỳ trước"; `missing_electricity_rate` "Chưa cấu hình giá điện"; `missing_water_rate` "Chưa cấu hình giá nước"; `negative_consumption` "Chỉ số mới nhỏ hơn kỳ trước"; `tiered_electricity_unsupported` "Chưa hỗ trợ điện bậc thang"; `duplicate_invoice` "Đã có hóa đơn trong kỳ"; `missing_billing_reference` "Thiếu lý do điều chỉnh"; `usage_override_applied` "Đang áp dụng điều chỉnh tiêu thụ"; `handover_fallback_previous` "Dùng số bàn giao làm chỉ số kỳ trước"; `occupant_fallback_to_contract` "Dùng số người trên hợp đồng". When a meter is known the item label is suffixed ` · Điện` / ` · Nước`.

**Step 1: Write the failing test** — `tests/utils/billing-draft-exceptions.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { BillingDraftGridRow } from '~/types/billing'
import { buildDraftExceptions } from '~/utils/billing/draft-exceptions'

const cell = (meterType: 'electricity' | 'water', editable = true) => ({
  meterType, required: true, editable, previousReadingId: 'p', previousValue: 10, currentReadingId: null, currentValue: null,
  readingDate: null, usage: null, previousUsage: null, rate: 1, amount: null, pricingType: 'per_kwh', overrideId: null,
  source: 'monthly', blockerCode: null,
}) as BillingDraftGridRow['electricity']

function row(over: Partial<BillingDraftGridRow>): BillingDraftGridRow {
  return {
    key: over.roomId ?? 'room-1', rowType: 'billable_contract', roomId: 'room-1', roomNumber: '101', floor: 1,
    contractId: 'c-1', tenantId: 't-1', tenantName: 'Khách Giả Lập', contractCode: 'hd-zh-2026-0001',
    invoiceId: null, invoiceStatus: null, editable: true, status: 'blocked',
    electricity: cell('electricity'), water: cell('water'), rentAndServiceTotal: 0, draftTotal: null,
    blockers: [], warnings: [], lines: [], ...over,
  }
}

const ctx = { buildingId: 'b-1' }

describe('buildDraftExceptions', () => {
  it('targets the exact cell, modal or page for each code', () => {
    const items = buildDraftExceptions([
      row({ blockers: [
        { code: 'missing_current_reading', message: 'Thiếu chỉ số nước kỳ này', meta: { room_id: 'room-1', meter_type: 'water' } },
        { code: 'negative_consumption', message: 'Chỉ số điện…', meta: { room_id: 'room-1', meter_type: 'electricity' } },
        { code: 'missing_electricity_rate', message: 'Chưa cấu hình giá điện mặc định', meta: { meter_type: 'electricity' } },
      ] }),
      row({ key: 'room-2', roomId: 'room-2', roomNumber: '102', checkoutHref: '/dashboard/contracts/hd-old#checkout', blockers: [
        { code: 'checkout_required', message: 'Mở bảng tính cuối', meta: { checkout_id: 'co-1' } },
      ], warnings: [
        { code: 'occupant_fallback_to_contract', message: 'Dùng số người trên hợp đồng', meta: { meter_type: 'water' } },
      ] }),
    ], ctx)

    expect(items.map(i => [i.roomNumber, i.code, i.target])).toEqual([
      ['101', 'missing_current_reading', { kind: 'reading', meterType: 'water' }],
      ['101', 'missing_electricity_rate', { kind: 'link', href: '/dashboard/buildings/b-1/settings#basics' }],
      ['101', 'negative_consumption', { kind: 'override', meterType: 'electricity' }],
      ['102', 'checkout_required', { kind: 'link', href: '/dashboard/contracts/hd-old#checkout' }],
      ['102', 'occupant_fallback_to_contract', { kind: 'link', href: '/dashboard/contracts/hd-zh-2026-0001#occupants' }],
    ])
    expect(items[0]).toMatchObject({ severity: 'blocker', label: 'Thiếu chỉ số kỳ này · Nước', actionLabel: 'Nhập chỉ số' })
    expect(items[4]!.severity).toBe('warning')
  })

  it('falls back to the drawer when the row or cell cannot be edited', () => {
    const [item] = buildDraftExceptions([row({
      editable: false,
      water: cell('water', false),
      blockers: [{ code: 'missing_current_reading', message: 'Thiếu chỉ số nước kỳ này', meta: { meter_type: 'water' } }],
    })], ctx)
    expect(item!.target).toEqual({ kind: 'detail' })
  })

  it('reads the meter from the message for drafts without meta', () => {
    const [item] = buildDraftExceptions([row({ blockers: [{ code: 'missing_previous_reading', message: 'Thiếu chỉ số điện kỳ trước (và không có handover_in)' }] })], ctx)
    expect(item!.target).toEqual({ kind: 'override', meterType: 'electricity' })
  })

  it('skips vacant baselines and already invoiced rows', () => {
    expect(buildDraftExceptions([
      row({ rowType: 'vacant_baseline', blockers: [{ code: 'missing_current_reading', message: 'x', meta: { meter_type: 'water' } }] }),
      row({ status: 'issued', invoiceId: 'inv-1', blockers: [{ code: 'duplicate_invoice', message: 'x', meta: { invoice_id: 'inv-1' } }] }),
    ], ctx)).toEqual([])
  })
})
```

**Step 2:** Run it. Expected: FAIL.

**Step 3: Implement** `app/utils/billing/draft-exceptions.ts` following the table: one `targetFor(entry, row, meter, ctx)` switch over the code, `exceptionMeter(entry)` (`meta.meter_type` → `'điện'` / `'nước'` in the lowercased message → `null`), `labelFor(code, meter)`, the row filter, the dedupe `Map` keyed by `id`, and the sort. Use `contractPath({ id: row.contractId ?? row.key, contractCode: row.contractCode })`, `invoicePath({ id })` and `` `${buildingSettingsPath({ id: ctx.buildingId })}#basics` ``. Keep the module free of Vue imports so it stays a pure unit.

**Step 4:** Run the test. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(billing): exception review model mapping draft codes to fix targets (P04-3)`.

---

### Task 9: Exception review UI wired to the exact row (P04-3)

**Files:**
- Create: `app/components/billing/BillingDraftExceptionReview.vue`
- Modify: `app/components/billing/BillingDraftGridStep.vue`, `app/components/billing/BillingMobileDraftRow.vue`, `app/components/billing/BillingDraftGridExpandedRow.vue`, `app/composables/billing/useBillingDraftGridNavigation.ts`
- Test: create `tests/components/billing/BillingDraftExceptionReview.spec.ts`; append to `tests/components/billing/BillingDraftGridStep.spec.ts`

**Interfaces:**
- Consumes: `buildDraftExceptions`, `BILLING_EXCEPTION_LABELS` (Task 8); `openDetail` from `useBillingDraftGridFilters`; `openOverrideModal(row, type)` (existing, line 613).
- Produces:
  - `<BillingDraftExceptionReview :items @focus>` — renders nothing when `items` is empty; emits `focus(item)` for `reading` / `override` / `detail` targets; renders a `NuxtLink` for `link` targets.
  - `useBillingDraftGridNavigation` returns `focusReadingCell(row, type)`; it scrolls the cell into view and targets `[data-mobile-reading-cell="…"] input` when `window.matchMedia('(max-width: 767px)').matches`, otherwise `[data-reading-cell="…"] input` (desktop selector unchanged).
  - `BillingMobileDraftRow` meter inputs get `:data-mobile-reading-cell="`${row.roomId}::${type}`"`.
  - The drawer's blocker/warning alerts use `BILLING_EXCEPTION_LABELS[code]` as the title instead of the raw code.

**Behavior:**
- Placement: inside the "Soạn kỳ" section, between the save bar and the grid, only when `!loading && exceptions.length > 0`.
- Header row: `Cần xử lý trước khi phát hành` + `UiBadge variant="danger" size="sm"` `{n} lỗi chặn` (when > 0) + `UiBadge variant="warning" size="sm"` `{m} cảnh báo` (when > 0) + a text toggle `Thu gọn` / `Xem {total} mục`. Default: expanded when there is at least one blocker, collapsed when only warnings. The toggle has `aria-expanded` and `aria-controls`.
- Items (max-height with internal scroll after 8 items; `<ul role="list">`): room number (`font-semibold tabular-nums`) and tenant name (muted, truncated), label, server message (muted, wraps), and one action on the right: `UiButton variant="ghost" size="sm" data-test="exception-action"` for focus targets, or a `NuxtLink data-test="exception-link"` styled as the existing checkout link. A leading `IconAlertCircle` (danger for blockers, warning for warnings, `aria-hidden`).
- `focusException(item)` in the grid step:

```ts
function focusException(item: DraftExceptionItem) {
  const row = displayedRows.value.find(candidate => candidate.key === item.rowKey)
  if (!row) return
  if (!filteredRows.value.some(candidate => candidate.key === row.key)) filter.value = 'all'
  if (item.target.kind === 'reading') focusReadingCell(row, item.target.meterType)
  else if (item.target.kind === 'override') openOverrideModal(row, item.target.meterType ?? undefined)
  else openDetail(row)
}
```

- `exceptions` is `computed(() => buildDraftExceptions(displayedRows.value, { buildingId: props.period?.buildingId ?? '' }))`, so optimistic edits remove an item as soon as the row stops reporting it after save/refresh; items never come from a stale response of another period (the grid already rebinds `response`).
- Keep the inline summary at the bottom ("Sẵn sàng · Có lỗi") unchanged.
- **Polish** (focused depth, existing workspace with a new panel): light/dark, 375 px (items stack: label and action wrap below, action ≥ 44 px tall), keyboard (Tab reaches every action, focus lands in the target input), reduced motion (`scrollIntoView({ block: 'center', behavior: 'smooth' })` only when `prefers-reduced-motion` is not `reduce`), long tenant names truncate, long messages wrap.

**Step 1: Write the failing tests**

`tests/components/billing/BillingDraftExceptionReview.spec.ts`:

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BillingDraftExceptionReview from '~/components/billing/BillingDraftExceptionReview.vue'
import type { DraftExceptionItem } from '~/utils/billing/draft-exceptions'

const stubs = {
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiButton: { template: '<button type="button"><slot /></button>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconAlertCircle: true,
}

const base = { message: 'Thiếu chỉ số nước kỳ này', roomNumber: '101', tenantName: 'Khách Giả Lập', meterType: 'water' as const }
const items: DraftExceptionItem[] = [
  { ...base, id: 'a', severity: 'blocker', code: 'missing_current_reading', label: 'Thiếu chỉ số kỳ này · Nước', rowKey: 'room-1', target: { kind: 'reading', meterType: 'water' }, actionLabel: 'Nhập chỉ số' },
  { ...base, id: 'b', severity: 'blocker', code: 'checkout_required', label: 'Cần quyết toán trả phòng', rowKey: 'room-2', roomNumber: '102', meterType: null, target: { kind: 'link', href: '/dashboard/contracts/hd-old#checkout' }, actionLabel: 'Quyết toán' },
  { ...base, id: 'c', severity: 'warning', code: 'handover_fallback_previous', label: 'Dùng số bàn giao làm chỉ số kỳ trước', rowKey: 'room-3', roomNumber: '103', target: { kind: 'detail' }, actionLabel: 'Xem chi tiết' },
]

describe('BillingDraftExceptionReview', () => {
  it('summarizes counts and lists every item with one action', () => {
    const wrapper = mount(BillingDraftExceptionReview, { props: { items }, global: { stubs } })
    expect(wrapper.text()).toContain('2 lỗi chặn')
    expect(wrapper.text()).toContain('1 cảnh báo')
    expect(wrapper.findAll('[data-test="exception-action"]')).toHaveLength(2)
    expect(wrapper.get('[data-test="exception-link"]').attributes('href')).toBe('/dashboard/contracts/hd-old#checkout')
  })

  it('emits focus with the item', async () => {
    const wrapper = mount(BillingDraftExceptionReview, { props: { items }, global: { stubs } })
    await wrapper.findAll('[data-test="exception-action"]')[0]!.trigger('click')
    expect(wrapper.emitted('focus')?.[0]?.[0]).toMatchObject({ id: 'a' })
  })

  it('starts collapsed when there are only warnings and renders nothing when empty', async () => {
    const warningsOnly = mount(BillingDraftExceptionReview, { props: { items: [items[2]!] }, global: { stubs } })
    expect(warningsOnly.findAll('[data-test="exception-action"]')).toHaveLength(0)
    await warningsOnly.get('[aria-expanded]').trigger('click')
    expect(warningsOnly.findAll('[data-test="exception-action"]')).toHaveLength(1)
    expect(mount(BillingDraftExceptionReview, { props: { items: [] }, global: { stubs } }).html()).toBe('<!--v-if-->')
  })
})
```

Append to `tests/components/billing/BillingDraftGridStep.spec.ts`:

```ts
describe('BillingDraftGridStep exception review (P04-3)', () => {
  const waterMissing = () => buildRow({
    roomId: 'room-1',
    status: 'missing_reading',
    blockers: [{ code: 'missing_current_reading', message: 'Thiếu chỉ số nước kỳ này', meta: { room_id: 'room-1', meter_type: 'water' } }],
  })

  it('focuses the exact water cell of the right row', async () => {
    const wrapper = mountGrid({ response: response([buildRow({ roomId: 'room-2' }), waterMissing()]) })
    await wrapper.get('[data-test="exception-action"]').trigger('click')
    await new Promise(resolve => setTimeout(resolve))
    expect(document.activeElement).toBe(wrapper.get('[data-reading-cell="room-1::water"] input').element)
    wrapper.unmount()
  })

  it('widens the filter when the target row is hidden', async () => {
    const wrapper = mountGrid({ response: response([waterMissing()]) })
    const readyTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Đã sẵn sàng')!
    await readyTab.trigger('click')
    expect(wrapper.find('[data-reading-cell="room-1::water"]').exists()).toBe(false)
    await wrapper.get('[data-test="exception-action"]').trigger('click')
    await new Promise(resolve => setTimeout(resolve))
    expect(wrapper.find('[data-reading-cell="room-1::water"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('[data-reading-cell="room-1::water"] input').element)
    wrapper.unmount()
  })

  it('targets the mobile input on narrow screens', async () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {} })) as never
    const wrapper = mountGrid({ response: response([waterMissing()]) })
    await wrapper.get('[data-test="exception-action"]').trigger('click')
    await new Promise(resolve => setTimeout(resolve))
    expect(document.activeElement).toBe(wrapper.get('[data-mobile-reading-cell="room-1::water"] input').element)
    wrapper.unmount()
    window.matchMedia = original
  })

  it('opens the override modal on the right meter for a negative reading', async () => {
    const wrapper = mountGrid({ response: response([buildRow({
      roomId: 'room-1',
      status: 'warning',
      blockers: [{ code: 'negative_consumption', message: 'Chỉ số điện…', meta: { room_id: 'room-1', meter_type: 'electricity' } }],
    })]) })
    await wrapper.get('[data-test="exception-action"]').trigger('click')
    const modal = wrapper.findComponent({ name: 'BillingDraftGridOverrideModal' })
    expect(modal.props('open')).toBe(true)
    expect(modal.props('initialType')).toBe('electricity')
    wrapper.unmount()
  })
})
```

If `BillingDraftGridOverrideModal` is not resolvable by name in this harness, stub it in `mountGrid` with `defineComponent({ name: 'BillingDraftGridOverrideModal', props: ['open', 'row', 'initialType', 'onSaveOverride', 'onDeleteOverride'], template: '<div />' })`. If `UiDrawer` is not stubbed, add `UiDrawer: passthrough` for the drawer test path.

**Step 2:** Run `npx vitest run tests/components/billing/BillingDraftExceptionReview.spec.ts tests/components/billing/BillingDraftGridStep.spec.ts`. Expected: FAIL.

**Step 3: Implement** as described in **Interfaces** and **Behavior**. Import `BillingDraftExceptionReview` explicitly at the top of `BillingDraftGridStep.vue` (as with `BillingDraftGridExpandedRow`). Add `openDetail` to the destructured filters and `focusReadingCell` to the destructured navigation. In `focusReadingCell`:

```ts
function focusReadingCell(row: BillingDraftGridRow, type: MeterType) {
  nextTick(() => {
    const mobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches === true
    const attribute = mobile ? 'data-mobile-reading-cell' : 'data-reading-cell'
    const input = document.querySelector<HTMLInputElement>(`[${attribute}="${row.roomId}::${type}"] input`)
    const smooth = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true
    input?.scrollIntoView?.({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    input?.focus()
    input?.select()
  })
}
```

Keyboard Tab/Enter navigation keeps working on both layouts because it calls the same function.

**Step 4:** Run `npx vitest run tests/components/billing tests/composables/billing-workspace-performance.test.ts`. Expected: PASS. Run the typecheck.

**Step 5:** Commit `feat(billing): exception review links each blocker and warning to its row (P04-3)`.

---

### Task 10: Docs, verification and checklist

**Files:**
- Modify: `docs/capabilities/contracts-ui.md` (requirement "Contract create Done screen shows remaining move-in work from server state"), `docs/capabilities/contracts-api.md` (requirements "Move-in status endpoint" and "Contract documents check required fields per template at issue time"), `docs/capabilities/tenants-api.md` (scenario "Same-name concurrent creation" under "Normalized, scoped identity conflicts"), `docs/capabilities/billing-client.md` (requirement "Exception review links to the row to fix"), `docs/capabilities/billing-api.md` (one sentence: meter-scoped draft codes carry `meta.meter_type`)
- Modify: `docs/changes/contract-documents/verification.md` (pointer: required fields are per template since Wave 4), `docs/changes/zeno-house-v2-optimization/verification.md` (new section "Wave 4 — move-in and contract"), `docs/changes/zeno-house-v2-optimization/implementation-plan.md`

**Steps:**
1. **Capabilities.** Write requirements and scenarios only for behavior that is implemented and verified:
   - **Done screen:** the four items and the "done" table from this plan (with ruling R3 as confirmed by the owner), `unavailable` semantics, no mandatory step, retry on error.
   - **Move-in status API:** `GET /api/contracts/:id/move-in-status`, `contracts.read` + building read scope, portal state only with `tenant.account.provision` + full access, deposit from `contract_deposit_received`.
   - **DOCX:** each template declares `requiredFields`; check / preview / issue / readiness evaluate the same declaration; 422 `CONTRACT_DOCUMENT_INCOMPLETE` lists `missing` and `template`; contract creation never depends on it. List the new codes.
   - **Tenants:** a same-name, same-identity race returns the scoped 409 (code retries are bounded; exhaustion returns retryable 409 `TENANT_CODE_CONFLICT`).
   - **Billing client:** exception review, targets per code, filter widening, mobile focus, human labels in the drawer.
2. **Verification.** Record:
   - the exact vitest commands and pass counts per task, the full `npx vitest run` count, the typecheck and `npm run knowledge:check`;
   - the controller SQL evidence (below) and the browser check;
   - rulings R1–R12 and the owner's answer on R3;
   - "CI pending" until remote CI runs.
3. **Checklist.** In `implementation-plan.md`, tick P02-2, P02-3, P03-3 and P04-3 only after the controller steps pass, each annotated "(source; no migration; browser check <done/pending>; CI pending)". Keep P03-4 as already ticked. If R3 changes the handover definition, record the decision in the Decision Register as **D-13** with its acceptance criteria. Annotate R-008 in `risk-register.md` only if the controller completes the two-tab quick-create check below; otherwise leave it open.
4. Run `npm run knowledge:check` and `git diff --check`.
5. Commit `docs(v2): record wave 4 move-in and contract`.

### Controller-only steps (not for subagents)

1. **Read-only rechecks** (Management API read-only endpoint): tenant duplicates by phone and by ID number are still 0; the tenant index list and order are unchanged; `contract_deposit_received(uuid)` still exists with the same signature; no building has blank invoice bank fields or blank room numbers (so the new DOCX rules block nothing).
2. **Rollback fixture.** Run `supabase/tests/p02-2-tenant-identity-index-order.sql` once in a single `BEGIN…ROLLBACK` on production. Expect `CHECK 1 ok: tenants_code_uq reports first`, `CHECK 2 ok`, `CHECK 3 ok`. Run the negative control (CHECK 1 expecting `tenants_phone_uq`) and confirm it fails. Confirm afterwards that no `zz-2099-%` tenant exists.
3. **Browser check on `https://localhost:3000`** against fictional data only (QA building when one exists; otherwise do not create contracts on real buildings — record the check as pending):
   - Create with deposit `Một phần` and without DOCX: the Done screen shows deposit pending with the outstanding amount, DOCX pending with its missing labels, portal pending (owner) or unavailable (manager), handover per the building's pricing.
   - `Tạo & xuất DOCX` on a building with complete data: DOCX shows done only after the issue response; "Tải DOCX" works.
   - Each link lands on the right place: `#payments`, `#documents`, `#meter-readings` scroll into view; `?provision=` opens the modal with the tenant selected; `?q=` filters the list.
   - Billing workspace: the exception review lists the open blockers; each action focuses the cell or opens the modal/drawer/link, including at 375 px.
4. **Two-tab quick-create** (R-008 evidence, QA building only): two tabs create "Khách Giả Lập" with the same phone at the same moment. Expect one profile and, in the other tab, the "already exists — use this tenant" state; never a 500.
5. Ask the owner to confirm **R3**; record the answer.
