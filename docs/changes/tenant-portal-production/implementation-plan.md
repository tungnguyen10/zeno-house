---
type: Implementation Plan
title: "Tenant portal production implementation plan"
status: draft
tags: [tenant, portal, implementation]
---

# Implementation plan

Updated: 2026-11-30. Review reference: `820c7b81366380bf8a8f3f19c8ca68ffb55582a2` on
`feat/tenant-portal-production-pwa`.

The follow-up source implementation is on the same feature branch, following planning commit
`53a68fa902053703c910f7726f448fc60f06b038`. Packages 1–3 and package 4's functional changes have
been implemented with focused regression coverage. Fresh rendered visual QA, cloud SQL/types,
authenticated staging and physical-device evidence remain open. This is the single execution
checklist; production completion is still open. See [verification](./verification.md) for the exact
checks, independent review findings and current environment blockers.

Production target decision, 2026-11-30: the user confirmed that the existing Supabase baseline is
production and explicitly authorized applying these migrations there. For database work, this
supersedes the earlier staging-first assumption. Identify the exact project, run the read-only
preflight, inspect prerequisites and unexpected triggers, and execute each bounded transaction as
a complete batch. Verification fixtures must roll back; existing customer rows are not test data.

Read with the [design](./design.md), [verification evidence](./verification.md),
[tenant API requirements](../../capabilities/tenant-portal-api.md),
[support requirements](../../capabilities/tenant-support-requests.md), and
[PWA requirements](../../capabilities/pwa-installability.md).

## Effort and delivery estimate

These are the original engineering estimates based on the reviewed source, not measured implementation times.
Hours include implementation, directly related regression tests and review. Package 5 covers the
combined release checks; it does not charge again for the focused tests in packages 1–4.

| Package | Priority | Engineering hours | Completion outcome |
| --- | --- | ---: | --- |
| 1. Historical invoice reconciliation | Release blocker | 9–14 | An authorized invoice report reaches the original building and can be handled there without expanding tenant-profile access. |
| 2. Documents and invoice assets | Release blocker | 8–12 | Expired or unavailable asset links do not hide successfully stored files or otherwise valid invoice details. |
| 3. Session lifecycle and PWA updates | Release blocker | 10–16 | Current-account recovery works, disposed views ignore late results, and updates respect registered dirty/busy work. |
| 4. Overdue presentation and mobile polish | Required before final QA | 3–5 | Home, list and detail agree on overdue debt, with useful empty states and verified affected mobile layouts. |
| 5. Cloud baseline, migrations and device verification | Release gate | 12–16 | The exact candidate passes integrated cloud, scope, installed-PWA and rollback checks with recorded evidence. |
| **Total** | | **42–63** | |

Allow approximately **20% contingency**, giving a rounded working budget of **51–76 engineering hours**.
For one engineer familiar with this repository, plan **7–10 working days**, assuming roughly eight
scheduled engineering hours per day, including review and verification. A source-ready review
candidate from packages 1–4 is approximately **30–47 hours / 4–6 working days**, before contingency
and the final staging/device gate. With two experienced engineers on independent backend and
frontend tracks, plan approximately **5–7 working days** including integration and final checks;
total effort does not halve.

Assumptions and limits:

- Existing dependencies and the test runner remain usable; no framework upgrade or redesign is included.
- The original estimate assumed staging access, a compatible non-production Supabase baseline,
  test accounts and one iPhone/Android device. The later explicit production-baseline authorization
  above replaces the database-environment assumption; cloud access and device availability still need checking.
- Package 5 uses the authorized existing cloud baseline. Provisioning a new isolated infrastructure
  stack, substantial schema drift, or a new release mechanism requires re-estimation.
- Routine production migration/promotion and smoke-check execution through the existing release
  procedure is included in package 5's hours. Its approval and external waiting time are excluded;
  this plan update does not perform or authorize a production deployment.
