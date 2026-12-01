---
type: Feature Guide
title: "tenant-portal"
status: stable
tags: [engineering, reference]
---

# Tenant Portal

The tenant portal supports both the person named on a contract and active roommates. Every login
still maps one-to-one to its own `tenants` row through `tenant_user_links`; account provisioning,
temporary-password onboarding, reset, disable, and revoke remain operator-controlled.

This guide describes the production-completion branch and its local regression coverage. Its
[active change record](../changes/tenant-portal-production/index.md) separately tracks database
rollout, cloud-generated types, authenticated deployed journeys and physical-device/PWA checks.

## Operator account scope

Internal account status, provisioning, enable/disable, password reset, and revoke require both
`tenant.account.provision` and full tenant access from the shared authorization service. A previous
building relationship grants only basic profile/history lookup and never reveals Portal state or
grants account control. Account lists and provisioning search choices exclude basic tenants.
Active relationships spanning an unassigned building fail closed to basic for scoped operators.
Creator custody applies only to tenants that have never had any primary or occupant contract
history, using the `TENANT_CREATED` audit. Account operations use the resolved canonical tenant ID.
The tenant's self-service `/api/tenant/**` identity and housing rules below remain unchanged.

Tenant authorization rollout uses
`supabase/migrations/20261105032920_tenant_scoped_bulk_status.sql` and
`supabase/verification/tenant_scoped_bulk_status.sql`; Dashboard execution, security advisors,
cloud type regeneration, and live staging checks remain required as detailed in
`docs/architecture/auth-permissions.md`.

## Account lifecycle

- Disabling the link blocks portal resolution immediately.
- Revocation disables the link first, attempts a hard Auth-user delete, then falls back to
  irreversible Supabase soft deletion when historical foreign keys still block physical deletion.
  The API returns the actual `deleted` or `deactivated` outcome.
- A linked tenant whose Auth identity is missing or no longer has the tenant role is reported as
  `missing_auth`. The dangling link can be removed from account settings.
- Admins can list and reconcile `orphaned` tenant-role Auth identities that have no
  `tenant_user_links` row. Owners cannot access this global identity inventory.
- Every tenant API request rechecks the live Auth identity and tenant role, in addition to the
  active link resolver.

## Housing context

The server resolves housing context for every shared read:

1. Prefer the linked tenant's current active primary contract.
2. Otherwise use an active `contract_occupants` row whose move-in date has arrived and whose
   `move_out_date` is null, provided the contract is active and within its date range.
3. Return no shared context for future, moved-out, expired, or terminated assignments.

The contract DTO includes `assignmentRole` (`primary` or `roommate`) and `primaryTenantName`.
Overview and room pages display this role so a roommate is not presented as the contract holder.
The contract summary never exposes internal `contracts.notes`. It resolves the payment due day from
the contract override first and then the building default, and returns `paymentDueDaySource` as
`contract`, `building`, or `unset` so the portal can explain inherited values.

The bootstrap payload also includes `contractAmendments`. A primary tenant receives only
`scheduled` and `applied` amendments with their public content and immutable term diff. A roommate
always receives an empty amendment list and sees only the current terms already applied to the
shared contract.

## Data boundaries

- Profile, CCCD images, and documents always belong to the linked tenant record.
- Self-service edits are limited to contact phone, occupation and emergency contact name/phone. Personal/legal identity and canonical images are read-only; correction evidence uses private support requests. Internal tenant notes are absent from the portal DTO/bootstrap.
- Primary tenants read invoices by `tenant_id`, preserving their invoice history.
- Active roommates read all invoices for the current shared `contract_id`, including invoices
  issued before their move-in date. Invoice detail uses the same server-derived scope.
- Support requests keep the sender's own `tenant_id` and personal timeline. Generic requests derive
  contract/building from active housing; explicit invoice reports derive them from an invoice that
  passes the same invoice scope, preserving the original building for moved/former tenants.
- `move_out_date`, contract termination, or contract expiry removes shared contract and invoice
  access immediately. The portal account remains available for personal profile access.

