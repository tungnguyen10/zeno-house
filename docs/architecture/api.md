---
type: Architecture Reference
title: "api"
status: stable
tags: [engineering, reference]
---

# API Reference

All business APIs live under `server/api/**`. The generated route inventory and its pagination/cache/performance contract live in [`docs/api-inventory.md`](../api-inventory.md). Regenerate it with `node scripts/generate-api-inventory.mjs` whenever handlers change.

## API Shape

Handlers should:

1. Require auth for business data.
2. Validate query/body/params with Zod where input exists.
3. Call a service.
4. Return the standard envelope.

Shared helpers in `server/utils/` remove per-handler boilerplate (all auto-imported):

- `parseBody(event, schema, message?)` / `parseQuery(event, schema, message?)` validate and return typed data, throwing `VALIDATION_ERROR` with `error.flatten()` as `details` on failure.
- `paginated(items, { total, page, limit })` builds the `{ data, meta: { total, page, limit, totalPages } }` envelope.
- `throwForbidden` / `throwNotFound` / `throwValidationError` / `throwConflict(message, details?)` / `throwDbError(error, context)` raise standardized error envelopes.

```ts
type ApiSuccess<T> = { data: T; meta?: Record<string, unknown> }
type ApiError = { error: { code: string; message: string; details?: unknown } }
```

Business flow:

```text
server/api/*
  -> server/services/*
  -> server/repositories/*
  -> Supabase
```

Initial SSR reads use `useFetch` so Nuxt payload hydration prevents a duplicate browser request. Imperative reads and mutations use the shared `apiFetch` wrapper, which supplies a 15-second timeout, an `x-request-id`, no automatic retry, explicit in-flight dedupe keys, and superseded-request cancellation through `createLatestApiRequest`.

High-fan-out workspaces use authenticated bootstrap endpoints: `/api/tenant/bootstrap`, `/api/buildings/[id]/settings-bootstrap`, and `/api/billing/workspace/bootstrap`. Their clients use stable Nuxt data keys so one SSR response is reused during hydration. Portal keys additionally include the Auth account identity and are cleared when that identity changes. The billing bootstrap is an idempotent POST because opening a missing period is part of the existing workspace contract.

Every API response includes `x-request-id` and `Server-Timing`. Timing is split across auth, namespace, database, Storage, and other Supabase calls. Slow GET requests above 500 ms and mutations above 1 second emit structured diagnostics containing route, status, duration, response bytes, round trips, Vercel region, and cold-start state.

## Internal AI Agent API Contract

The AI routes follow the same authenticated API → service → repository boundary. The chat response is typed SSE rather than the standard JSON success envelope. Conversation/action endpoints use `{ data, meta? }`.

The current runtime exposes scoped context, meter status, billing overview/draft reads, and planning tools for period opening, meter import/correction, and utility overrides. Direct-confirmed executors are registered only for those implemented mutations. Server-owned action plans, deterministic stored-message parsing, atomic domain/audit RPCs, optimistic versions, structured errors, retention, streaming, and telemetry contracts are documented in [`docs/architecture/ai-agent.md`](./ai-agent.md).

## Dashboard

| Method | Path |
| --- | --- |
| GET | `/api/dashboard/summary` |

## Buildings

| Method | Path |
| --- | --- |
| GET | `/api/buildings` |
| POST | `/api/buildings` |
| GET | `/api/buildings/[id]` |
| PATCH | `/api/buildings/[id]` |
| DELETE | `/api/buildings/[id]` |
| POST | `/api/buildings/bulk` |
| GET | `/api/buildings/[id]/rooms/[room]` |
| GET | `/api/buildings/[id]/invoice-profile` |
| PUT | `/api/buildings/[id]/invoice-profile` |
| GET | `/api/buildings/[id]/invoice-email-settings` |
| PUT | `/api/buildings/[id]/invoice-email-settings` |

