---
type: Architecture Reference
title: "database"
status: stable
tags: [engineering, reference]
---

# Database And Migrations

Zeno House uses Supabase Postgres. Schema history lives in `supabase/migrations`.

## Migration Groups

| Area | Migrations |
| --- | --- |
| Buildings | `20260514000000_create_buildings.sql`, `20260514000001_fix_buildings_rls.sql`, `20260514000003_buildings_drop_total_rooms.sql`, `20260517000000_building_operational_config.sql`, `20260614000000_add_building_slugs.sql`, `20260708010000_add_building_operational_start_period.sql`, `20261009150000_building_visibility.sql` |
| Rooms | `20260514000002_create_rooms.sql` |
| Tenants | `20260514000004_create_tenants.sql`, `20260530100000_tenant_enrichment.sql` |
| Tenant identity | `20260708020000_tenant_id_images.sql`, `20260716083605_add_tenant_identity_foundation.sql`, `20260717001405_tenant_self_identity_images.sql`, `20260722085743_tenant_roommate_portal_access.sql`, `20260729120000_harden_tenant_account_lifecycle.sql` |
| Tenant documents | `20260716233954_add_tenant_documents.sql` |
| Tenant support requests | `20260717171947_add_tenant_support_requests.sql`, `20260717221849_harden_support_request_attachment_scope.sql`, `20261127091000_tenant_support_public_response.sql`, `20261130090000_tenant_support_invoice_context.sql` (new migrations: cloud rollout pending) |
| Portal raw-data privacy | `20261127090000_tenant_portal_private_reads.sql` (cloud rollout pending) |
| Deprecated room assignments | `20260514000005_create_room_assignments.sql`, `20260530000000_drop_room_assignments.sql` |
| Contracts | `20260515000000_create_contracts.sql`, `20260517000001_contract_commercial_terms.sql`, `20260531000000_contracts_backfill_building_id.sql`, `20260531000001_contracts_payment_day.sql`, `20260615000000_document_codes.sql` |
| Occupants and renewals | `20260517000002_occupants_and_meter_devices.sql`, `20260517000005_contract_renewals_table.sql`, `20260517000006_occupant_uniqueness.sql` |
| Contract payments | `20260517000003_contract_payments.sql`, `20260610000000_drop_contract_payments_tenant_id.sql` |
| Service catalog | `20260530200000_service_catalog.sql` through `20260530200005_drop_default_service_fees.sql`, `20260706010000_building_custom_service_catalog.sql` |
| Meter readings | `20260530300000_meter_readings.sql`, `20260530400000_simplify_meter_readings.sql` |
| Billing runtime | `20260611000000_billing_runtime.sql`, `20260611000001_billing_legacy_cleanup.sql`, `20260805184000_add_billing_incidental_charges.sql` |
| Invoice email delivery | `20260723103000_add_invoice_email_delivery.sql` |
| Operations report | `20260702173259_add_operations_report.sql`, `20260704000000_expense_receipts_and_export_categories.sql`, `20260705000000_recurring_and_prepaid_expenses.sql`, `20260707030000_operations_report_closure.sql`, `20260707031000_fix_operations_report_periods_shape.sql` |
| Shared expenses and reserve fund | `20260705010000_shared_expenses_and_reserve_fund.sql`, `20260707010000_reserve_fund_auto_accrual.sql`, `20260707020000_fix_reserve_fund_source_constraint.sql` |
| Pending account approval | `20260718155418_add_pending_account_approval.sql`, `20260719093000_fence_access_request_approval.sql`, `20260808034740_fix_provisioned_access_request_trigger.sql` |
| Contract checkout and settlement | `20261001143337_contract_checkout_settlement.sql` for a fresh checkout schema; `supabase/sql-editor/checkout-upgrade-existing-schema.sql` for the original checkout schema already applied in an environment (see `docs/development/checkout-sql-verification.md`) |

## Core Tables

Property and occupancy:

- `buildings`
- `rooms`
- `tenants`
- `tenant_user_links`
- `support_requests`
- `access_requests`
- `contracts`
- `contract_occupants`
- `contract_payments`
- `contract_renewals`

`buildings` now includes `operational_start_year` and `operational_start_month` to declare each building's first operating month. The pair is nullable but must be provided together.

