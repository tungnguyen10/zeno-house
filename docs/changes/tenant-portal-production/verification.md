---
type: Verification Record
title: "Tenant portal production verification and release"
status: draft
tags: [tenant, portal, verification, release]
---

# Verification and release

Verification date: 2026-11-27. Initial review base: `develop` at
`3d14742c2acfa3db4c2ce8bb9ada151534c634eb`. Implementation was brought forward to
`develop` at `e9180f2f0625ccfabd0ed9260d9e9a89e336f049` before the final checks.

The first source implementation batch passed its local checks. The 2026-11-30 follow-up review
identified remediation packages in the [implementation plan](./implementation-plan.md), now
implemented in source with remaining visual/cloud/device release gates recorded separately.
Local verification does not establish that a database migration, authenticated cloud test,
or production deployment happened.

## Follow-up implementation — 2026-11-30

Branch: `feat/tenant-portal-production-pwa`, following planning commit
`53a68fa902053703c910f7726f448fc60f06b038`. The checks in this section cover the follow-up source
changes committed with this record. The PR records the published candidate SHA and remote CI;
the historical November 27 and initial November 30 results below are retained as earlier evidence.

### Implemented and reviewed behavior

- Invoice reports now carry a validated stable ID through JSON/multipart submission. The shared
  invoice scope authorizes primary history or current-roommate access; the invoice supplies the
  original building/contract. Receiving staff need the original building and existing capabilities,
  while generic requests still need full tenant access. Profile/account permissions do not expand.
  Source tests cover moved/former tenants, current roommates, foreign IDs, list/count/detail/reply
  scope, safe DTOs and immutable matching SQL context. The new migration and rollback-only SQL
  verification are prepared, not executed against a cloud database.
- Personal-document opening obtains a freshly authorized 300-second URL. Per-file signing failures
  preserve list metadata, and storage-success/signing-failure preserves an audited saved upload.
  Tests cover ownership before signing, fresh retry without reupload, account/disposal races and
  blank-tab cleanup. Shared invoice QR/logo signing degrades independently; actual tenant/internal
  detail and bulk-print service paths are tested through the real shared resolver with repository
  boundaries mocked.
- Return/reconnect follows current identity generations. Password, payment checks and official/
  personal document operations invalidate obsolete local effects. PWA editor registrations are
  independent; operation tokens survive disposal until settlement. Audited custom selects, profile/
  avatar/security, user editors, support replies and AI shell work participate. Unaudited routes
  defer in-place activation and offer normal guarded navigation. Tests exercise repeated worker
  releases, external activation, late work, save/cancel and multiple concurrent editors.
- Mounted home/detail tests verify derived overdue treatment for partial debt without changing
  stored status or amounts, plus grace/paid/void/no-date states and useful recent-section rendering.
  The original source failed three new display assertions; the corrected source passes them.
- Independent cross-review found and corrected the invoice-context SSR fetch without forwarded
  cookies (deferred to mount with a stable initial skeleton), late invoice-check notifications after
  disposal/A→B→A, and late profile-document continuations clearing a new action or emitting a toast.
  Regressions reproduce these failures before the fixes. The generated-schema insert mismatch found
  by full typecheck is handled by a narrow repository adapter; generated database types are unchanged.

### Final local checks for this implementation

| Check | Result |
| --- | --- |
| `npm run test:coverage` | Passed: 552 files / 3,652 tests, 70.01 seconds on the final source. |
| `npm run typecheck` | Passed after the narrow insert-adapter fix; local Supabase URL/key remain unconfigured. |
| `npm run lint` | Passed: zero errors, one existing `AppAiDevChat.vue` `vue/no-v-html` warning. |
| `npm run build` | Passed: client, SSR, Nitro, manifest and service worker. |
| `npm run knowledge:check` | Passed: 363 concepts / 34 index files. |
| `git diff --check` | Passed for the implementation/documentation changes. |
| Generated worker/manifest inspection | Ten static precache entries, no tenant API/HTML/signed-storage entry; `/` start/scope, standalone, `vi`, 192/512/maskable icons. |

The coverage thresholds still cover the configured billing-service subset (75.65% statements,
62.24% branches, 81.07% functions, 82.03% lines), not a portal-wide coverage percentage or E2E
browser pass. The full test suite passed before and after the final profile continuation fix;
the final source added 127 tests relative to the initial November 30 review.

