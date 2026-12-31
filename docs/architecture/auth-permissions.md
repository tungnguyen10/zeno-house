---
type: Architecture Reference
title: "auth-permissions"
status: stable
tags: [engineering, reference]
---

# Auth And Permissions

Zeno House uses Supabase Auth for sessions and role claims. Application authorization is capability-based at the service layer.

## Client Auth

Client auth state is centralized in `app/stores/auth.ts`.

The store exposes:

- `user`
- `isAuthenticated`
- `role`
- `isAdmin`, `isOwner`, `isManager`, `isTenant`
- `canManageUsers`, `canCreateOwner`, `canManage`
- `can(capability)` - capability-accurate UI gate backed by the shared capability map

Roles come from `user.app_metadata.role`.

An authenticated identity may temporarily have no role. This is the pending-account state, not
a fifth role: every capability check continues to deny by default until an admin assigns a role
and scope. Email signup and previously unprovisioned Google identities enter this state; accounts
created by the existing provisioning services already carry a role and skip the queue.

UI action controls (create/edit/delete, bulk selection, billing close/unissue, etc.) are
gated with `authStore.can('<capability>')` rather than a coarse `isAdmin` flag, so owner and
manager see exactly the controls their capabilities allow. `authStore.can` reads the shared
capability map in `app/utils/constants/permissions.ts` (`hasCapability`). This drives
visibility only; the server remains the authoritative gate.

Supported roles:

- `admin` - global, unscoped access to every building.
- `owner` - full operational access, scoped to assigned buildings.
- `manager` - operational read/write, scoped to assigned buildings, no destructive or admin actions.
- `tenant` - isolated tenant-portal access, scoped to the tenant record linked to the authenticated user.

Tenant capabilities use a separate `tenant.*` namespace (profile, contract, invoices,
documents, and requests). They intentionally share no internal capability strings.

Internal building scope is resolved from `user_building_assignments`. `admin` is unscoped
(`getAssignedBuildingIds` returns `null`); `owner` and `manager` are limited to their
assigned building ids.

Building visibility is a second, narrower scope layered on top of that. `getVisibleBuildingIds`
subtracts buildings flagged `is_hidden` and is used only by browsable lists and aggregates;
`getAssignedBuildingIds` and `assertBuildingScope` stay blind to it, which is what keeps a direct
link to a record inside a hidden building working. Account and permission administration
(manager assignments, internal user management, the tenant-account list) deliberately keeps the
assignment scope so hiding never removes an operator's ability to administer an account. Only
`admin` holds `buildings.visibility.manage`, so an owner can update a building but cannot hide it.
The tenant portal is never filtered by visibility.

## Route Guards

Global authenticated route guard:

- `app/middleware/auth.global.ts`

It keeps `/login`, `/register`, `/forgot-password`, `/auth/callback`, and
`/auth/reset-password` public, checks `useSupabaseUser()`, and falls back to
`auth.getSession()` to cover the timing gap after sign-in. Once a user is resolved, it enforces
the client namespace matrix: missing-role sessions are locked to `/auth/pending`, `tenant` is
locked to `/portal`, and internal roles are locked to `/dashboard`. Building scope remains a
service-layer concern and is never evaluated in route middleware.

Tenant accounts with server-owned `app_metadata.tenant_onboarding = password_required` are instead
locked to `/auth/complete-account`. The namespace middleware denies `/api/tenant/**` until that
password is changed; `POST /api/auth/tenant-onboarding/password` clears the state. Legacy
`email_required` and `google_required` values are ignored. This guard is server-side as well as
client-side, so changing the browser URL cannot bypass setup.

Authenticated app pages use two namespaces:

- `/dashboard/**` for `admin`, `owner`, and `manager` operations.
- `/portal/**` for the `tenant` experience.
- `/auth/pending` for an authenticated identity awaiting or denied access; it is outside both
  application namespaces and cannot render either application shell.

`app/utils/auth-redirect.ts` is the single landing-route decision. Legacy top-level operational
paths are redirected to their `/dashboard` equivalents by `app/middleware/legacy-dashboard.global.ts`.

Guest-only login redirect:

- `app/middleware/guest.ts`

It redirects authenticated users away from login through `getRedirectByRole`.

## Server Auth

Server middleware:

- `server/middleware/01.auth.ts`
- `server/middleware/02.namespace.ts`