Server services own these access decisions and query through the service-role repository. RLS
remains enabled, but legacy row policies do not justify exposing raw business rows. The prepared
`20261127090000_tenant_portal_private_reads.sql` migration revokes browser-role table and column
SELECT on contracts, occupants and invoices, plus direct support-request writes. Earlier profile
and support SELECT revocations remain in place. Run the matching
`supabase/verification/tenant_portal_private_reads.sql` against the target database after applying
the migration; source checks are not proof of deployed privileges.

## Invoice balances and history

`GET /api/tenant/bootstrap` combines the safe profile, active contract, authorized amendments,
first invoice page, exact invoice metadata and a separate `financialSummary`. The summary contains
`outstandingAmount`, `outstandingCount`, `overdueAmount`, `overdueCount` and `nextInvoice` across
the complete authorized invoice scope. It does not sum only the 20 displayed rows. Repository
reads explicitly page the matching debt and fail if a batch is truncated by an upstream row cap.

Only issued/partial/overdue invoices with positive remaining balances and no void marker contribute
to debt. Part-paid invoices can contribute to overdue debt after their immutable `overdueDate`,
using Vietnam's calendar date. The next action prioritizes overdue obligations and then earlier
known due dates; absent legacy due dates remain absent. A settled newest invoice cannot conceal
an older unpaid obligation. Invoice list parameters are `page` and `page_size` (20 by default,
up to 100), and exact metadata enables loading every page.

The home chart is a separate view of **loaded** invoice history and says so in its copy. It excludes
draft/void invoices, combines valid invoices in the same month, shows at most six distinct months,
and divides the monthly average by month count. It appears only with at least two loaded months.
It is not an all-history aggregate or the source for the debt summary.

Invoice detail scopes the invoice before reading charge lines and non-deleted payments. Its safe
payment history contains amount/date/method and `cash`, `deposit` or `credit` funding source, without
staff notes or audit/settlement identifiers. This read-only ledger never lets a tenant confirm a
payment. Electricity/water lines expose available opening/closing readings and billable usage from
the issued charge metadata, with an adjustment indicator. Missing snapshot values stay null;
current readings are never substituted. Transfer instructions continue to use the immutable
invoice payment-profile snapshot and are hidden for void invoices.

Home recent cards, invoice list and detail derive overdue presentation from positive remaining debt
and the stored overdue/grace schedule. A partial invoice after grace keeps its stored status and
amounts while displaying overdue treatment. If the latest invoice is already the prioritized debt
action, home omits its duplicate recent card and heading. Optional QR/logo signing failures are
isolated in the shared display resolver, so tenant detail, internal detail and print retain immutable
bank text and valid invoice data. Authorization or invoice-data failures still fail normally.

## Room members

The room page shows who lives in the room through `/api/tenant/room-members` (primary and roommate
callers alike). The roster always leads with the contract holder, followed by active occupants
(moved in, not moved out). It exposes only a display name, role, move-in date and a self flag; no
phone, identity or tenant ids.

## Official contract documents

The room page uses `/api/tenant/contract-documents` for issued/signed document metadata on the
current primary contract. Roommates can read their shared terms but cannot list or download full
agreements containing the contracting parties' legal details. Each download rechecks the active
primary relationship, document contract/building/state and canonical storage path, then returns a
60-second signed URL. Pending/failed/voided or foreign files share the same not-found outcome.
The portal does not issue or regenerate contract documents, and this read path does not introduce
appendix issuance. See [API requirements](../capabilities/tenant-portal-api.md).
Client download handling aborts/invalidates on account change or disposal and closes its temporary
blank tab; the operation blocks PWA updates until it settles.

## Profile experience

`/portal/profile` is the tenant's complete personal dossier, with a compact current room/building
label. Contract terms remain on the room page. It presents every field already exposed by `TenantProfile`, followed by identity data,
read-only identity-image previews, documents, a security action, and logout.

The tenant edits exactly four contact fields on `/portal/profile/edit`: phone, occupation,
emergency contact name and emergency contact phone. Name, birth date, gender, permanent address,
legal identity, email, account status and tenant code remain read-only. Canonical front/back identity
images are read-only previews; their tenant POST/DELETE endpoints return 403. Corrections use
private support evidence and do not replace the original slots. Free-form personal documents remain
uploadable/deletable through their own APIs.