Build inspection found a new 500 kB warning on the eager Nuxt entry: 511.91 kB raw / 164.93 kB gzip,
compared with the largest review-build chunk at 493.64 / 157.54 kB (+18.27 kB raw, +7.39 kB gzip). Across all emitted
JS chunks, totals changed from 2,438.05 to 2,447.76 kB raw and 839.67 to 842.75 kB gzip; chunk count
changed from 287 to 285. This indicates some regrouping as well as new code. Inspection retained
lazy layouts/Workbox and found no new eager document/spreadsheet or dashboard-page dependency.
The exact attribution is limited because baseline manifests were overwritten; no mobile load-time
or Core Web Vitals improvement is claimed. Keep deployed mobile measurement in package 5.

Other non-blocking build warnings are missing local Supabase configuration, old Browserslist data,
the module-preload sourcemap warning and existing mixed static/dynamic icon imports. Generated
database types, dependency manifests and deployment/CI configuration were not changed.

### Current environment and visual limits

No fresh rendered visual pass was obtained. The scratch harness was updated with affected invoice
states and the local Vite server started, but installed Chromium/headless binaries were absent and
the system Chromium wrapper pointed to a missing executable. The cloud browser could not reach the
localhost preview; inspecting its error page was denied by browser URL policy. No alternate browser
or routing workaround was attempted. No new screenshot, mobile overflow measurement or physical
device result is claimed. Re-run narrow 320/390-pixel and desktop light/dark inspection on a working
preview, including document access/error rows, invoice badges and the update prompt.

Vercel project access returned 403 for the configured team. No callable Supabase connection or
configured database credentials were available. Feature-branch Git auto-deploy remains disabled;
no preview URL, migration application, generated cloud types, authenticated real-account journey
or installed iOS/Android run has been verified. These gates remain open in the implementation plan.

## Follow-up review — 2026-11-30

Reviewed source: `820c7b81366380bf8a8f3f19c8ca68ffb55582a2` on
`feat/tenant-portal-production-pwa`, after merging main at
`5b068f64db097b0817ec8ccb73327fb763889128`.

| Check | Result at the reviewed source |
| --- | --- |
| `npm run test:coverage` | Passed: 547 files / 3,525 tests, 74.59 seconds. Existing billing-service coverage scope only. |
| `npm run typecheck` | Passed; local Supabase URL/key configuration remained absent. |
| `npm run lint` | Passed with no errors and the existing `AppAiDevChat.vue` warning. |
| `npm run build` | Passed for client, SSR, Nitro and PWA generation. |
| `npm run knowledge:check` | Passed: 363 concepts / 34 index files. |
| `git diff --check origin/develop...HEAD` | Passed. |
| Generated service worker | Ten precache entries; no tenant API, authenticated HTML or signed-storage entries. |

Passing tests did not close gaps outside the exercised assertions. Source review identified:

1. Invoice reports use free-text references and current housing; historical reports need an explicit
   invoice association and a narrowly scoped original-building operator path.
2. Personal document links expire without renewal on open; document and invoice-asset signing
   failures can reject otherwise valid data or obscure successful uploads.
3. Return/reconnect captures the original session, password work survives scope disposal, and the
   global PWA dirty/busy heuristic misses or retains some editor states.
4. Part-paid overdue display is inconsistent in invoice detail/home, and the recent section can
   retain a heading after its duplicate invoice is hidden.
5. Cloud migration, authenticated staging and installed-device evidence remain outstanding.

The remediation tasks, acceptance criteria and estimates are maintained only in the linked plan.
No new browser or physical-device QA was performed in this follow-up; the visual evidence below
remains the 2026-11-27 fixture-harness evidence.

At review time the feature branch had no PR, CI run or commit status. CI is configured for main/develop
pushes and PRs targeting those branches. `vercel.json` enables Git deployment only for main; a
feature push does not establish a preview deployment. Vercel project access returned 403 for the
configured team, so no actual deployment state or cloud migration execution was verified.

The planning commit `53a68fa9` changed documentation only. At that point remediation and release
checkboxes remained open. Its documentation checks passed (`knowledge:check`: 363 concepts /
34 index files, plus diff check); source tests were not repeated for that documentation-only commit.
The implementation section above supersedes its source status, while release gates remain open.

## Source and regression evidence

- Finance pipeline tests exercise exact invoice pagination beyond twenty records, complete authorized
  outstanding totals, multiple repository batches, incomplete-batch rejection, primary/roommate scope,
  void exclusion, monthly aggregation, recorded payments and persisted meter snapshots.