It runs for `/api/**`, reads Supabase JWT claims, normalizes `sub` into `user.id`, and stores the result on `event.context.user`.
The namespace middleware classifies `/api/tenant/**` as `tenant`, `/api/auth/**` as auth lifecycle,
and other `/api/**` routes as `internal`. Auth lifecycle routes accept any authenticated JWT but
still call `requireAuth`; this is the only server namespace available to a missing-role session.
It actively rejects tenant JWTs on internal APIs and internal-role JWTs on tenant
APIs. Both mismatch directions use the same not-found response so the guard does not reveal
whether a route or resource exists. Unauthenticated requests continue to the endpoint's normal
auth check. Tenant API requests additionally read the authoritative Auth identity for the current
request and require a non-deleted account whose live role is still `tenant`; a stale access token
cannot retain business-data access after the role or account is removed.

API handlers can also call:

- `server/utils/auth.ts` -> `requireAuth(event)`

For both namespaces, reads may reuse a passed account check for up to 15 seconds per server instance
(`server/utils/validated-accounts.ts`). Every write re-reads the Auth account, and deleting a user drops the
remembered check on the instance that handled it. Supabase Auth ends the user's sessions on both hard and soft delete.

`requireAuth` reuses `event.context.user` from middleware and only verifies claims itself when middleware context is absent. It throws `UNAUTHENTICATED` when claims are missing. Building, tenant-housing, tenant-link, and Auth-account lookups are memoized only for the lifetime of the current request; no identity or authorization result is cached across users or requests.

## Capability Checks

Capabilities live in `server/utils/permissions.ts`. `can(user, capability)` is the single
source of truth; prefer it over direct role checks in business code.

The role-to-capability map is defined once in `app/utils/constants/permissions.ts`
(`ROLE_CAPABILITIES`, `OWNER_CAPABILITIES`, `hasCapability`) and shared by both sides: the
server `can()` and the client `authStore.can()` consume the same map, so UI visibility and
server authorization never drift.

Admin has full operational access plus global user management:

- every owner capability (see below)
- `users.manage.global`
- `users.create.owner`
- `users.approve.pending` (admin-only; owner and manager never receive it)

## Pending Account Approval

`GET /api/auth/access-request/me` exposes only the current JWT subject's request. The pending page
polls it only while the tab is visible, refreshes the Supabase session after approval, and then
uses `getRedirectByRole`. Rejected requests retain the reason and auth identity but remain terminal
in v1.

Admin decisions go through the access-request service. Owner/manager approval requires one or more
valid building assignments; tenant approval requires an existing tenant with no account link;
admin cannot be granted through this workflow. The service conditionally claims `pending` as
`processing`, tags that claim and every scope grant with the same unguessable token, writes scope
first, and updates `app_metadata.role` last. Finalization is fenced by the token. An Auth error
preserves the processing request and its exact grants because a timed-out write may still commit;
repeating the same decision fills missing scope and retries or finalizes idempotently. A role-less
request is never time-reclaimed. Creation, approval, and rejection emit secret-free audit actions.
The idempotent creation event is attributed to the requesting Auth subject, not the admin who
happens to view the queue first.

Access-request creation uses a deferred constraint trigger because Supabase Admin Auth inserts
`auth.users` before applying custom `app_metadata` in the same transaction. At transaction end the
trigger reads the current Auth row and skips users with a valid application role. The corrective
migration removes only pristine pending rows for role-bearing users and records
`user.access_request.reconciled` with an explicit system actor before deletion.

Owner has full operational access, but limited to assigned buildings:

- buildings/rooms/tenants/contracts CRUD
- meter readings read/write
- building services read/write
- contract services read/write
- billing read/write/corrections/close
- dashboard read
- scoped user management (`users.manage.scoped`, `users.create.manager`)

Owner does not have global user management (`users.manage.global`, `users.create.owner`) and
cannot change building visibility (`buildings.visibility.manage`).

Manager has operational read/write access but no destructive or admin actions:

- read buildings, rooms, tenants, contracts
- update rooms
- read/write meter readings
- read/write building and contract services
- billing read/write/corrections
- dashboard read

Manager does not have:

- entity create/update/delete across domains
- `billing.close`
- `billing.unissue`
- any user management

## Data Access Model

Authorization is authoritative at the service layer, with RLS as a direct-access safety net:

- Services own every business rule: they call `can(user, capability)` and, for scoped
  roles, `assertBuildingScope(event, user, buildingId, mode)` /
  `getAssignedBuildingIds(event, user)` before reading or writing.