Personal documents open through `GET /api/tenant/documents/[id]/download`; each click rechecks
ownership and signs a fresh 300-second URL. The client does not rely on a list URL remaining valid.
List signing is isolated per file, and a stored/audited upload remains successful when optional
signing fails. Safe metadata remains visible with per-file unavailable/retry state and no extra
upload. Account-generation and disposal guards prevent late access from opening an old account's
file. No raw storage paths are returned in the document DTO.

The client normalizes optional blank contact values to `null` and sends only changed allowed fields
through `PATCH /api/tenant/me`. Mixed forbidden keys reject the whole payload. In-app navigation
with dirty values requires discard confirmation, while hard refresh and tab close use the browser
unload guard. Identity-image fetch failures display a retry state rather than an empty-profile claim.

`/portal/profile` exposes a visible `Đổi mật khẩu` action that opens
`/portal/profile/password`. The tenant supplies the current password, a new password, and
confirmation. Supabase Auth verifies the current password, keeps the successful session active, and
the server appends a credential-free `tenant.account.password_changed` audit event.

## Correction intake

The portal correction action pre-fills only a literal intent and neutral title. Private evidence does not replace canonical slots. Authorized staff receive requests in `/dashboard/tenant-support-requests`, verify full tenant/building scope before text or attachment access, manually apply any verified corrections through existing tenant controls, and track handling status atomically. See the [change and verification record](../history/2026-11-10-restrict-tenant-portal-profile-edits/index.md); source, cloud and visual gates are recorded independently.

## Request timeline and public replies

`GET /api/tenant/requests` accepts `page`/`limit` (20 by default, at most 50) and returns exact metadata.
The timeline appends older pages; `/api/tenant/requests/[id]` provides full self-scoped description,
status, latest `publicResponse`/`respondedAt` and renewed attachment access. Missing or unsignable
evidence leaves the request readable with `attachmentUnavailable`, rather than encouraging a
duplicate submission. Historical reads remain available without current housing; generic new
submissions require current primary or roommate housing and derive all context on the server.

Submissions support a single JPEG/PNG/WebP/PDF up to 5 MB, client validation, progress and guarded
in-memory drafts. Their non-idempotent POST is not automatically retried. The invoice action
`/portal/requests?intent=payment-report&invoiceId=<invoiceId>` loads safe authorized invoice context
and prefills a neutral reconciliation request. The context GET and JSON/multipart POST share invoice
scope with invoice detail; submission rechecks it. A moved/former primary tenant can report retained
invoice history without active housing. Current roommates can report only their authorized current
contract invoices, keeping their personal request ownership. The invoice determines the original
building/contract; route text and client housing never authorize that relationship. The user supplies
transfer information or evidence. A request or reply never changes invoice balance or records payment.

Generic operator intake still requires full tenant access. A valid invoice-linked request can be
handled by staff scoped to its original building with the existing action capabilities, even when
tenant-profile access is only basic/none. List/count/detail/signing and reply/status use that same
request scope. `tenantAccessLevel` preserves the separate profile boundary in the UI; this grants
no canonical identity or account control. The additive
`20261130090000_tenant_support_invoice_context.sql` migration adds the nullable FK/index and an
immutable matching invoice/contract/building trigger. It checks privacy/reply prerequisites and does
not backfill text references or reopen browser writes.

Operator writes include `status`, `expected_status`, `expected_updated_at` and optional
`public_response` (1–4,000 trimmed characters). The service-role-only RPC locks the row and commits
status, reply, timestamps and safe audit metadata together. A stale version returns 409; an identical
replay is a no-op. Reply-only edits advance the version, and omitting a reply preserves existing text.
Tenants see one current public reply, not a conversation history. The
`20261127091000_tenant_support_public_response.sql` migration adds the columns and a six-argument
RPC overload; apply it before the matching application and regenerate cloud types. It retains the
old four-argument service-role-only signature so running instances can finish status updates during
rollout. Legacy-signature cleanup is a later change after all instances have migrated.
The narrow repository type adapter is temporary, not evidence of cloud migration completion.

## Notifications inbox (V1a, in progress)