- Scope tests deny unrelated, roommate and inactive-contract access to official contract files;
  signing requires an issued/signed record and its canonical contract/building storage path.
- Session tests cover identity-keyed reads, sign-out/cache clearing, late read/mutation responses,
  cancelled uploads and optimistic rollback without replacing a new account's data.
- Support tests cover paged history, scoped detail, attachment-signing degradation, public replies,
  stale version rejection, neutral payment-report drafts, draft navigation guards and upload aborts.
- PWA controller tests cover first install, repeated releases, waiting-worker deduplication,
  externally activated workers and explicit update actions. Component tests cover dirty-form,
  offline and in-flight mutation blocking, bottom-sheet focus/scroll behavior and refresh continuity.
- SQL source/contract tests check table and column privileges, service-role-only RPC execution,
  additive overload compatibility and the atomic status/reply/audit contract. These are static tests,
  not evidence of executing SQL against the deployed database.
- Independent finance/security, support and PWA reviews were completed. Account-change mutation races,
  worker lifecycle edge cases and legacy four-argument RPC rollout compatibility were corrected.

## Combined local checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed; local environment does not contain Supabase URL/key configuration. |
| `npm run lint` | Passed with no errors; one pre-existing `vue/no-v-html` warning in `AppAiDevChat.vue`. |
| `npm run test:coverage` | Passed: 527 files / 3,341 tests; existing billing-service coverage thresholds passed. The final run completed in 78.70 seconds. |
| `npm run build` | Passed, including client, SSR, Nitro, manifest and service-worker generation. |
| `npm run knowledge:check` | Passed: 357 concepts and 33 index files. |
| `git diff --check` | Passed for the staged implementation and evidence. |

The coverage command uses the repository's existing billing-service coverage scope and thresholds;
it must not be presented as a portal-wide percentage or a browser end-to-end test.

The generated worker has ten precache entries: the generic offline shell, six icon/favicon assets,
the web manifest and two non-sensitive Nuxt build metadata files. Inspection found no tenant API,
authenticated HTML or signed-storage entry. The generated manifest uses `/` for start/scope,
standalone display, Vietnamese language and 192/512/maskable icons. Non-blocking build warnings
include missing local Supabase configuration, old Browserslist data, a module-preload sourcemap
warning and existing mixed static/dynamic icon imports; no latency or device benchmark is claimed.

## Browser evidence

A scratch-only visual harness loaded the actual portal Vue pages, layout, components, composables,
styles and icon pipeline with synthetic API/auth fixtures. It was not added to the repository.

- Home was inspected at viewport widths 320, 375, 390, 414 and 768 CSS pixels and at desktop width.
  The measured mobile/tablet document width matched its viewport; no horizontal overflow was observed.
- Both light and dark invoice views were inspected. Navigation contrast, selected states, debt priority,
  status badges and payment instructions remained legible. Mobile tab targets measured 70 by 57 pixels
  at the 390-pixel viewport.
- Invoice detail displayed recorded payment method and persisted electricity/water readings.
  Payment refresh did not fabricate a paid state. The payment-report action opened a neutral support
  draft with the invoice reference, and preserving the draft retained the entered text.
- Support detail displayed a long description, a public staff reply, timestamps and an attachment-
  unavailable state. Bottom sheets used internal scrolling and restored focus after dismissal.
- Current-primary room UI displayed issued contract metadata and its open action. A profile read
  remained usable independently of a failed bootstrap fixture. Actual signed downloads and sign-in
  were not exercised by this fixture harness.
- Visual review found and corrected light-theme navigation contrast, inherited scroll position on
  route changes, status wrapping and toast interference with draft-confirmation controls. The final
  invoice navigation was observed at `scrollTop: 0`; the final desktop sidebar was also inspected.

This evidence establishes responsive rendering and the exercised interactions. It does not establish
installed iOS/Android behavior, real mobile keyboard behavior, production network latency, real
Supabase authorization, or service-worker installation/update on the deployed origin.

## Production database rollout — executed 2026-11-30

Target: Supabase project `zeno-house` (`alndujothmxhilmvykqs`), reported by the CLI as production, using
the user's recorded and re-confirmed authorization. Executed with `supabase db query --remote`.

- Read-only preflight at 05:02 UTC: PostgreSQL 17.6, all seven tables present with RLS, the legacy
  four-argument RPC present (service-role only, empty `search_path`), audit actor FK validated, existing
  Auth actor available, none of the three new migrations applied. Migration history ended at `20261119090000`.