`buildings.is_hidden` is an admin-only presentation flag, independent of `status`. Archiving sets
`status = 'inactive'`; hiding sets `is_hidden = true`. Neither changes the other. Hidden buildings
are filtered out of list and aggregate reads in the service layer (see `getVisibleBuildingIds` in
`server/utils/scope.ts`), never by RLS, so direct detail access keeps working. The admin tenant list
also keeps tenant master rows with no contract or occupant relationship visible; rows associated
only with hidden buildings remain filtered out.

`tenant_user_links` maps one Supabase Auth user to one tenant record. Only an `active` link
establishes tenant self-scope; unique constraints on both ids enforce the one-to-one mapping.
The lifecycle hardening migration preserves ownership cascades on this table, while converting
historical actor columns such as `audit_events.actor_id`, `billing_audit_events.actor_id`, and
`invoice_payments.recorded_by` to nullable `ON DELETE SET NULL`. Historical attribution therefore
survives account revocation without blocking a hard Auth delete.

Tenant housing context is resolved dynamically without another link table. A current primary
contract wins; otherwise an active `contract_occupants` row grants shared room, contract, and
contract-invoice reads. Personal tenant rows, identity images, documents, and support-request
timelines remain scoped to the linked tenant record. Recording `move_out_date`, terminating the
contract, or reaching its end date removes shared access immediately.

`support_requests` stores tenant-authored issues with server-derived tenant, active-contract, and
building context. Status is limited to `new`, `in_progress`, or `resolved`; optional attachment
paths point into the tenant-prefixed area of the existing private `tenant-documents` bucket.
Tenant reads are self-scoped in server services; operator reads require visible-building and full
tenant access before private text or attachment signing. Request creation accepts a current primary
tenant or active roommate and validates title/description/attachment on the server. Browser-role
raw SELECT is already revoked; the prepared portal privacy migration also revokes direct writes.

`20261127091000_tenant_support_public_response.sql` adds `public_response` and `responded_at`,
enforces trimmed response length and paired nullability, and gives support rows a monotonic
`updated_at` concurrency token. It adds a service-role-only six-argument RPC overload
that accepts expected status/version and optional public reply. The existing four-argument status
RPC remains service-role-only during rollout and preserves any public reply. Remove that legacy
overload only after all application instances use the new signature. The row lock, response/status
change, timestamps and safe audit event commit together; identical replay is a no-op. Cloud rollout
and generated types are pending; the repository's narrow adapter must be removed after regeneration.

`access_requests` stores one private lifecycle row per Supabase Auth user, including identity
snapshot, provider, status, decision role/scope, reviewer, rejection reason, and timestamps. A
deferred `auth.users` constraint trigger reads the final persisted Auth row at transaction end and
inserts only when the identity still has no `app_metadata.role`; this accounts for Supabase Admin
Auth applying custom metadata after the initial insert and keeps provisioned accounts out of the
queue. The corrective migration reconciles only untouched pending rows for role-bearing users,
appends `user.access_request.reconciled` with a system actor, and leaves all decided lifecycle rows
unchanged. RLS is enabled and all table privileges are revoked from `anon` and `authenticated`;
only service-role repositories may access it. The nullable
`created_audited_at` marker and its `audit_events` insert are written together by a row-locking
security-definer function, making the observed-creation audit atomic and idempotent.

Services:

- `service_catalog`
- `building_services`
- `contract_services`

`service_catalog.building_id` is nullable. `NULL` rows are global defaults; non-null rows are custom catalog items visible only for that building.

Metering:

- `meter_readings`

Billing:

- `billing_periods`
- `building_invoice_profiles`
- `invoices`
- `invoice_charges`
- `invoice_payments`
- `billing_utility_usages`
- `billing_incidental_charges`
- `billing_audit_events`
- `building_invoice_email_settings`
- `invoice_email_deliveries`
- `invoice_email_webhook_events`

## Identifier Strategy

Readable operational routes are supported by database identifiers:

- `buildings.slug`
- `contracts.contract_code`
- `invoices.invoice_code`

Route helpers still fall back to ids when readable identifiers are absent.

## Billing Runtime Model

`billing_periods` is unique by `(building_id, period_year, period_month)`.

`invoices` stores immutable issued snapshots:

- one active non-void invoice per `(billing_period_id, contract_id)`
- linked replacement flow through `supersedes_invoice_id` and `superseded_by_invoice_id`
- denormalized totals: subtotal, discount, surcharge, total, paid, balance
- `invoice_profile_snapshot`: nullable, schema-versioned receiving-bank identity captured when the invoice is inserted

