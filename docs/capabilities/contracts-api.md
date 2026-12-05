---
type: Capability Specification
title: "contracts-api"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/contracts-api/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

## Purpose

Server-side API for contracts. CRUD endpoints with Zod validation, auth guard, and 409 CONFLICT protection when a room already has an active contract.
## Requirements

### Requirement: Correlated audit for contract side effects
Contract mutations SHALL preserve entity-level history for derived room occupancy changes and renewal successors using one operation correlation identifier.

#### Scenario: Contract changes room occupancy
- **WHEN** a contract claims, releases, or reassigns a room
- **THEN** each changed room receives one correlated `room.updated` event with before/after status

#### Scenario: Renewal creates successor contract
- **WHEN** new-contract renewal succeeds
- **THEN** `contract.renewed` on the source and `contract.created` on the successor share the operation correlation
### Requirement: List contracts endpoint
`GET /api/contracts` SHALL return a paginated list of contracts. Query params: `room_id` (optional UUID filter), `tenant_id` (optional UUID filter), `building_id` (optional UUID filter), `status` (optional, one of `active` | `expired` | `terminated`), `page` (default 1), `limit` (default 20). Response: `{ data: Contract[], meta: { total, page, limit, totalPages } }`. Requires authenticated session with admin or manager role.

#### Scenario: List all contracts
- **WHEN** admin calls GET /api/contracts
- **THEN** returns array of contracts with pagination meta

#### Scenario: Filter by room
- **WHEN** admin calls GET /api/contracts?room_id=<uuid>
- **THEN** returns only contracts for that room

#### Scenario: Filter by building
- **WHEN** admin calls GET /api/contracts?building_id=<uuid>
- **THEN** returns only contracts for that building

#### Scenario: Filter by status
- **WHEN** admin calls GET /api/contracts?status=active
- **THEN** returns only contracts with status 'active'

#### Scenario: Unauthenticated request
- **WHEN** request has no valid session
- **THEN** returns 401 UNAUTHENTICATED

#### Scenario: Read permission required
- **WHEN** user lacks `contracts.read` permission
- **THEN** returns 403 FORBIDDEN

### Requirement: Get contract by id endpoint
`GET /api/contracts/:identifier` SHALL accept either a UUID or a `contract_code` value as the path parameter. When `identifier` is not a UUID, the server SHALL look up by `contract_code` column. Returns a single contract including joined `room` (room_number, floor, building name) and `tenant` (full_name, phone). Returns 404 NOT_FOUND if not found.

#### Scenario: Contract found by UUID
- **WHEN** admin calls GET /api/contracts/:uuid with valid UUID
- **THEN** returns contract with nested room and tenant summary fields

#### Scenario: Contract found by code
- **WHEN** admin calls GET /api/contracts/hd-zhpn-2026-0001
- **THEN** returns contract with nested room and tenant summary fields

#### Scenario: Contract not found
- **WHEN** identifier matches neither UUID nor contract_code
- **THEN** returns 404 NOT_FOUND

### Requirement: Create contract endpoint
`POST /api/contracts` SHALL create a new contract and initial handover readings atomically using the existing validation and occupancy-conflict rules. Its optional due-day field SHALL be `payment_due_day` (smallint 1–31 or null), and responses SHALL expose `paymentDueDay`. Omitting the field SHALL mean inherit from building.

#### Scenario: Create with payment due day
- **WHEN** an admin submits valid contract data with `payment_due_day: 5`
- **THEN** the created contract stores the value and returns `paymentDueDay: 5`

#### Scenario: Create without payment due day
- **WHEN** an admin omits `payment_due_day`
- **THEN** the contract stores null and remains eligible for building inheritance

#### Scenario: Legacy field is rejected
- **WHEN** a caller supplies `payment_day` after the boundary rename
- **THEN** strict request validation rejects the unsupported field

#### Scenario: Existing atomic handover behavior remains
- **WHEN** a valid create request includes required handover readings
- **THEN** the contract and both readings commit together or all roll back on failure