- Source review confirmed `server/utils/db.ts` uses the service-role client, so revoking browser-role
  SELECT on contracts, occupants and invoices does not affect server repositories.
- Applied in order, each as one transaction with no SQL error, followed by its rollback-only
  verification: `20261127090000` (private reads, no error), `20261127091000` (marker
  `tenant_support_public_response_verified`), `20261130090000` (marker `tenant_support_invoice_context_verified`).
- Recorded the three versions in `supabase_migrations.schema_migrations` with `migration repair`.
- Regenerated `app/types/database.types.ts` from the migrated schema (CLI 3.1.0, formatted with a one-off
  `oxfmt` using `semi: false`); the diff adds only `invoice_id`, `public_response`, `responded_at`, the
  invoice FK relationships and the second RPC overload. The narrow insert and RPC adapters in
  `server/repositories/tenant-portal/requests.ts` were removed.
- After the change: `typecheck` passed; `test:coverage` 552 files / 3,659 tests passed; `lint` 0 errors
  (the existing `AppAiDevChat.vue` warning); `knowledge:check` 363 concepts / 34 indexes; `git diff --check` passed.

Not done: application deployment, authenticated scoped journeys (5.4), installed-device checks (5.5)
and rendered visual QA (4.4). The database already has the stricter grants, so the currently
deployed application must be healthy against them; confirm with a deployed smoke check.

## Release sequence

The user confirmed on 2026-11-30 that the existing Supabase baseline is production and explicitly
authorized this database rollout. This replaces the earlier staging-first environment assumption;
it does not establish that access, SQL execution or the application deployment has succeeded.

Run `supabase/verification/tenant_portal_production_preflight.sql` first, after positively identifying
the authorized project in the Dashboard. Its single read-only catalog snapshot reports table/RLS
presence, estimated row counts, grants, support columns, constraints, function signatures/grants/
definition fingerprints and triggers on the fixture tables. It returns only an existing-Auth-actor
availability flag, never an actor ID or customer row. Inspect actual definitions where a fingerprint
or object shape differs; do not treat object presence as proof that a migration matches source.

Require the earlier `20261110000326_restrict_tenant_portal_profile.sql` baseline: the old four-argument
service-only support RPC, the existing updated-at trigger, closed raw tenant/support SELECT and the
canonical identity protections. Check audit snapshot columns, support-request entity support,
service-role audit INSERT, and the validated immediate `audit_events.actor_id` → `auth.users.id` FK.
Inspect unexpected fixture-table triggers for side effects before running fixture scripts.

Source review of `origin/main` at `5b068f64db097b0817ec8ccb73327fb763889128` found the inspected
business paths already use server service-role access. Generic support inserts omit the new nullable
columns, the old four-argument RPC remains unambiguous, and explicit DTO mappers discard extra JSON
columns. This supports schema-first compatibility with that source; the actual deployed SHA and
live schema still require verification.

All three migration transactions and the matching verification transactions use local 5-second
lock and 30-second statement limits. Execute each complete script as one uninterrupted batch; never
leave its transaction open while reviewing output. A timeout/error requires rollback and inspection,
not a blind retry or automatic timeout increase. Apply only missing migrations after reconciling
partial/already-applied objects. Response constraints and the invoice index may acquire table locks;
the bounds limit waiting but are not a zero-downtime guarantee.

Production-execution preparation passed three SQL contract test files / 17 tests, the changed-test
ESLint check, `knowledge:check` (363 concepts / 34 indexes) and diff check. These checks cover local
source guards, not live SQL syntax/execution. The read-only preflight was independently reviewed
for catalog signatures and extended to include audit columns, index validity/readiness and Storage
write policies. Database-generated types remain unchanged until cloud execution succeeds.

Establish the actual cloud baseline before applying the three prepared migrations. Apply privacy,
public-response and invoice-association changes in that order, with each verification succeeding
before deploying the matching application. Source/static SQL tests are not database execution.

1. Review and apply
   `supabase/migrations/20261127090000_tenant_portal_private_reads.sql`, then run
   `supabase/verification/tenant_portal_private_reads.sql`. The verification is read-only catalog
   inspection in a rolled-back transaction. Confirm browser roles have no table or column SELECT
   on contracts, occupants and invoices, no direct support-request writes, and service-role access
   remains intact. This closes an unnecessary direct access path identified in source; it does not
   assert that deployed data was previously exposed.