Invoice-profile updates use `multipart/form-data`. The initial save requires complete bank fields and `qr_image`; later saves preserve omitted images and accept `remove_logo=true`. Images are JPEG, PNG, or WebP up to 5 MB. Responses contain short-lived signed URLs and never private Storage paths.

## Rooms

| Method | Path |
| --- | --- |
| GET | `/api/rooms` |
| POST | `/api/rooms` |
| GET | `/api/rooms/[id]` |
| PATCH | `/api/rooms/[id]` |
| DELETE | `/api/rooms/[id]` |
| POST | `/api/rooms/bulk` |

## Tenants

| Method | Path |
| --- | --- |
| GET | `/api/tenants` |
| POST | `/api/tenants` |
| GET | `/api/tenants/[id]` |
| PATCH | `/api/tenants/[id]` |
| DELETE | `/api/tenants/[id]` |
| POST | `/api/tenants/bulk` |
| GET | `/api/tenants/export-candidates` |
| POST | `/api/tenants/export` |

## Tenant Portal

Tenant portal handlers resolve the authenticated user's active `tenant_user_links` row and never
accept a tenant id from the client. Document uploads use multipart field `document`, accept JPEG,
PNG, WebP, or PDF files up to 5 MB, and return five-minute signed URLs from a private bucket.
Identity-image GET reads the existing private `tenant-id-images` front/back slots. Tenant POST and
DELETE return 403 before multipart parsing or Storage mutation; canonical image changes remain
operator-controlled. The tenant sends correction evidence through a private support request.
Support requests accept JSON title/description when no file is present, or multipart fields `title`,
`description`, and optional `attachment`. Attachments reuse the private `tenant-documents` bucket;
the server derives tenant/building/contract context and returns five-minute signed URLs.
Tenant profile PATCH accepts a strict nonempty object containing only `phone`, `occupation`,
`emergency_contact_name`, and `emergency_contact_phone`; unknown/mixed keys reject the whole request.
Legal identity fields and email remain management-controlled. Invoice pagination uses `page` and
`page_size` (default 20, maximum 100), exact scoped metadata, and append/reset/retry behavior.
Bootstrap's separate `financialSummary` scans complete payable scope instead of aggregating the
first page. Scoped invoice detail adds safe non-deleted payment history and available immutable
meter-reading snapshots; neither read authorizes tenant payment confirmation.

Request list pagination uses `page` and `limit` (default 20, maximum 50); detail renews attachment
access and returns the full text and current public staff reply. An unavailable attachment does
not hide the request. Operator PATCH at `/api/tenant-support-requests/[id]` requires full access,
`status`, `expected_status`, `expected_updated_at`, and optional `public_response`; the versioned
service-role RPC commits reply/status/audit atomically. No support operation modifies billing or
canonical identity.