- Repositories query/persist only. They use the Supabase service-role client via
  `server/utils/db.ts` (`db(event)`), which bypasses RLS. Repositories never decide access.
- RLS stays enabled as a deny-by-default safety net. It is not the primary access-control
  mechanism and is not relied on for per-role scoping.

Internal building scope and tenant self-scope are separate mechanisms:

- `admin`, `owner`, and `manager` use `user_building_assignments` through
  `getAssignedBuildingIds` / `assertBuildingScope`. Browsable lists and aggregates additionally
  narrow through `getVisibleBuildingIds`, which drops hidden buildings; detail and write paths
  deliberately do not.
- `tenant` uses the active one-to-one `tenant_user_links` row through `resolveTenantId`.
  Missing or disabled links resolve to the same not-found response. Client-supplied tenant ids
  are never used to establish tenant identity. Shared housing scope is then resolved from a
  current primary contract or active `contract_occupants` membership.
- Retained tenant RLS policies resolve identity through the active link, but do not authorize raw
  browser reads once table grants are revoked. Roommates receive only safe shared contract/invoice
  DTOs through services, never the primary tenant profile or full official contract documents.
  Primary tenants retain invoice history by `tenant_id`; official document downloads additionally
  require the current active primary contract.

Tenant account revocation is disable-first and reports its physical Auth outcome. A hard delete is
attempted first. If retained history still references the Auth user, the repository uses
irreversible Auth soft deletion and removes the portal link explicitly. Admin-only orphan
reconciliation applies the same rule to tenant-role identities without a link.

This is safe because browser code never queries business tables directly; all business data
flows through `server/api/**` -> service -> repository. The client only uses Supabase for
auth. Because RLS is bypassed by the service-role client, every access decision MUST be made
in a service before the repository runs.

The prepared `20261127090000_tenant_portal_private_reads.sql` migration closes raw table/column
SELECT on contracts, occupants and invoices for public/anon/authenticated roles and direct
support-request writes, retaining service-role access and RLS. It complements earlier profile and
request SELECT revocations. The portal privacy middleware sends `private, no-store, max-age=0` for
portal HTML and tenant API responses, including errors. Actor-keyed Nuxt data, synchronous session
clearing and guarded in-flight responses prevent private client state crossing accounts.

Support public replies require visible-building/full tenant access plus `tenants.update`, with
expected status and `updated_at` enforced by the service-role-only atomic RPC. A public reply or
resolved status never approves identity changes or records payment. Both new migrations, cloud
type generation and live permission/device checks remain separate release gates in the
[active portal change](../changes/tenant-portal-production/index.md).

## Internal Tenant Authorization

`server/services/tenants/authorization.ts` owns tenant profile, identity-document, mutation,
and Portal-account scope. Capabilities are checked first (403), including for admin. Missing
or inaccessible tenants share 404; a basic-access mutation or account request receives 403.
Identifiers resolve to the canonical tenant ID before repository, storage, Auth, and audit calls.

| Tenant relationship | Admin | Assigned owner/manager |
| --- | --- | --- |
| Every active building is assigned | full | full |
| Active buildings include an unassigned building | full | basic when any current or historical building is assigned; otherwise none |
| Never had a contract | full | full only for the actor recorded by `TENANT_CREATED`; otherwise none |
| Contract history, no active relationship | full | basic when a historical building is assigned; otherwise none |

Active relationships are active primary contracts plus occupant rows with null `move_out_date`;
this authorization rule adds no date checks. History includes primary and occupant relationships.
Creator custody ends permanently once any contract history exists. No `tenants.created_by`
column or client-supplied building fallback establishes custody or delete permission.

Basic get/list DTOs contain exactly `id`, `code`, `fullName`, `phone`, `status`, and
`accessLevel: 'basic'`. They contain no identity/contact extras, timestamps, assignment, image
paths/URLs, or Portal state. Full get/list DTOs carry `accessLevel: 'full'`. Email and identity
number search matches require full access; basic search only matches name, phone, or code.
Default owner lists exclude historical-only tenants, while a scoped building-history lookup can
return their basic profiles. Contract picker behavior remains separate and unchanged.

Every mutation and Portal account action requires full access plus its existing capability.
Account lists and provisioning choices exclude basic tenants. Profile XLSX candidates require
full access; export rechecks every selected ID before reading sensitive profile rows or building
the workbook. Assignment to one of several active buildings does not grant full access.