- Waiting for credentials, devices, approvals or external pipelines is elapsed time outside these hours.
- The contingency covers small regressions and retests. A new permission model, broad dashboard
  editor migration, or materially different cloud schema is a scope change, not an invisible buffer.
- No automatic bank reconciliation, historical roommate access expansion, offline write queue,
  threaded chat, native app, or whole-dashboard redesign is included.

## Execution order and parallel work

Begin package 5's environment/access and fixture preparation immediately. This prevents a finished
source branch from waiting on its first realistic test environment.

Then execute two tracks when staffing permits:

- **Backend track:** package 1, then package 2. Confirm invoice-linked authorization and additive
  migration compatibility before testing the tenant-to-operator journey.
- **Frontend track:** package 3, then package 4. Coordinate document-open busy state with package 2
  and invoice-report navigation with package 1.

Integrate both tracks before package 5's combined verification. Preserve one final candidate SHA,
record any fixes and rerun only affected focused checks before the final shared gate. Existing
production release automation remains the promotion path.

## 1. Historical invoice reconciliation — 9–14 hours

### Implemented behavior and scope

The reviewed report link passed an invoice code as text while creation resolved current housing.
That could route an invoice-A report to B after moving, prevent a former tenant's submission and
deny handling by former-building staff whose tenant-profile access was no longer full.

Introduce an explicit invoice-linked report, using the existing authorized invoice scope. Generic
requests retain current housing and full-tenant operator rules. The narrow invoice exception is
reconciled in the support capability against source/service/component tests. It does not expand
canonical tenant-profile or identity permissions; live staging evidence remains in package 5.

### Execution checklist

- [x] **1.1 Reproduce and specify:** add regression cases for A→B, no current housing, unrelated
  invoice IDs, current roommates, and staff with only basic access to the moved/former tenant.
- [x] **1.2 Prepare the association:** add nullable `support_requests.invoice_id`, an appropriate FK
  and index through an additive migration. Old/generic requests keep null; never infer links from
  historical free text. Require the privacy migration first and preserve its denial of direct browser
  support writes. Update validators, DTOs, mappers and narrow repository adapters through the standard
  layers. Migration application and cloud-generated database types remain explicitly open in 5.2;
  `database.types.ts` is not hand-edited.
- [x] **1.3 Authorize creation:** accept an invoice ID in both JSON and multipart flows; resolve the
  caller, authorize the invoice through the same scope as invoice detail, and derive contract/building
  from the invoice. Recheck on submission. Do not trust client-supplied housing or equate invoice
  primary-tenant ownership with a current roommate's personal request ownership.
- [x] **1.4 Authorize the receiving queue:** allow list/count/detail/attachment and status/reply only
  for the linked request's validated invoice/building scope and the operator's existing action
  capabilities. Keep generic-request authorization and full-profile access unchanged. Preserve atomic
  reply/status/audit handling, timestamp conflict detection and legacy RPC compatibility.
- [x] **1.5 Connect and verify source behavior:** pass a stable invoice ID, show its safe reference
  on the draft/detail, and support authorized reports without current housing. Service/component/SSR
  regressions cover authorization, navigation, draft context and safe reply DTOs. The real
  tenant-report → original-building operator reply → tenant-read journey remains in 5.4.

**Acceptance:** A→B reports for invoice A reach A; staff outside A cannot read or act. Former tenants
can report invoices they remain authorized to view. Invalid/foreign invoice IDs fail without leaking
details. Current-roommate and generic requests retain their existing boundaries. Submitting or
resolving a report does not create a payment or change the invoice balance.

**Primary surfaces:** `app/pages/portal/invoices/[id].vue`, `app/pages/portal/requests.vue`,
`app/pages/dashboard/tenant-support-requests.vue`, tenant request validators/DTOs/mappers,
`server/services/tenant-portal/requests.ts`, `operator-requests.ts`, their repositories and API tests,
and the additive SQL migration/verification.