Official contract-document list/download is restricted to the current active primary tenant and
issued/signed rows. The list contains safe metadata; each download reauthorizes before returning a
60-second signed URL. Roommates get an empty list and not-found on direct download. Portal HTML
and all tenant API responses, including errors, carry `private, no-store, max-age=0`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/tenant/bootstrap` | Safe shared bootstrap plus complete-scope financial summary |
| GET / PATCH | `/api/tenant/me` | Own profile / four-field contact update |
| POST | `/api/tenant/password` | Verified password change |
| GET | `/api/tenant/contract` | Current primary or roommate terms summary |
| GET | `/api/tenant/room-members` | Current room roster: names, role, move-in date; no contact or identity data |
| GET | `/api/tenant/invoices` | Exact scoped pagination |
| GET | `/api/tenant/invoices/[id]` | Charges, safe payments and issued meter snapshots |
| GET | `/api/tenant/contract-documents` | Current-primary issued/signed metadata |
| GET | `/api/tenant/contract-documents/[id]/download` | Reauthorized short-lived download |
| GET / POST | `/api/tenant/documents` | Personal document list/upload |
| DELETE | `/api/tenant/documents/[id]` | Own personal document removal |
| GET | `/api/tenant/id-images` | Own read-only canonical previews |
| POST / DELETE | `/api/tenant/id-images/[side]` | Forbidden compatibility endpoints |
| GET / POST | `/api/tenant/requests` | Paged personal timeline / active-housing submission |
| GET | `/api/tenant/requests/[id]` | Full self-scoped request detail |

See [tenant portal requirements](../capabilities/tenant-portal-api.md),
[support requirements](../capabilities/tenant-support-requests.md), and the
[active release record](../changes/tenant-portal-production/index.md). New privacy/public-response
migrations and cloud type generation must be verified before deploying the matching application.

## Tenant Account Administration

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/tenant-accounts` | admin or scoped owner |
| GET | `/api/tenant-accounts/orphans` | admin only |
| DELETE | `/api/tenant-accounts/orphans/[id]` | admin only |
| GET | `/api/tenants/[id]/account` | admin or scoped owner |
| POST | `/api/tenants/[id]/account` | admin or scoped owner |
| PATCH | `/api/tenants/[id]/account` | admin or scoped owner |
| DELETE | `/api/tenants/[id]/account` | admin or scoped owner |
| POST | `/api/tenants/[id]/account/reset-password` | admin or scoped owner |

Account deletion returns `{ data: { outcome: 'deleted' | 'deactivated' } }`. `deleted` means the
Auth identity was physically removed; `deactivated` means access and the portal link were removed
but the Auth row was retained by irreversible soft deletion for historical referential integrity.

## Contracts

| Method | Path |
| --- | --- |
| GET | `/api/contracts` |
| POST | `/api/contracts` |
| GET | `/api/contracts/[id]` |
| PATCH | `/api/contracts/[id]` |
| DELETE | `/api/contracts/[id]` |
| POST | `/api/contracts/bulk` |
| GET | `/api/contracts/[id]/occupants` |
| POST | `/api/contracts/[id]/occupants` |
| GET | `/api/contracts/[id]/payments` |
| POST | `/api/contracts/[id]/payments` |
| GET | `/api/contracts/[id]/renewals` |
| POST | `/api/contracts/[id]/renew` |
| GET | `/api/contracts/[id]/amendments` |
| POST | `/api/contracts/[id]/amendments` |
| PATCH | `/api/contracts/[id]/amendments/[amendmentId]` |
| DELETE | `/api/contracts/[id]/amendments/[amendmentId]` |
| POST | `/api/contracts/[id]/amendments/[amendmentId]/publish` |
| POST | `/api/contracts/[id]/amendments/[amendmentId]/cancel` |
| POST | `/api/internal/contracts/amendments/apply-due` |

Amendment draft update/delete, publish, and cancel use `expected_updated_at`. Publish and cancel are
atomic database lifecycle operations. The apply-due endpoint is private, requires
`x-contract-amendments-secret`, and reads `NUXT_CONTRACT_AMENDMENTS_APPLY_SECRET`; it is not a
browser API. Portal bootstrap returns `contractAmendments` from server-derived housing role and
never accepts a tenant identifier.

## Service Catalog And Services

| Method | Path |
| --- | --- |
| GET | `/api/service-catalog` |
| POST | `/api/service-catalog` |
| GET | `/api/building-services` |
| POST | `/api/building-services` |
| PATCH | `/api/building-services/[id]` |
| DELETE | `/api/building-services/[id]` |
| GET | `/api/contract-services` |
| GET | `/api/contract-services/by-building` |
| PATCH | `/api/contract-services/[id]` |
| DELETE | `/api/contract-services/[id]` |
| POST | `/api/contract-services/sync` |

## Meter Readings

| Method | Path |
| --- | --- |
| GET | `/api/meter-readings` |
| POST | `/api/meter-readings` |
| PATCH | `/api/meter-readings/[id]` |
| GET | `/api/meter-readings/bulk` |
| POST | `/api/meter-readings/bulk` |
| GET | `/api/meter-readings/latest` |