Deletes derive all relevant buildings on the server and require `canDeleteMasterData` for each.
Never-contracted creator custody still requires the role capability. Bulk deduplicates IDs,
classifies missing/none as `not_found` and basic as `forbidden`, and sends only full contexts to
`bulk_tenant_status_action`. The service-role-only RPC locks tenants and checks the exact active
building snapshot before archive/activate, returning `conflict` on changes. Only successes are
audited with server-owned building context. Generic master-data bulk behavior is unchanged.

### Tenant Authorization Rollout

Apply `supabase/migrations/20261105032920_tenant_scoped_bulk_status.sql` through the configured
Supabase Dashboard SQL Editor before enabling this service deployment. Run
`supabase/verification/tenant_scoped_bulk_status.sql` on staging; its labelled probes use
`BEGIN`/`ROLLBACK` and cover execute grants, matching/conflicting scope, missing and already-target
rows, primary/open-occupant unions, and empty snapshots. Review Supabase security advisors and
regenerate `app/types/database.types.ts` from the cloud schema; never hand-edit generated types.
The repository temporarily isolates pre-generation RPC typing at its repository boundary.

Static SQL and mocked service/UI tests do not prove deployed grants, live locking/race behavior,
or staging data compatibility. Dashboard application, rollback probes, advisors, cloud type
regeneration, and authenticated staging access checks remain external rollout steps until their
actual execution is recorded. Visual fixture screenshots verify affected component composition;
mounted page tests verify access gating. They do not replace authenticated staging end-to-end checks.

## Master-Data Deletes

Deleting master data (rooms, tenants, contracts, contract services) is gated by
`canDeleteMasterData(event, user, buildingId)`:

- `admin` may always delete.
- `owner` may always delete within their assigned building scope. They own the building, so
  the per-assignment `can_delete_master_data` flag does not apply to them.
- `manager` may delete only when their assignment for that building has
  `can_delete_master_data = true` (an explicit per-manager grant from the owner/admin).

## Scoped User Management

Owners manage `manager` users only. A manager is visible to and manageable by an owner when
either condition holds:

- the manager has a building assignment inside the owner's scope, or
- the manager's `app_metadata.created_by` equals the owner's id (the owner created them).

Creator identity is recorded durably in `app_metadata.created_by` at creation, in addition to
`user_building_assignments.created_by` and the `user.created` audit event. Owners may create a
manager without any building assignment; such a manager stays visible via `created_by` and can
be assigned buildings later.

Managers created before creator tracking existed have a null `created_by`. Migration
`supabase/migrations/20260703000000_backfill_user_created_by.sql` backfills it from the earliest
`user.created` audit event. Accounts predating `user` audit support have no trail and remain
visible to their owner only through building assignments.

## Billing Permissions

| Capability | Role | Used for |
| --- | --- | --- |
| `billing.read` | admin, owner, manager | Periods, overview, drafts, grid, invoices, payments, audit, export. |
| `billing.write` | admin, owner, manager | Readings, utility overrides, issue, payments, bulk payments, adjustment, void, reissue. |
| `billing.corrections` | admin, owner, manager | Corrective billing adjustments. |
| `billing.close` | admin, owner | Close a fully collected issued/collecting period. |
| `billing.reopen` | admin | Reopen a closed period back to collecting with a reason. |
| `billing.unissue` | admin | Reopen issuance by voiding unpaid invoices and retaining paid ones. |
| `building-invoice-profile.read` | admin, owner, manager | View current building receiving instructions and signed image previews in building scope. |
| `building-invoice-profile.write` | admin, owner | Create or update receiving instructions and private QR/logo assets in building scope. |
| `invoice-email-settings.read` | admin, owner, manager | View automatic invoice-email state in building scope. |
| `invoice-email-settings.write` | admin, owner | Enable or disable future automatic invoice emails in building scope. |

For scoped roles (owner, manager) every billing capability is additionally constrained to the
period's building via `assertBuildingScope`.

Manual single/bulk email enqueue uses `billing.write`; delivery history uses `billing.read`.
Managers can send within assigned buildings but cannot change automatic-send settings. The global
feature flag is an additional server-side kill switch and never grants a capability.