`invoice_browse_rows` is a service-role-only, security-invoker read view joining invoices to period, building, room, contract, and tenant display fields. It exposes a Vietnamese numeric collation for building, room, contract, and invoice sort fields so the cross-period invoice query orders rows before applying server pagination. Browser access remains through `GET /api/invoices`.

`contract_browse_rows` uses the same collation for the default contract list order (building, floor, room, contract code, ID) before server pagination. It is also service-role-only and reached through `GET /api/contracts`.

`building_invoice_profiles` stores one current receiving profile per building: normalized bank fields, transfer-content template, required QR path, optional logo path, audit actor, and one-time legacy-backfill marker. A `BEFORE INSERT` trigger snapshots the current profile for every invoice creation transaction; missing profiles do not block issuance. The first profile upsert backfills only non-void invoices with a null snapshot, and later edits preserve history.

The private `building-invoice-assets` Storage bucket accepts JPEG, PNG, and WebP objects up to 5 MB. Objects use unique append-only paths because issued snapshots may retain older versions. Browser clients receive only short-lived signed URLs after service-layer permission and building-scope checks.

`invoice_charges` stores the line-item snapshot used to explain totals.

`invoice_payments` stores collection events.

AI full-balance collection is committed by `record_ai_invoice_payments_with_audit`. This service-role-only `SECURITY INVOKER` RPC locks one period and a stable invoice order, validates all expected versions and balances before writing, records the complete batch atomically, and uses the action correlation ID to replay a previously committed result without duplicate payment or audit rows.

`billing_utility_usages` stores manual usage overrides by period, room, and meter type.

`billing_incidental_charges` stores positive one-off charges for exactly one billing period, contract, and room. It has an idempotent `operation_id`, optimistic `updated_at`, service-role-only reads/RPC writes, and atomic create/update/delete audit functions. Deletes remain hidden soft tombstones so retrying the original operation cannot recreate a removed charge. Source rows are editable only while the period is not closed and the contract has no non-void invoice in that period; a void invoice permits correction before reissue. A deferred commit guard compares current active sources with persisted invoice lines, preventing a concurrent source change from issuing stale data. Issuance snapshots each row as `invoice_charges.charge_type = 'incidental'`, so later periods do not inherit it.

`contract_amendments` is server-owned legal history with strict JSONB change validation, immutable
publication snapshots, and at most one scheduled row per contract. Browser roles have no table or
RPC grants. Security-invoker lifecycle functions lock the amendment and contract, update the
current `contracts` snapshot, and append correlated amendment/contract audit rows atomically.
Draft mutations use audited RPCs. A contract-table guard atomically cancels scheduled amendments
on renewal/termination and audits/removes drafts during an allowed contract deletion. Apply-due
isolates each row in a subtransaction so one invalid scheduled row cannot roll back the batch.
Supabase Cron wakes the private Nitro apply-due endpoint every five minutes using a base URL and
worker secret stored in Vault.

Contract renewal is committed by `renew_contract_atomic`, a service-role-only `SECURITY INVOKER` RPC.
It locks the contract, room, open occupants, and checkout sources in a fixed order, then extends the
contract or creates the successor, clones occupants and services, transfers positive-balance checkout
sources, cancels scheduled amendments, and writes correlated audit rows. `contract_renewals.operation_id`
is unique and makes retries idempotent. The unique index `contracts_one_successor` allows one successor
per contract. The `contract_payments_renewed_lock` trigger rejects receipt insert, update, and delete on a
`renewed` contract and runs before `contract_checkout_payment_guard`.

`billing_audit_events` stores append-only operational audit events.

Audit access is server-owned: `anon` and `authenticated` have no table privileges on
`audit_events`, `billing_audit_events`, or `audit_operations`. Historical
`audit_events.building_id` is an immutable scope UUID rather than a cascading live-row foreign
key, while billing events copy building/year/month before their period reference can be cleared.
Database-local mutations that require audit use explicit service-role RPCs so the domain row and
event commit together. Auth, private Storage, and email-provider effects first persist an
idempotent `audit_operations` intent; completion writes the final event once, and stale operations
are leased by the internal reconciler and retained as `unresolved` when provider state cannot be
proved safely.

`building_invoice_email_settings` stores one default-off automatic-send setting per building.
`invoice_email_deliveries` is the durable outbox and delivery history: it snapshots the normalized
recipient, source, provider id, attempt/lease state, terminal timestamps, and safe provider error.
A partial unique index reuses only active queued/processing/accepted work for the same invoice and
recipient; a later explicit resend after a terminal outcome creates a new delivery.