## Billing And Invoices

| Method | Path |
| --- | --- |
| GET | `/api/billing/periods` |
| POST | `/api/billing/periods` |
| POST | `/api/billing/periods/[id]/issue-preview` |
| POST | `/api/billing/periods/[id]/issue` |
| GET | `/api/billing/periods/[id]/incidental-charges` |
| POST | `/api/billing/periods/[id]/incidental-charges` |
| PATCH | `/api/billing/periods/[id]/incidental-charges/[chargeId]` |
| DELETE | `/api/billing/periods/[id]/incidental-charges/[chargeId]` |
| GET | `/api/billing/invoices/[id]` |
| POST | `/api/billing/invoices/bulk-payments` |
| POST | `/api/billing/invoices/print-data` |
| POST | `/api/billing/invoices/printed` |
| POST | `/api/billing/invoices/email-deliveries` |
| GET | `/api/billing/invoices/[id]/email-deliveries` |
| GET | `/api/invoices` |

Billing behavior is split across services under `server/services/billing/**`. Some period, invoice, payment, audit, issue, close, and correction operations are implemented as service/RPC paths rather than one route per action. Check source before adding or documenting a route.

Bulk invoice issue is a two-request protocol. `issue-preview` accepts contract IDs and an optional `due_date_override`, then resolves a due/grace schedule per invoice from contract, building, or the system four-day fallback. It returns `calculationDate`, the override, server-rendered draft documents, exclusions, a canonical snapshot hash, and a server-owned operation ID. `issue` accepts that selection plus the returned hash and operation ID, recomputes the same date/config-aware state, rejects stale previews with `409 CONFLICT`, and passes validated server-owned draft lines with their due/grace snapshots to the atomic issue transaction. Replaying a completed operation ID returns its original invoices without modifying their schedules.

Incidental-charge create accepts `{ contract_id, label, amount, note?, operation_id }`; update and delete require `expected_updated_at`. All writes require `billing.write`, building write scope, an open period, and no non-void invoice for the target contract. CRUD writes and their billing audit events are atomic, while duplicate create retries replay by operation ID.

Invoice-email enqueue accepts one to 100 invoice UUIDs or codes and returns one result per input;
bulk requests may partially succeed. Delivery history is scoped through the invoice's building and
returns safe DTOs without private asset paths, worker leases, or idempotency keys. The Resend
webhook at `POST /api/webhooks/resend` authenticates the raw Svix body. The dispatcher endpoint at
`POST /api/internal/invoice-email/dispatch` is server-to-server only and requires
`x-invoice-email-dispatch-secret`; neither endpoint uses session authorization.

Single-invoice resend uses `POST /api/billing/invoices/[id]/email-deliveries/resend` and requires
`billing.write` plus building write scope. A previous `failed` delivery can be resent directly.
Resending an `accepted` or `delivered` delivery requires `confirm_duplicate=true` because the
recipient may receive another copy. `queued`, `processing`, `bounced`, and `complained` deliveries
are rejected. A resend creates a new linked delivery and never resets the earlier provider outcome.

## Manager Assignments And Audit

| Method | Path |
| --- | --- |
| GET | `/api/assignments` |
| POST | `/api/assignments` |
| PATCH | `/api/assignments/[id]` |
| DELETE | `/api/assignments/[id]` |
| GET | `/api/assignments/by-building/[id]` |
| GET | `/api/assignments/buildings-without-manager` |
| GET | `/api/audit` |

## Error Rules

Use standardized error codes where possible:

- `UNAUTHENTICATED`
- `FORBIDDEN`
- `NOT_FOUND`
- `VALIDATION_ERROR`
- `CONFLICT`
- `INTERNAL`