Change record: [tenant notifications](../changes/tenant-notifications/index.md). Not yet promoted
or deployed. The header bell (`PortalNotificationBell`, every width; the five tabs are unchanged)
opens `/portal/notifications` with all/unread filters, load more, empty/error/offline retry and
"mark all read". The detail page shows live invoice facts only while the invoice is still readable,
otherwise "Hóa đơn không còn khả dụng", and marks the notification read only after the detail
loaded. `layouts/tenant.vue` provides one coordinator (`providePortalNotifications`) that polls the
summary every 30 s only while signed in, visible and online; entry, focus, visibility, reconnect and
mark-read refresh immediately, coalesced with no overlapping requests. Errors keep the last count
and back off exponentially; session changes discard stale responses. A revision change refreshes
the open inbox. `invalidate()` is the entry point for service-worker messages in V1b.

**Device push (V1b, in progress).** The worker (`app/service-worker/tenant-notifications.ts`,
wired from `sw.ts` next to the unchanged `SKIP_WAITING` guard) always shows the neutral
"Zeno House — Bạn có thông báo mới" for every push, even with a focused tab, tagged per
`notificationId` and pointing at `/portal/notifications/<id>` (malformed payload → generic tag and
the inbox). It separately posts `tenant-notifications:invalidate` to open windows; the shell maps it
to `invalidate()` (hidden tabs refetch on return). A click accepts only same-origin inbox paths,
focuses an open portal tab and posts `tenant-notifications:open` so the app navigates through
`router.push` (route and unsaved-changes guards apply), otherwise opens a window.
`pushsubscriptionchange` re-PUTs the new subscription with the session cookie; 401/403 lets the
old endpoint expire. Home shows a one-time opt-in card (`PortalPushOptIn`) that requests permission
only from "Bật thông báo", hides while the install banner is visible, snoozes 14 days on "Để sau"
(localStorage timestamp only) and never shows once permission is denied; iPhone/iPad outside the
Home Screen app open the existing install guide instead. Tài khoản has "Thông báo trên thiết bị
này" (`PortalPushDeviceSetting`) with unsupported / not configured / install / denied (re-enable
guidance) / on / off states. Logout first DELETEs this device's endpoint and unsubscribes (best
effort, ≤ 2 s). `NUXT_PUBLIC_VAPID_PUBLIC_KEY` empty → push "not configured"; a rotated key makes an
already-granted device re-subscribe on the next check.

## Session privacy and PWA behavior

Portal data keys include the Auth account ID. `portal-session.client.ts` clears private async data
on identity changes; successful logout also clears it. Pagination and mutation guards invalidate
old responses, rollbacks and upload progress across account changes, including A→B→A. Profile and
document mutations abort pending requests on invalidation; an aborted response cannot succeed in
the next account's UI. Private draft state stays in memory. HTTP middleware marks portal HTML and
tenant API responses, including failures, `private, no-store, max-age=0`.

The single PWA uses explicit update prompts. The current tab reloads only after its own update
choice and a clean, online state; another tab activating a worker does not consent to reload this
one. `usePwaWorkGuard` keeps independent editor dirty/busy registrations and operation tokens through
settlement, including after disposal. Shared mutations/uploads, document access and audited portal/
dashboard editors participate; save/cancel releases only that editor. A route allowlist defers
in-place updates elsewhere and offers explicit guarded navigation to the overview. Safety is
checked before worker activation and again before reloading. Offline navigation uses
`NetworkOnly` with a non-sensitive offline shell, never cached authenticated pages or APIs. The
mounted portal labels offline information as potentially stale and attempts a guarded current-session
refresh after reconnecting or returning from another app. The helper follows current identity
generations and resets throttle/in-flight state across A→B→A. Password, payment checks and document
operations invalidate late local side effects on disposal/account change. There is no background
queue for payments or support mutations. See [PWA requirements](../capabilities/pwa-installability.md).

## Verification and release boundaries

Local regression coverage includes repository-to-service finance totals/pagination, payment and
meter DTO privacy, contract-document scope denials, request ownership/public-response concurrency,
deferred account-switch responses, privacy headers, worker cache configuration and update control.
Cloud execution of the three portal migrations, read-only privacy catalog verification and rollback-only
support reply/invoice-context fixture verification, generated database types, deployed primary/roommate journeys,
and installed iOS/Android update/offline/keyboard
checks remain pending until separately recorded in the [active verification record](../changes/tenant-portal-production/verification.md).