The invoice `AFTER INSERT` trigger atomically enqueues or records a skipped delivery when building
auto-send is enabled, so period issue, issue-and-pay, and reissue share the same behavior. Missing
or malformed tenant email never aborts invoice issuance. `claim_invoice_email_deliveries` uses
`FOR UPDATE SKIP LOCKED`, batch 20, a ten-minute lease, and a six-attempt cap.
`apply_invoice_email_webhook_event` atomically deduplicates Svix ids, locks the matched delivery,
and applies event-time plus terminal precedence. All three tables deny browser roles and are
accessible only through service-role repositories/functions.

## Operations Report Model

`building_expenses` stores monthly operating expenses and now includes `receipt_url`, which is a private Supabase Storage object path, not a public URL. Accepted categories include electricity/water input, internet, cleaning, repair, admin fees, supplies, staff, rent adjustment, insurance, bank fees, fire-safety costs, and other. User-entered expense labels are stored in `note`; category remains the report grouping key.

`building_fixed_costs` stores recurring costs with effective period ranges. Fixed-cost management lives in building settings; the operations report reads applicable rows for the selected month. User-entered fixed-cost labels are stored in `note`.

`operations_report_periods` stores one optional lifecycle row per `(building_id, period_year, period_month)`. Missing rows are treated as open. Admin manual close/reopen and the internal month-end auto-close task update this table; closed periods lock report-affecting expense/config mutations until reopened. The active closure shape uses `status`, `close_source`, `closed_at/by`, and `reopened_at/by/reason`; migration `20260707031000_fix_operations_report_periods_shape.sql` reconciles older local databases that had an earlier `operations_report_periods` shape without `close_source` and reloads the PostgREST schema cache.

`recurring_expenses` stores building-scoped reminder templates with frequency, anchor day, estimated amount, active flag, and `next_reminder_at`. Recording or dismissing a reminder advances `next_reminder_at`; recording returns a prefill for a normal `building_expenses` row.

`prepaid_expenses` stores building-scoped lump-sum costs spread across `total_months`. The service computes `end_date` and rounded `monthly_amount`; the final covered month absorbs any rounding remainder so allocations sum to `total_amount`.

`shared_expenses` stores owner-scoped expense definitions that apply to multiple buildings. `shared_expense_buildings` stores membership. Allocation creates one normal `building_expenses` row per member building for the selected period and tags the row note with a shared-origin marker to guard duplicate allocations.

`building_reserve_fund_rates` stores period-based reserve rate history per building. `reserve_funds` stores one fund per building. `reserve_fund_transactions` is the ledger; active `monthly_accrual` rows increase the fund from non-negative operations profit at billing close, report close, auto-close, or admin refresh; active `expense_deduction` rows decrease it for reserve-funded expenses, and voided deductions no longer affect active balance. `building_expenses.funded_by` marks direct versus reserve-funded expenses. Reserve balances may be negative.

Operations-report close, operations-report auto-close, and admin reserve refresh never change billing period status themselves. Billing periods close only through the billing close flow: the manual API or the month-end job (`runMonthEndClose`), which closes fully collected `issued`/`collecting` periods through `close_billing_period_atomic` with a NULL actor before closing the operations report.

### Atomic Billing Close