Server services should raise domain-specific conflicts rather than letting database errors leak to the UI. Repositories wrap Supabase failures with `throwDbError(error, context)`, which logs the original error server-side and returns a generic `INTERNAL` envelope — raw DB messages are never sent to the client. Client code reads error fields through `~/utils/api-error` (`getApiErrorMessage` / `getApiErrorCode` / `getApiErrorDetails`), which only trust the `data.error` envelope and fall back to a caller-provided message rather than leaking raw `FetchError` text.

## Operations Report

| Method | Path |
| --- | --- |
| GET | `/api/operations-report` |
| POST | `/api/operations-report/close` |
| POST | `/api/operations-report/reopen` |
| GET | `/api/operations-report/export` |
| GET | `/api/building-expenses` |
| POST | `/api/building-expenses` |
| PATCH | `/api/building-expenses/[id]` |
| DELETE | `/api/building-expenses/[id]` |
| POST | `/api/building-expenses/[id]/receipt` |
| DELETE | `/api/building-expenses/[id]/receipt` |
| GET | `/api/building-fixed-costs` |
| POST | `/api/building-fixed-costs` |
| PATCH | `/api/building-fixed-costs/[id]` |
| GET | `/api/recurring-expenses` |
| POST | `/api/recurring-expenses` |
| PATCH | `/api/recurring-expenses/[id]` |
| DELETE | `/api/recurring-expenses/[id]` |
| POST | `/api/recurring-expenses/[id]/record` |
| POST | `/api/recurring-expenses/[id]/dismiss` |
| GET | `/api/prepaid-expenses` |
| POST | `/api/prepaid-expenses` |
| PATCH | `/api/prepaid-expenses/[id]` |
| DELETE | `/api/prepaid-expenses/[id]` |
| GET | `/api/reserve-funds/[buildingId]` |
| POST | `/api/reserve-funds/[buildingId]/refresh-accrual` |
| GET | `/api/reserve-fund-rates` |
| POST | `/api/reserve-fund-rates` |
| PATCH | `/api/reserve-fund-rates/[id]` |
| GET | `/api/shared-expenses?period_year={year}&period_month={month}` |
| POST | `/api/shared-expenses` |
| PATCH | `/api/shared-expenses/[id]` |
| DELETE | `/api/shared-expenses/[id]` |
| POST | `/api/shared-expenses/[id]/allocate` |
| POST | `/api/internal/operations-report/auto-close` |

Operations report export requires `operations-report.export`; report close/reopen and reserve accrual refresh are admin-only. Close accepts `building_id`, `period_year`, and `period_month`; reopen also requires `reason`; reserve accrual refresh accepts only the target period and never accepts an amount. Expense receipt routes accept a private image attachment and return the expense DTO with a short-lived signed receipt URL when present. Recurring expense `record` advances the reminder and returns a prefill payload for the normal building expense form; the actual expense is still created through `/api/building-expenses`. Prepaid expenses are owner/admin configuration records and contribute monthly allocation to `/api/operations-report`.
One-off building expenses and fixed costs keep using their existing `note` fields for user-entered display labels; recurring expenses, prepaid expenses, and shared expenses use their existing `name` fields. Reserve fund routes are owner/admin for read/manage, derive balance from active transactions, and reserve rates are managed through building settings. Shared-expense routes are owner/admin only; the list requires `period_year` and `period_month`, returns period metadata plus `isAllocatedForPeriod`, and allocation materializes normal `building_expenses` rows for the selected period. The internal auto-close route requires `NUXT_OPERATIONS_REPORT_AUTO_CLOSE_SECRET` and is intended for Supabase Cron, not browser use; on the last day of the month it closes fully collected billing periods (system actor) and then the operations reports, and returns per-building `billing`/`report` results. `POST /api/billing/periods/[id]/close` returns `{ data: period, meta: { accrualStatus } }` where `accrualStatus` is `recorded`, `skipped_report_closed` or `null` (replay).