## 2. Documents and invoice assets — 8–12 hours

### Execution checklist

- [x] **2.1 Renew access on demand:** reproduce a stale personal-document URL in automated tests;
  add an authenticated open/download endpoint that resolves the tenant and owned object by ID before
  signing a fresh URL. Use the existing official-contract download pattern. Include account/disposal
  guards and explicit open/retry states; extending the cached URL lifetime is not the fix.
- [x] **2.2 Isolate per-file failures:** return safe metadata with an unavailable-link state if signing
  one document fails. One bad file must not reject the entire list. Update the DTO and UI consistently.
- [x] **2.3 Preserve successful uploads:** separate persisted upload success from optional signed-link
  availability. A signing failure after storage success must still produce the upload audit and a
  saved-file result. Retrying access signs again instead of uploading another object. Do not claim
  full idempotency for arbitrary lost POST responses without a separate idempotency design.
- [x] **2.4 Degrade optional invoice assets:** resolve QR and logo failures independently. Preserve
  charges, recorded payments and immutable bank text when an optional signing operation fails;
  authorization and invoice-data failures must still fail normally. Review the shared resolver's
  non-portal callers and keep current building banking data out of historical snapshots.
- [x] **2.5 Verify recovery and isolation in tests:** cover expired links, foreign document IDs, account switch,
  one broken file among valid files, storage-success/signing-failure, and QR-only/logo-only/both failures.

**Acceptance:** opening a document after the old link expired obtains fresh authorized access. A
failed signer leaves a stored file visible and audited, with access retry producing no extra upload.
Broken QR/logo assets leave valid invoice numbers and snapshotted bank instructions readable.

**Primary surfaces:** portal profile/document composables and DTOs,
`server/api/tenant/documents/**`, `server/services/tenant-portal/documents.ts`, its repository,
`server/services/billing/invoice-profile-display.ts`, and tenant/shared billing display tests.

## 3. Session lifecycle and PWA update guards — 10–16 hours

### Execution checklist

- [x] **3.1 Reconnect for the current identity:** replace the refresh helper's fixed original-session
  comparison with current identity/generation tracking. Reset throttling and in-flight bookkeeping
  appropriately; discard old-account results while allowing the new account's subsequent reconnect
  and return events. Test A→B and A→B→A without relying on a full layout remount.
- [x] **3.2 Dispose password work safely:** invalidate and abort local handling on scope disposal or
  identity change. A late result must not toast, redirect or clear another view's dirty state. While a
  mutation is pending, navigation copy and behavior must not imply that discarding a draft reverses
  a password update already accepted by the server.
- [x] **3.3 Register dirty and busy state explicitly:** replace reliance on one global native-input
  latch with lifecycle-owned reactive registrations. Multiple editors must not clear each other's
  state. Track in-flight mutations to settlement/abort even if their editor closes. Recheck safety
  before activation and before reload; store no private draft values or signed URLs in this registry.
- [x] **3.4 Integrate the release surfaces:** wire portal contact/password/request/documents,
  operator support reply, dashboard profile/avatar and user editor, plus existing shared guard
  consumers. Reuse existing dirty/busy refs, including custom-select state; do not introduce local
  persistence for portal drafts. Save/cancel on the same route must release only that editor's guard.
- [x] **3.5 Bound unaudited dashboard behavior:** defer in-place updates on editable routes whose
  dirty/busy state is not reliable. Offer a clear way to save/close work and reach a verified safe
  route; do not auto-navigate or discard work. Inventory affected routes so there is no unclassified
  editor silently treated as safe merely because a DOM selector found no active form.
- [x] **3.6 Exercise races:** test select-only changes, upload outside a form, two editors, disposal
  before a late response, dirty/busy appearing during activation, external-tab activation, and two
  consecutive worker releases. Preserve one registration and explicit user activation.