#### Scenario: Deposit received at create
- **WHEN** a create request includes `deposit_received` (an integer from 0 to `deposit`; the form offers "Thu đủ" by default, "Một phần" and "Chưa thu")
- **THEN** a positive value creates exactly one `deposit` receipt dated the contract start date in the same transaction as the contract, a `request_id` replay creates no second receipt, a value above the deposit is rejected with `CONTRACT_DEPOSIT_RECEIVED_INVALID`, and omitting the field creates no receipt so the contract appears for deposit reconciliation

### Requirement: Move-in status endpoint
`GET /api/contracts/:id/move-in-status` SHALL return the contract's remaining move-in work derived only from server state. It requires `contracts.read` and building read scope, checked before any other read. Items: `deposit`, `document`, `portalAccount`, `handover`, each with a `state` of `done`, `pending`, `not_required` or `unavailable`.

- Deposit: received comes from `contract_deposit_received`; `done` when received ≥ agreed, `pending` with the outstanding amount otherwise, `not_required` when the agreed deposit is 0, `unavailable` when the function is missing.
- Document: the latest non-voided contract document without amendment; `done` when `issued` or `signed`, `pending` otherwise (with the template's missing items when none exists and the caller has `contract-documents.issue`), `unavailable` without `contract-documents.read`.
- Portal account: the primary tenant only. Reported only to callers with `tenant.account.provision` and `full` tenant access; otherwise `unavailable`, without reading the account.
- Handover: `done` when a contract-linked `handover_in` reading exists for every meter billed by reading (electricity unless `fixed`, water only `per_m3`); `not_required` when no meter is read; handover inventory count is context only.

#### Scenario: Out-of-scope caller
- **WHEN** the caller has no read scope for the contract's building
- **THEN** the API returns 403/404 before any sub-read

#### Scenario: Manager requests status
- **WHEN** a caller without `tenant.account.provision` or full tenant access requests it
- **THEN** `portalAccount.state` is `unavailable` and never `done` or `pending`

### Requirement: Contract documents check required fields per template at issue time
Each contract document template SHALL declare `requiredFields` in `server/assets/contract-templates/manifest.ts`. Check, preview, issue and the create-page readiness SHALL evaluate the same declaration through `collectMissing`. The contract template requires lessor, tenant and occupant identity, `building.address`, `room.number`, the invoice profile (`invoice_profile.bank_name`, `invoice_profile.account_holder`, `invoice_profile.account_number`), the billing schedule and the six `terms.*` values; the appendix template requires only `lessor.identity` and `tenant.identity`. Missing items keep their codes and Vietnamese labels. Contract creation SHALL NOT depend on this check.

#### Scenario: Issue with missing data
- **WHEN** issuing a document whose template rules report gaps
- **THEN** the API returns 422 `CONTRACT_DOCUMENT_INCOMPLETE` with `missing` (code and label per item) and `template`, and no document is created

#### Scenario: New missing codes
- **WHEN** the building address, room number or an invoice bank field is blank
- **THEN** `building.address`, `room.number`, `invoice_profile.bank_name`, `invoice_profile.account_holder` or `invoice_profile.account_number` is reported

### Requirement: Renewal does not collect handover readings
`POST /api/contracts/:id/renew` SHALL NOT accept handover reading fields and SHALL NOT create `meter_readings` rows. Renewals continue an existing meter line.

#### Scenario: Renewal request ignores handover fields
- **WHEN** admin POSTs to `/api/contracts/:id/renew` with `handover_electricity_reading` in the body
- **THEN** the field is ignored and no `meter_readings` row is created for the renewal

### Requirement: Update contract endpoint
`PATCH /api/contracts/:id` SHALL update an existing contract. All fields optional (partial update). Business rule: if status changes to `active` and room already has another active contract, return 409 CONFLICT. Returns updated contract. Returns 404 if not found.

When the effective contract is `active` after update, the API SHALL also reject tenant conflicts:
1. `tenant_id` cannot already be the primary tenant of another active contract (excluding the current contract)
2. `tenant_id` cannot be an active roommate occupant in another contract (excluding the current contract)

#### Scenario: Update success
- **WHEN** admin PATCHes valid partial data
- **THEN** returns updated contract

#### Scenario: Terminate contract
- **WHEN** admin PATCHes `{ status: 'terminated' }`
- **THEN** response is 409 and the contract remains active; the user must complete the return workflow

#### Scenario: Update non-existent contract
- **WHEN** id does not exist
- **THEN** returns 404 NOT_FOUND

#### Scenario: Update tenant to active roommate elsewhere
- **WHEN** admin PATCHes an active contract with `tenant_id` currently active in `contract_occupants` of another contract
- **THEN** returns 409 CONFLICT with message indicating the tenant is already living under another contract

### Requirement: Delete contract endpoint
`DELETE /api/contracts/:id` SHALL delete only an inactive contract without protected history. Returns 204 on success, 404 if not found, and 409 for an active contract. The return workflow releases occupancy before any eligible later deletion.

#### Scenario: Delete success
- **WHEN** admin DELETEs existing contract
- **THEN** contract removed, returns 204

#### Scenario: Delete non-existent
- **WHEN** id does not exist
- **THEN** returns 404 NOT_FOUND

#### Scenario: Delete active contract releases room
- **WHEN** admin deletes an active contract for an occupied room
- **THEN** deletion is rejected with 409; no room or occupant state changes

#### Scenario: Delete inactive contract does not alter active occupancy
- **WHEN** admin deletes an expired, terminated, or renewed contract
- **THEN** room status is not changed solely because of that delete

### Requirement: Update contract endpoint keeps room status consistent
`PATCH /api/contracts/:id` SHALL update contract fields and SHALL keep the associated room's `status` consistent with the contract's effective room and effective active state, in both directions. The service SHALL release the previous room and SHALL claim the new effective room as needed, except when either room is `maintenance`.

#### Scenario: Reactivation re-occupies the room
- **WHEN** admin updates a contract from `expired` or `terminated` to `active`
- **THEN** the contract's room is set to `occupied` unless the room is `maintenance`

#### Scenario: Active termination requires return
- **WHEN** admin updates a contract from `active` to `expired` or `terminated`
- **THEN** PATCH returns 409 without changing the room; the atomic return RPC releases it unless the room is in maintenance

#### Scenario: Room reassignment on active contract releases old and claims new
- **WHEN** admin updates an `active` contract's `room_id` to a different room while remaining `active`
- **THEN** the previous room is set to `available` (unless `maintenance`)
- **AND** the new room is set to `occupied` (unless `maintenance`)

#### Scenario: Editing an already inactive contract does not change room status
- **WHEN** admin edits an already `expired`, `terminated`, or `renewed` contract without changing its status or room
- **THEN** the room's status is not changed

#### Scenario: Conflict guard on reactivation
- **WHEN** admin attempts to transition a contract to `active` for a room that already has another active contract
- **THEN** the request fails with 409 `CONFLICT` and the room status is not changed

### Requirement: Room is the canonical source of monthly rent
`POST /api/contracts` SHALL treat `rooms.monthly_rent` as the canonical price source. When the request body's `monthly_rent` is missing, zero, or otherwise non-positive, the service SHALL substitute `rooms.monthly_rent`. When the request body's `monthly_rent` is a positive number, it SHALL be persisted as a per-contract snapshot and SHALL NOT propagate back to the room.

#### Scenario: Fallback to room rent when input is zero
- **WHEN** admin POSTs a contract with `monthly_rent: 0` for a room whose `monthly_rent` is `4500000`
- **THEN** the created contract's `monthly_rent` is `4500000`

#### Scenario: Explicit override is preserved
- **WHEN** admin POSTs a contract with `monthly_rent: 4000000` for a room whose `monthly_rent` is `4500000`
- **THEN** the created contract's `monthly_rent` is `4000000`
- **AND** the room's `monthly_rent` remains `4500000`

#### Scenario: Refuse creation when both rents are zero
- **WHEN** admin POSTs a contract with `monthly_rent: 0` for a room whose `monthly_rent` is also `0`
- **THEN** the request fails with 409 `CONFLICT`
- **AND** the error message instructs the operator to set the room price first

### Requirement: Contract renewal via new contract
The system SHALL support creating a successor contract when terms change significantly. The old contract is marked `renewed`. The successor contract SHALL preserve billing-critical context required for the next monthly billing period. The renewal operation SHALL respect the database-level constraint `contracts_one_active_per_room` (at most one `active` contract per room) by flipping the old contract out of `active` BEFORE inserting the successor.

#### Scenario: Full renewal carries contract services
- **WHEN** admin renews with mode `new_contract`
- **THEN** enabled and disabled contract services from the old contract are copied to the successor contract with amount, quantity, enabled state, notes, and catalog references

#### Scenario: Full renewal carries active occupants
- **WHEN** admin renews with mode `new_contract`
- **THEN** active occupants from the old contract are copied to the successor contract with billing-counted state

#### Scenario: Full renewal does not copy payments
- **WHEN** admin renews with mode `new_contract`
- **THEN** deposit, prepaid rent, rent, and other historical payments are not copied to the successor contract

#### Scenario: Renewal respects one-active-per-room constraint
- **WHEN** admin renews an `active` contract with mode `new_contract` for room R
- **THEN** the old contract is first updated to `renewed` so it leaves the `active` set for room R
- **AND** the successor contract is then inserted as `active` for room R without violating `contracts_one_active_per_room`

#### Scenario: Successor insert failure rolls back old contract
- **WHEN** the successor contract insert fails after the old contract has already been flipped to `renewed`
- **THEN** the service restores the old contract back to `active` so the room is not left without an active contract
- **AND** the operation surfaces an error response

### Requirement: Renewal log row stays consistent with contract state
The system SHALL ensure `contract_renewals` log rows and the parent contract's `renewal_count` move together. Every successful renewal SHALL produce exactly one `contract_renewals` row whose `created_by` matches the acting admin's `auth.users.id`. A failed renewal SHALL NOT leave the parent contract with a bumped `renewal_count` and no matching log row.

#### Scenario: Extend mode writes log before mutating contract
- **WHEN** admin renews with mode `extend`
- **THEN** the service inserts the `contract_renewals` row first
- **AND** only then updates the contract's `end_date`, `original_end_date`, `renewal_count`, and optional `monthly_rent`
- **AND** if the contract UPDATE fails after the log was inserted, the service deletes the orphan log row so the renewal history never overstates the count

#### Scenario: Server-side auth normalization populates created_by
- **WHEN** any authenticated admin renews a contract
- **THEN** the server resolves the acting user from the JWT claim payload (where the id lives on `sub`) and exposes it as `user.id`
- **AND** the `contract_renewals` insert SHALL include a non-null `created_by` matching that id
- **AND** the request SHALL NOT fail with a `null value in column "created_by"` NOT NULL violation

### Requirement: Renewal log writes use server trust
The system SHALL persist `contract_renewals` rows from the server using the service-role client, because authorization is already verified at the service entry via the `contracts.update` capability check. Table-level RLS on `contract_renewals` SHALL remain strict (admin-only write) as defense-in-depth against any direct client access.

#### Scenario: Repository insert bypasses user-bound RLS
- **WHEN** the renewal service writes a log row
- **THEN** the repository uses the service-role Supabase client (not the user-bound client)
- **AND** the operation SHALL succeed even when the user's JWT claims do not match `contract_renewals` RLS policies

#### Scenario: Repository rollback bypasses user-bound RLS
- **WHEN** the renewal service rolls back a log row after a follow-up contract mutation fails
- **THEN** the repository deletes the log row using the service-role Supabase client
- **AND** the rollback SHALL be best-effort: a rollback failure SHALL be logged but SHALL NOT mask the original error returned to the caller

### Requirement: Contract code generation uses building code
The server contract creation logic SHALL generate `contract_code` using the format `hd-{buildingCode}-{year}-{seq}`. The `buildingCode` SHALL be resolved from the contracted room's building. Sequence SHALL be scoped to `{buildingCode}-{year}` prefix.

#### Scenario: Code generated on create
- **WHEN** a contract is created for room in building with code `zhpn` and `start_date = 2026-09-01`
- **THEN** the generated `contract_code` is `hd-zhpn-2026-0001` (or next in sequence)

#### Scenario: Sequence scoped per building per year
- **WHEN** contracts exist for `zhpn` in 2026 up to `hd-zhpn-2026-0003`
- **THEN** the next contract for `zhpn` in 2026 gets `hd-zhpn-2026-0004`

#### Scenario: Different building gets independent sequence
- **WHEN** building `hnt` has no contracts in 2026
- **THEN** first contract for `hnt` in 2026 gets `hd-hnt-2026-0001` regardless of `zhpn` sequence

### Requirement: GET /api/contracts validates query with Zod
`server/api/contracts/index.get.ts` SHALL validate the incoming query with `contractListQuerySchema` (`page`, `limit`, `q?`, `building_id?`, `room_id?`, `tenant_id?`, `status?: ('active'|'expired'|'terminated'|'renewed')[]`, `sort?: 'location'|'start_date'|'end_date'|'created_at'|'monthly_rent'`, `order?: 'asc'|'desc'`). Invalid query SHALL yield `422 VALIDATION_ERROR`. The endpoint SHALL preserve the existing `{ data, meta }` envelope.

#### Scenario: Valid query passes
- **WHEN** authenticated user calls `GET /api/contracts?q=A101&status=active&sort=start_date&order=desc`
- **THEN** the request validates successfully and the service is invoked with parsed options

#### Scenario: Invalid sort field rejected
- **WHEN** request includes `?sort=secret`
- **THEN** response 422 with `error.code === 'VALIDATION_ERROR'`

#### Scenario: Invalid status value rejected
- **WHEN** request includes `?status=draft`
- **THEN** response 422 with `error.code === 'VALIDATION_ERROR'`

---

### Requirement: GET /api/contracts supports search, sort, and multi-status filter
`server/api/contracts/index.get.ts` SHALL accept query params `q`, `sort`, `order`, `status[]` in addition to existing `building_id`, `room_id`, `tenant_id`, `page`, `limit`. When `status` is omitted, results SHALL include all statuses. The default sort is ascending location: building name, floor, natural room number, contract code, then ID, applied before pagination. Search `q` SHALL match `contract_code` or the joined `tenants.full_name` / `rooms.room_number` (case-insensitive).

#### Scenario: Default location order across page boundaries
- **WHEN** the list spans multiple buildings, floors, and rooms including `2` and `10`
- **THEN** contracts appear by building name, ascending floor, natural room number, contract code, and ID
- **AND** the order is applied before server pagination without changing filters, scope, or total count

#### Scenario: Search across contract_code, tenant name, room number
- **WHEN** authenticated user calls `GET /api/contracts?q=nguyen`
- **THEN** response includes contracts whose `contract_code`, primary tenant `full_name`, or room `room_number` contains "nguyen" (accent-insensitive on both sides through `search_match_ids`, which only narrows scope)

#### Scenario: Multi-status filter
- **WHEN** authenticated user calls `GET /api/contracts?status=active&status=expired`
- **THEN** response includes contracts with either status

#### Scenario: Default includes all statuses
- **WHEN** authenticated user calls `GET /api/contracts` with no `status` param
- **THEN** response includes contracts of all statuses (active, expired, terminated, renewed)

#### Scenario: Sort by start_date descending
- **WHEN** authenticated user calls `GET /api/contracts?sort=start_date&order=desc`
- **THEN** response data is ordered by `start_date` descending

#### Scenario: Combined filters and pagination
- **WHEN** request is `GET /api/contracts?building_id=<uuid>&q=A&status=active&sort=start_date&order=desc&page=2&limit=10`
- **THEN** response data is the second page of 10 results matching all filters

---

### Requirement: DELETE /api/contracts/:id performs safe-delete with conflict matrix
`server/api/contracts/[id].delete.ts` SHALL by default check for blocking references before deleting:
1. If contract `status='active'`: 409 with `error.details === { reason: 'ACTIVE_CONTRACT' }`.
2. If contract has any `billing_periods` referencing it (issued or higher): 409 with `error.details.issuedBillingPeriods: number`.
3. If contract has any `invoices` with status `paid` or `partial`: 409 with `error.details.paidPayments: number`.
4. If contract has any `meter_readings` of type other than `handover_in` / `handover_out`: 409 with `error.details.nonHandoverMeterReadings: number`.

If the contract is active, the endpoint SHALL return the active-contract conflict before inspecting other history. Otherwise, if all checks pass, it SHALL cascade-delete safe sub-resources and respond `204`. A returned checkout record remains protected by database history guards.

#### Scenario: Conflict response when contract is active
- **WHEN** admin sends DELETE on a contract with `status='active'`
- **THEN** response is 409 with `error.code === 'CONFLICT'` and `error.details.reason === 'ACTIVE_CONTRACT'`

#### Scenario: Conflict response when issued billing periods exist
- **WHEN** admin sends DELETE on a terminated contract that has 2 billing periods referencing it
- **THEN** response is 409 with `error.details.issuedBillingPeriods === 2`

#### Scenario: Conflict response when paid invoices exist
- **WHEN** admin sends DELETE on a terminated contract with 1 paid invoice
- **THEN** response is 409 with `error.details.paidPayments === 1`

#### Scenario: Conflict response when non-handover meter readings exist
- **WHEN** admin sends DELETE on a terminated contract with 3 monthly meter readings
- **THEN** response is 409 with `error.details.nonHandoverMeterReadings === 3`

#### Scenario: Aggregate conflict response for inactive contract
- **WHEN** admin sends DELETE on an inactive contract violating multiple history checks
- **THEN** response is 409 with `error.details` containing those violated counts in one object

#### Scenario: Successful hard-delete when no blockers
- **WHEN** admin sends DELETE on a never-active contract with 0 billing periods, 0 paid invoices, and only handover readings
- **THEN** response is 204; the contract row plus its sub-resources are removed from the database

---

### Requirement: DELETE /api/contracts/:id cannot bypass return
`server/api/contracts/[id].delete.ts` SHALL accept the legacy `?force=true` query for compatibility but SHALL reject deletion of an active contract with 409. No forced status change or room release SHALL occur. Inactive contracts remain subject to billing, payment, meter-reading, amendment, and checkout-history guards.

#### Scenario: Force cannot terminate active contract
- **WHEN** admin sends DELETE `/api/contracts/:id?force=true` on an active contract with no billing history
- **THEN** response is 409 with `ACTIVE_CONTRACT` and no lifecycle mutation

#### Scenario: Force still blocked by active state
- **WHEN** admin sends DELETE `/api/contracts/:id?force=true` on an active contract with 1 issued billing period
- **THEN** response is 409 with `error.details.reason === 'ACTIVE_CONTRACT'` and no partial termination

#### Scenario: Manager cannot force
- **WHEN** user with role `manager` sends DELETE with `?force=true`
- **THEN** response is 403 with `error.code === 'FORBIDDEN'`

---

### Requirement: POST /api/contracts/bulk deletes only safe contracts
`server/api/contracts/bulk.post.ts` SHALL require admin auth and validate body with `contractBulkActionSchema`. `action='terminate'` SHALL return 409 because each contract needs its own return date, reason, and physical readings. `action='delete'` SHALL iterate per item and return partial success without short-circuiting; a reason is required.

#### Scenario: Bulk terminate
- **WHEN** admin posts `{ action: 'terminate', ids: ['a','b'] }` for 2 active contracts
- **THEN** response is 409 and neither contract nor room is changed

#### Scenario: Bulk delete with mixed results
- **WHEN** admin posts `{ action: 'delete', ids: ['empty','with-billing','active'] }`
- **THEN** response is `{ data: { succeeded: ['empty'], failed: [{ id:'with-billing', reason:'has_billing_history' }, { id:'active', reason:'ACTIVE_CONTRACT' }] } }`

#### Scenario: Manager forbidden
- **WHEN** user with role `manager` posts to `/api/contracts/bulk`
- **THEN** response is 403 with `error.code === 'FORBIDDEN'`

#### Scenario: Validation error on empty ids
- **WHEN** body is `{ action: 'terminate', ids: [] }`
- **THEN** response is 422 with `error.code === 'VALIDATION_ERROR'`

#### Scenario: Validation error when bulk delete reason is missing
- **WHEN** body is `{ action: 'delete', ids: ['a'] }`
- **THEN** response is 422 with `error.code === 'VALIDATION_ERROR'` and an error on `reason`

#### Scenario: Invalid action rejected
- **WHEN** body is `{ action: 'renew', ids: ['a'] }`
- **THEN** response is 422 with `error.code === 'VALIDATION_ERROR'`

---

### Requirement: Contracts service supports filter/sort/bulk/safe-delete
`server/services/contracts/index.ts` SHALL expose:
- `list(event, user, opts)` accepting `{ page, limit, q?, building_id?, room_id?, tenant_id?, status?, sort?, order? }` and forwarding to repository.
- `remove(event, user, id, { force })` rejecting active contracts regardless of `force` and enforcing protected history for inactive records.
- `bulkAction(event, user, { action, ids })` rejecting `terminate`; for `delete`, iterating per item and returning `{ succeeded, failed }`.
Each method SHALL re-check permissions using `can(user, capability)`.

#### Scenario: list forwards filters to repository
- **WHEN** `ContractService.list(event, user, { q:'x', status:['active'], sort:'start_date' })` is called
- **THEN** repository `findAll` receives the same filter options

#### Scenario: remove enforces conflict matrix
- **WHEN** `ContractService.remove(event, user, id, { force: false })` is called on a contract with paid invoices
- **THEN** the service throws CONFLICT with `paidPayments` in details

#### Scenario: bulkAction continues past per-item failures
- **WHEN** `ContractService.bulkAction(event, user, { action:'delete', ids:['a','b'] })` and `a` throws conflict
- **THEN** result includes `a` in failed with reason and `b` is still attempted

---

### Requirement: Contracts repository supports search, sort, and counts
`server/repositories/contracts/index.ts` SHALL extend:
- `findAll({ page, limit, q?, building_id?, room_id?, tenant_id?, status?, sort?, order? })` resolves tenant and room search matches, applies the combined `q` and status filters to contract browse rows, and orders in the database before page range.
- `countBillingPeriodsForContract(id)` returns the number of billing_periods referencing the contract.
- `countPaidInvoicesForContract(id)` returns the number of invoices with `status` in `('paid','partial')`.
- `countNonHandoverMeterReadingsForContract(id)` returns the number of meter_readings not of type `handover_in` or `handover_out`.

#### Scenario: findAll applies ilike across joined fields
- **WHEN** `findAll({ q: 'nguy' })` is called
- **THEN** the Supabase query uses an `.or()` clause covering `contract_code.ilike.%nguy%` and foreign-table filters for `tenants.full_name.ilike.*` and `rooms.room_number.ilike.*`

#### Scenario: countBillingPeriodsForContract returns count
- **WHEN** contract has 3 billing_periods referencing it
- **THEN** the count returns `3`

#### Scenario: countNonHandoverMeterReadingsForContract excludes handover types
- **WHEN** contract has 2 handover readings and 5 monthly readings
- **THEN** the count returns `5`

#### Scenario: countPaidInvoicesForContract handles zero
- **WHEN** contract has no paid invoices
- **THEN** the count returns `0`

### Requirement: contracts-api - mutation audit
Contract service mutation methods SHALL write audit events to `audit_events`.

#### Scenario: ContractService mutations emit audit events
- **WHEN** any mutation method on `ContractService` is called
- **THEN** an audit event is written to `audit_events`

### Requirement: Contract building follows its room and tenants stay available
Contract create and update SHALL derive `building_id` from the room and SHALL ignore a client-supplied `building_id`. Moving a contract to a room in another building SHALL return `409` with reason `CONTRACT_ROOM_BUILDING_CHANGE`. A database guard SHALL serialize writes per tenant and reject, with `TENANT_BUSY` (409), an active contract or open occupancy for a tenant who is already primary on another active contract or has an open occupancy on another contract. Contract create, update and occupant add accept the verification token as `tenant_link_token`, `occupants[].link_token` or `link_token`; tokens SHALL never be stored.

#### Scenario: Client building id ignored
- **WHEN** a create request carries a `building_id` that differs from the room's building
- **THEN** the contract is created in the room's building

#### Scenario: Concurrent creates for one tenant
- **WHEN** two requests concurrently create active contracts for the same tenant
- **THEN** exactly one succeeds and the other fails with `TENANT_BUSY`

Implementation and production migration evidence: [tenant access and contract linking](../history/2026-11-18-tenant-access-contract-linking/index.md).