`close_billing_period_atomic` and `reopen_billing_period_atomic` (migration `20261105140000_atomic_billing_close.sql`) are `SECURITY INVOKER`, `set search_path = ''`, revoked from `public`/`anon`/`authenticated` and granted to `service_role`. Close changes the period status, upserts the `monthly_accrual` row (only while the month's operations report is open or missing, under the same `operations-report:<building>:<year>:<month>` advisory lock as `close_operations_report_with_audit`) and appends `period.closed` to `billing_audit_events` in one transaction. Reopen clears `closed_at`, returns the period to `collecting` and appends `period.reopened`; it never touches `reserve_fund_transactions`.

Closed periods are immutable for money: `record_bulk_payments` takes a `FOR NO KEY UPDATE` lock on the affected `billing_periods` rows before locking invoices, and trigger `billing_period_closed_guard` raises `PERIOD_CLOSED_LOCKED` for payment writes and invoice status/money-column updates. Lock order for billing RPCs is `billing_periods` -> `invoices` -> `invoice_payments`. `issue_period_invoices`, `record_bulk_payments` and `issue_and_pay` are executable only by `service_role`.

Errors raised by the RPCs (`PERIOD_NOT_FOUND`, `PERIOD_STATUS_INVALID`, `PERIOD_HAS_OUTSTANDING`, `PERIOD_SNAPSHOT_STALE`, `PERIOD_CLOSED_INCONSISTENT`, `PERIOD_NOT_CLOSED`, `PERIOD_REOPEN_REASON_INVALID`, `PERIOD_CLOSED_LOCKED`) are mapped to 404/409/422 by `throwDbError`. Verify with `supabase/verification/atomic_billing_close.sql`; check legacy data first with `supabase/verification/billing_close_integrity.sql`.

`expense-receipts` is a private Storage bucket for receipt images. Server services enforce capability and building scope before upload, delete, or signed URL generation.

`tenant-documents` is a private Storage bucket for tenant-owned JPEG, PNG, WebP, and PDF files up
to 5 MB. Object paths start with the resolved tenant record id. Storage policies join that segment
to an active `tenant_user_links` row, while server APIs return only five-minute signed URLs.

`tenant-id-images` remains the canonical private bucket for operator-managed identity images.
`${tenant_id}/front/...` and `${tenant_id}/back/...` are shared canonical slots identified by the
tenant path columns. Portal access is read-only through self-scoped signed previews; tenant
POST/DELETE and direct tenant Storage INSERT/UPDATE/upsert/DELETE cannot modify canonical objects.
Private correction attachments use a separate support-request path in `tenant-documents`.

## Contract Checkout And Settlement Model

Verify the deployed checkout schema per project before applying either SQL path (see migration group table above). `contract_checkouts` stores one draft/returned return record per contract (`contract_id` unique): actual date, reason, physical handover-out readings, frozen prices/services, per-line charge modes, and financial mode (`standard`, pilot `settlement`, or historical `legacy`). The return RPC atomically updates contract status, occupants, room, readings, and audit, preserving the signed end date. The finance step can wait if the billing period is closed. `contract_checkout_final_bills` records one immutable standard final bill per return. `contract_checkout_sources` is the held-money ledger: one row per approved deposit or credit source, linked to its original `contract_payments` receipt. `contract_checkout_statements` records one immutable pilot settlement snapshot per return. `contract_checkout_refunds` records already-performed refund transfers against a statement/source; it never initiates a bank transfer.

`invoice_payments` gains `funding_source` (`cash` / `deposit` / `credit`, default `cash`), `checkout_source_id`, and `checkout_statement_id`. Report and invoice-recomputation sums must filter `funding_source = 'cash'` to keep settlement allocations out of cash totals. `meter_readings` gains `contract_id`, used to scope handover (`handover_in`/`handover_out`) readings to one contract; monthly readings remain room-scoped. `meterReadingIdentity()` in `app/utils/meter-reading-identity.ts` is the single source of truth for this scoping key on both client and server.

All `contract_checkout_*` RPCs are `SECURITY INVOKER`, deny `anon`/`authenticated`/`public` execution, and are callable only through `server/repositories/checkout.ts`. Mutating RPCs lock the contract first and use optimistic versions or caller operation IDs; return, standard final issue, pilot confirmation, and refund replay the same operation without duplicate writes. Database triggers protect receipts, statements, refunds, final charges, and lifecycle history. Direct active-to-terminated/expired updates are blocked even before a checkout record exists.

Physical return and standard final billing are available after schema deployment. The pilot settlement/cash allocation path is gated by `server/utils/checkout-feature.ts`, which reads a runtime-config enabled flag plus a per-building allowlist. Previously returned checkout records in an upgraded database are classified as read-only `legacy`; their financial records remain intact and they do not enter the new final-billing queue. Older terminated contracts are not backfilled into pilot statements.

## Profit Sharing And Search (Wave 5)

Migrations `20261212080000_global_search_unaccent.sql`, `20261212090000_profit_sharing_schema.sql` and `20261212100000_profit_sharing_rpcs.sql` (applied 2026-12-05, one file at a time).

- **Search:** `public.search_fold` and `public.search_core_entities` are `SECURITY INVOKER`, `search_path = ''`, executable by `service_role` only. They use the installed `unaccent` extension and receive explicit building and tenant id arrays from `GlobalSearchService`; a null or empty array returns nothing.
- **Tables (six, RLS on, `select` for `service_role` only, writes only through the RPCs):** `building_profit_shareholders`, `building_profit_share_plans`, `building_profit_share_plan_lines`, `building_profit_allocations`, `building_profit_allocation_lines`, `building_profit_distributions`. `audit_events_entity_type_check` additionally allows `building_profit_share_plan`, `building_profit_allocation` and `building_profit_distribution`.
- **RPCs (`search_path = ''`, `service_role` execute only):** `save_profit_share_plan`, `lock_profit_allocation` and `mutate_profit_distribution` are `SECURITY DEFINER`; `profit_share_split` is `SECURITY INVOKER`. They take the per-building lock `profit-share:<building>` and, for lock and distribution writes, the report lock `operations-report:<building>:<year>:<month>` shared with report close and reopen, replay by `operation_id` and audit in the same transaction.
- **Wave 5b (applied 2026-12-05):** `20261213080000_audit_policy_scope.sql` drops `audit_events_manager_select` / `audit_events_manager_insert` and the billing equivalents and creates `audit_events_manager_select_assigned` and `billing_audit_events_manager_select_assigned` (assigned buildings only, excluding the three profit-sharing entity types); `authenticated` has no `select` on `audit_events`, `billing_audit_events` or the profit-sharing tables. `20261213090000_list_search_match_ids.sql` adds `search_match_ids` (`SECURITY INVOKER`, `service_role` only) for accent-insensitive list filters. Reviewed rollback SQL lives in the [rollback record](../changes/zeno-house-v2-optimization/wave-5-rollback.md).
- `app/types/database.types.ts` was regenerated on 2026-12-05 through the Supabase Management API typegen (it covers these objects and `search_match_ids`). The profit-sharing and search repositories use the generated types directly; only narrow documented casts remain where the generator omits nullability or returns `Json`.

## RLS And Security Notes

- Public-schema tables should have RLS enabled.
- Authorization data comes from `auth.jwt() -> 'app_metadata' ->> 'role'`.
- Do not use user-editable metadata for authorization decisions.
- The app's business operations go through Nuxt server services and capability checks.
- RLS remains a safety net for direct authenticated access.
- Retained tenant row policies resolve identity through `auth.uid()` and an active
  `tenant_user_links` row; roommate branches additionally require current housing. A row policy
  does not grant table privileges. Raw tenant/request SELECT has already been revoked, and the
  prepared portal privacy migration also removes table and legacy column SELECT grants on
  `contracts`, `contract_occupants` and `invoices` from public/anon/authenticated roles.
- Scoped operator and tenant application reads use authorized server services and retain
  service-role grants. The prepared privacy migration also revokes direct browser-role
  support-request INSERT/UPDATE/DELETE, including legacy column writes. RLS stays enabled.

The new privacy migration has read-only catalog verification in
`supabase/verification/tenant_portal_private_reads.sql`. Public-response verification in
`supabase/verification/tenant_support_public_response.sql` creates fictional fixture rows in a
rolled-back transaction and injects audit failure through the existing immediate actor FK, without
installing a trigger on the live audit table. Run complete scripts as `postgres` with an existing
Auth actor and local lock/statement limits. The user explicitly authorized the existing production
Supabase baseline for this portal rollout on 2026-11-30; first inspect
`supabase/verification/tenant_portal_production_preflight.sql` in that exact project. Apply reviewed SQL,
verify actual grants/RPC signatures and regenerate cloud types before the matching application release.
Source checks do not prove cloud state; see the [active portal record](../changes/tenant-portal-production/index.md).

## Changing The Schema

When changing schema:

1. Check current migrations and the target table shape first.
2. Prepare reviewable SQL, including data impact, verification queries, and rollback notes.
3. Apply the SQL manually in Supabase Dashboard SQL Editor. Do not rely on `supabase db push`.
4. Regenerate `app/types/database.types.ts` from the configured Supabase cloud project after
   applying schema changes.
5. Update mappers, validators, API docs, and tests in the same change.

Do not invent migration timestamps manually when using the Supabase CLI workflow. Use the CLI
migration command for new migration files. Generating or applying schema changes must follow the
manual Dashboard change-control requirement above and does not require a local Postgres container.

For the incidental-charge migration, local Supabase CLI/runtime is not available in this repository checkout. Apply the migration in the configured cloud project, run Supabase database advisors, and then run the documented cloud type-generation command; do not hand-edit `app/types/database.types.ts` before that step.

## Tenant identity hardening

Tenant identity normalization and globally unique phone/non-null ID indexes are defined in the [identity hardening change](../history/2026-11-09-harden-tenant-identity-data/index.md). Apply the independent conflict-budget migration before deploying services that call its peek/record RPCs; then run the read-only duplicate preflight before the guarded identity migration. Both RPCs remain service-role-only. Regenerate database types after cloud rollout rather than hand-editing the generated file. Source verification does not establish production deployment.