**Acceptance:** account B can recover after switching from A; obsolete work cannot affect B. Update
is blocked while a registered draft/mutation is active, and becomes available after safe save/cancel.
Unaudited editors defer safely. Another tab's update never reloads the current tab unexpectedly.

**Scope boundary:** enabling immediate, fully guarded in-place updates for every dashboard editor
would add an estimated **12–24 hours** for the remaining form/mutation inventory and integration.
It is outside this estimate; conservative deferral is the release behavior for those editors.

**Primary surfaces:** `app/composables/tenant-portal/usePortalRefreshOnReturn.ts`,
`usePortalPassword.ts`, `usePortalUnsavedChanges.ts`, `app/plugins/pwa-update.client.ts`,
`app/utils/pwa/update-controller.ts`, their consumers, and composable/component/PWA tests.

## 4. Overdue presentation and mobile polish — 3–5 hours

### Execution checklist

- [x] **4.1 Align derived display:** use the existing overdue-date/grace and remaining-balance
  semantics consistently in home recent cards, invoice list and detail badges/accent/progress copy.
  A part-paid invoice after grace is visibly overdue while still showing paid and remaining amounts;
  do not change its stored financial status to achieve the display.
- [x] **4.2 Make the recent section useful:** render its header only with meaningful content or an
  intentional empty state when the latest invoice is already the prioritized debt action.
- [x] **4.3 Verify affected states in mounted component/helper tests:** cover partial after grace, partial within grace, paid, void,
  missing due date, a single unpaid invoice, and a latest paid invoice with older outstanding debt.
- [ ] **4.4 Inspect rendered changes:** apply the repository UI polish workflow at narrow scope;
  inspect 320/390-pixel and desktop layouts,
  light/dark themes, status wrapping, tap targets and long Vietnamese content.

Current blocker: the local Chromium executable is unavailable; the cloud browser could not reach
the local preview and its error page was denied by browser URL policy. No new screenshot or device
pass is claimed. The 2026-11-27 visual evidence is historical, before these follow-up changes.

**Acceptance:** the same invoice has consistent overdue meaning across the three surfaces, numbers
remain unchanged, and the home page has no stranded empty section heading or mobile overflow.

**Primary surfaces:** `app/pages/portal/index.vue`, `app/pages/portal/invoices/[id].vue`, shared portal
invoice display helpers, relevant home/detail component tests and the affected visual fixtures.

## 5. Cloud baseline, migrations and installed-device verification — 12–16 hours

### Execution checklist

- [ ] **5.1 Identify the authorized environment:** confirm the exact production Supabase project
  and database access under the user's November 30 approval, plus deploy/team access and the HTTPS
  application origin for the candidate. At review time,
  Vercel team access returned 403 and branch auto-deploy was disabled for non-main branches. Use the
  approved preview path without broadening production deployment rules. Prepare primary, roommate,
  moved/former, unrelated and disabled accounts, plus operators scoped to buildings A and B.
- [x] **5.2 Verify the database rollout (executed 2026-11-30, see verification):** run `tenant_portal_production_preflight.sql` to establish
  the actual schema/grants/trigger baseline; apply missing privacy, public-response and invoice-association
  migrations in the reviewed order to the explicitly authorized production database. Run the
  read-only grants check and the rollback-only support fixture/atomicity verification with its
  required actor and prior RPC baseline. Add invoice-association privilege/scope verification.
  Require no SQL errors, generate database types from the migrated schema, and preserve the old
  four-argument RPC during the application transition. Follow the detailed release sequence in
  [verification](./verification.md). Local lock waits are capped at 5 seconds and statements at
  30 seconds. Audit atomicity uses a fixture-only FK failure; no test trigger is installed on the
  live audit table. Run complete transactions and stop on any error or schema drift.