2. Apply `supabase/migrations/20261127091000_tenant_support_public_response.sql`, then run
   `supabase/verification/tenant_support_public_response.sql`. Run the complete script as `postgres`
   with at least one existing `auth.users` actor and the prior support migration baseline, including
   the four-argument RPC. It creates fictional fixture rows inside a transaction that is always
   rolled back. Audit failure uses an absent random actor UUID and the catalog-validated immediate
   actor FK at the actual audit INSERT; exact schema/table/constraint diagnostics and unchanged
   request/audit state are checked. It installs no trigger on the live audit table and changes no
   existing Auth account. This replacement avoids the old test's audit-table DDL lock.
   It verifies reply/status/audit atomicity, stale updates, privileges and legacy compatibility.
   Require clean execution with no SQL errors and a completed rollback. The success marker is inside
   the transaction so an aborted transaction cannot emit it; a marker alone is still insufficient.
3. Apply `supabase/migrations/20261130090000_tenant_support_invoice_context.sql`, then run the complete
   `supabase/verification/tenant_support_invoice_context.sql` as `postgres` on the authorized
   database. It requires an existing Auth actor and creates only fictional transactional fixtures,
   always rolled back. Verify the nullable FK, preserved grants, generic/roommate compatibility,
   mismatched and mutable context denial, both RPC signatures and unchanged invoice/profile data.
   Require no SQL errors; the final marker alone is insufficient. The migration intentionally fails
   when privacy/reply prerequisites are absent. Do not infer associations from historical free text.
   Existing invoice-code-only feature links require selecting the invoice again; existing generic
   tickets retain null invoice context. The FK uses `ON DELETE RESTRICT` to preserve linked evidence;
   ordinary invoice void/status handling is unchanged. Roll back the application first if required,
   retaining additive data, both RPC overloads and the stricter grants.
4. Keep the existing four-argument service-role-only support update RPC during the application rollout.
   The new six-argument overload handles expected timestamps and public responses; the legacy overload
   preserves existing reply content. Remove it only in a separate migration after old application
   instances have drained and compatibility evidence is recorded.
5. Generate `app/types/database.types.ts` from the actual migrated Supabase schema using the project's
   cloud workflow, then remove the narrow support insert/relation/RPC adapters where generated types allow it.
   The generated file was deliberately not edited by hand in this change.
6. Deploy the reviewed application build with its existing Supabase runtime configuration and Vercel
   `/offline` to `/offline.html` rewrite. Confirm response headers, actual SW precache entries and
   the manifest on the deployed origin. Plain Nitro preview without that rewrite is not equivalent
   to the production offline URL routing.
7. Execute the authenticated and installed-device checks below, record evidence and then close the
   release gate. Database rollback must preserve the stricter privacy grants; do not reopen direct
   business-table reads to compensate for an application rollback.

## Required production checks — not yet executed

- Confirm direct authenticated business-table access is denied while server APIs still work for
  primary and roommate accounts; also exercise suspended/disabled and unrelated accounts.
- Verify invoice history beyond twenty entries, debt from old periods, void/reissue math and actual
  payment receipts against known database totals.
- Verify public support replies, stale-update rejection, legacy RPC compatibility and unavailable
  attachments using real scoped accounts.
- Verify an invoice-A report from a tenant now in B or without active housing reaches only A's
  authorized staff; current-roommate access remains current-contract-only and generic/profile rules
  remain unchanged. Verify both JSON and multipart evidence submission.
- Verify current-primary contract downloads and denial for roommate, unrelated and expired contexts.
- Open personal documents after prior URLs expire; isolate unavailable files and QR/logo assets,
  and verify a successfully stored upload remains listed/audited when signing is unavailable.
- Exercise account disable, sign-out and account switching with delayed requests in the same browser.
- Exercise installed PWAs on iOS and Android: install, offline navigation, reconnect, bank-app return,
  successive worker releases, updates with a dirty form or upload, safe areas and the software keyboard.
- Confirm no tenant response, signed URL or authenticated HTML appears in Cache Storage; verify
  `private, no-store` response headers even on authentication errors.

The source implementation and production execution hardening do not establish cloud execution.
At the earlier production-access check, no Supabase connector/CLI credentials were available and the Dashboard
opened its sign-in screen. That blocker was resolved on 2026-11-30 (see the rollout section above); the
authenticated, deployed and installed-device checks above remain without recorded evidence.
Do not declare production release complete until these checks have recorded evidence.