AI tool exposure does not grant a capability. Read and issue planning require the same
`billing.read`/`billing.write` checks as their direct service paths; void, reissue, and paid
adjustment planning/execution additionally require `billing.corrections`. The server filters the
model-visible registry by capability and private runtime flags, then rechecks capability, building
scope, action ownership, expiry, and resource versions at direct confirmation time. Unknown and
out-of-scope invoice identifiers intentionally share the same not-found response.

## Operations Report Permissions

| Capability | Role | Used for |
| --- | --- | --- |
| `operations-report.read` | admin, owner, manager | View the monthly report. |
| `building-other-incomes.read/write` | admin, owner, manager | Read receipts or record a profit receipt in an assigned building. Any edit involving reserve allocation also requires `reserve-fund.manage`. |
| `building-other-incomes.delete` | admin, owner | Void a receipt in an open report period with a reason. |
| `operations-report.export` | admin, owner | Export the monthly report workbook. |
| `operations-report.close` | admin | Close an operations report period and refresh reserve accrual. |
| `operations-report.reopen` | admin | Reopen a closed operations report period with a reason. |
| `building-expenses.read` | admin, owner, manager | View monthly expenses and signed receipt links. |
| `building-expenses.write` | admin, owner, manager | Create/edit expenses and upload/remove receipts in scope. |
| `building-expenses.delete` | admin, owner | Soft-void expenses. |
| `building-fixed-costs.read` | admin, owner | List fixed-cost history in building settings. |
| `building-fixed-costs.write` | admin, owner | Create/end fixed-cost rows in building settings. |
| `recurring-expenses.read` | admin, owner, manager | List due/upcoming recurring reminders in assigned buildings. |
| `recurring-expenses.write` | admin, owner | Configure recurring expense templates. |
| `recurring-expenses.delete` | admin, owner | Delete recurring expense templates. |
| `prepaid-expenses.read` | admin, owner | List prepaid expenses in building settings. |
| `prepaid-expenses.write` | admin, owner | Create, update, or delete prepaid expenses. |
| `reserve-fund.read` | admin, owner | View reserve summary data in the operations report and reserve fund details. |
| `reserve-fund.manage` | admin, owner | Manage reserve rate history and create automatic accrual/deduction ledger rows. |
| `reserve-fund.refresh-accrual` | admin | Manually refresh the formula-derived monthly accrual for a building/month. |
| `shared-expenses.read` | admin, owner | View owner-scoped shared expense definitions. |
| `shared-expenses.write` | admin, owner | Create, update, or deactivate shared expenses and membership. |
| `shared-expenses.allocate` | admin, owner | Allocate shared expenses into building expenses for a period. |

Managers can enter expenses and receipts for assigned buildings and may record recurring reminders when they also have `building-expenses.write`. They cannot export operations workbooks or manage fixed costs, recurring templates, or prepaid expenses. Only admins can close/reopen operations report periods or manually refresh reserve accruals.
Managers also receive no reserve-fund or shared-expense capabilities, so both API access and UI controls are hidden from them.

## Security Rules

- Never trust UI visibility for authorization.
- Repeat capability checks in services; services are the authoritative gate.
- Enforce building scope in services for owner/manager; repositories do not scope.
- Resolve tenant identity from `tenant_user_links`; never trust a tenant id from the client.
- Keep authorization claims in `app_metadata`, not user-editable metadata.
- Do not expose service-role or secret keys to client runtime config.
- Never query business tables from browser code; go through `server/api/**`.
- Prefer capability checks over direct role checks in business code.

## Tenant identity conflict disclosure

The shared tenant conflict service resolves full/basic/none access for matched tenants. Only entirely full-access matches expose field errors and an existing tenant ID. Mixed-scope and portal conflicts use a single generic response; identity checks consult a per-user persistent conflict budget first. See the [identity hardening design](../history/2026-11-09-harden-tenant-identity-data/design.md) for the exact response and import contracts.

## Restricted portal contact edits

Portal PATCH permits exactly four contact fields with strict mixed-payload rejection. Internal notes are omitted at SELECT/mapper/DTO boundaries and raw tenant/request SELECT grants are revoked. Canonical tenant image mutations are denied at handler/service/Storage policy boundaries; private correction attachments remain separate. Operator request reads/status writes require visible-building and full tenant access before private text/signing. The legacy direct-manager occupancy SELECT edge is removed to break the contracts/occupants policy cycle; staff server-owned reads remain unchanged. [Implementation and verification](../history/2026-11-10-restrict-tenant-portal-profile-edits/index.md).