- [ ] **5.3 Verify the integrated candidate:** run focused tests for final fixes, then the complete
  suite/coverage command, typecheck, lint, production build, knowledge check and diff check. Open the
  feature PR against the intended integration branch so configured CI runs on the exact candidate;
  a feature push alone does not trigger the current CI. Record candidate SHA, migration versions and
  deployment URL. The existing coverage percentage covers billing services, not the whole portal.
  **Local portion passed:** 552 files / 3,652 tests, typecheck, lint (one existing warning), production
  build, knowledge validation and diff check. Published SHA/CI belong to the feature PR; no deployed
  candidate URL or schema evidence is available yet. The new entry-bundle warning and measured build
  size delta are recorded in verification, without claiming measured mobile performance.
- [ ] **5.4 Exercise real scoped journeys:** verify old A invoices while living at B, former tenants,
  primary/roommate restrictions, public replies/conflicts, expired file access and optional asset
  failures against designated test accounts on the authorized environment. Verify private/no-store headers including auth errors,
  denial of direct business-table reads/writes, and absence of tenant payloads or signed links in
  Cache Storage. Use isolated test data; no actual money transfer or mutation of customer financial
  records is required. Database fixture verification remains rollback-only.
- [ ] **5.5 Verify installed devices:** use iPhone Safari plus installed standalone PWA, Android
  Chrome plus installed standalone PWA, and desktop Chromium with two tabs. Exercise install/reopen,
  deep links, offline cold navigation, reconnect, bank-app return, two consecutive worker versions,
  dirty forms, uploads, keyboard/safe area, sheet scrolling/focus and expired downloads. Include
  tablet responsive smoke; test physical iPad separately if included in the supported-device claim.
  Record actual device/browser versions and a mobile loading/API baseline; no unmeasured performance
  score is a release claim.
- [ ] **5.6 Record evidence and release readiness:** retest affected failures, document known limits,
  reconcile verified requirement deltas and check rollback compatibility while keeping stricter
  privacy grants. Mark the candidate ready only when all required evidence passes. Production
  migration/promotion uses the existing release procedure and its required approvals; record its
  smoke check separately before calling the production release complete.

**Acceptance:** a reviewer can identify the exact tested source/deployment/schema, reproduce the
authorized tenant/operator journeys, and inspect real installed-device evidence. Missing access,
unexecuted SQL or untested device behavior leaves the corresponding gate open.

## Completion milestones

- **Source ready for review:** packages 1–4 source changes implemented, focused tests pass and the
  combined local gates are green. Unexecuted visual/cloud/device checks remain explicit; this is a
  code-review milestone, not production readiness.
- **Release candidate verified:** all package 5 cloud, SQL, permission and required device evidence
  is recorded; no release-blocking findings remain. Approval and external wait time remain separate.
- **Production release complete:** the approved candidate and required migrations are promoted
  through the existing release process, and production smoke/evidence is recorded. Passing local
  tests or pushing the feature branch alone does not satisfy this milestone.

## First implementation batch — historical completion

These checked entries describe work implemented and reviewed before the 2026-11-30 findings. They
do not close the new remediation tasks or prove any cloud deployment.

- [x] Correct invoice pagination and add complete-scope financial summary with integration regression coverage.
- [x] Add safe recorded payment history and persisted meter calculation evidence.
- [x] Correct monthly totals, cancelled invoices, debt priority and grace/no-due-date states.
- [x] Deliver mobile-first invoice/home/profile loading, errors, recovery and refresh behavior.
- [x] Add support full detail, robust attachments, guarded drafts and atomic public staff response.
- [x] Add current-primary official contract document reads with scope-denial tests.
- [x] Isolate async-data by account and clear private cache when identity changes.
- [x] Prepare direct-table privacy migration and read-only catalog verification.
- [x] Add safe PWA install/update/offline/reconnect behavior.
- [x] Run focused tests, full suite, typecheck, lint, knowledge validation and production build.
- [x] Inspect representative mobile/desktop UI and affected states.
- [x] Reconcile accepted capability/engineering documentation and retain explicit rollout evidence.

The outstanding migration and authenticated release work is consolidated into package 5 above.
