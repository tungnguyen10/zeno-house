---
type: Change Design
title: "Phase 01 Building and Room safety and workflow"
status: draft
tags: [v2, phase-01, buildings, rooms, security]
---

# Phase 01 implementation decisions

The user approved implementation of the Vietnamese discovery/design report on 2026-12-03 and explicitly requested all Phase 00–01 work on `docs/v2-phase00-standards-baseline`. This overrides the planned intermediate Phase 00 merge prerequisite for source implementation only; review, CI, cloud rollout and release acceptance remain separate. Baseline develop: `2d1d432dd954d4910b71f082819c6e9d0fc86b6c`; Phase 00 documentation head: `11da7ff57f2d43cbe2decd51c9bac8c644744ed2`. PR #49 was open/unmerged when rechecked. No production SQL or data write is authorized by local implementation.

## Scope and approved direction

Keep the modular monolith, existing six-step/four-required setup, DTOs, Zod, services/repositories, room generator and inventory RPCs. Improve safe context transfer and integrity; no SaaS, rewrite, financial formula changes, effective-dated utility-pricing system or appendix implementation. Project Standards ZS-01–12 apply. Execution tracking lives only in [implementation-plan](./implementation-plan.md); [verification](./verification.md) and [Phase 01 verification](./phase01-verification.md) distinguish source tests from live evidence.

## Safety decisions

- Nonproduction writes in this phase require server-resolved authorized building scope plus the existing QA/explicit allowlist policy. Production behavior remains unchanged except explicitly documented integrity improvements. A client QA label is never authority. New-building creation has no existing target: deny outside production until a server-owned QA-creation workflow exists. Cloning reads an authorized real source and writes only a server-created QA destination; it is not a real-source mutation exemption for other actions.
- Cover building CRUD/bulk/visibility, profile/contact/settings/services, room CRUD/batch/bulk and inventory save/apply before their first mutation. Mixed room bulk retains per-item outcomes; multi-room inventory application stays atomic. Tenant-facing sends require independent recipient/dispatch controls, not just QA building membership.
- Preserve actual role capabilities: owner scoped CRUD, manager scoped room update/inventory and service operations; master deletion only with the correct assignment grant. Reconcile stale admin-only/batch requirement statements without removing manager rights. Do not leak out-of-scope snapshots in bulk audit.
- QA clone must not copy real owner/lessor identity, bank details, private asset references or invoice payment-profile snapshots. Keep fake tenants; source rows/assets stay untouched. Prepare additive reviewed SQL and verification if necessary; do not alter previously applied migrations or manually edit generated DB types.
- Outside production, every tenant-facing mutation requires the actual persisted QA flag, including invoice actions whose INSERT triggers enqueue email/portal/push. An explicit building allowlist permits ordinary setup edits only. Nonproduction global workers do not claim shared queues. Production workers recheck QA recipients at every attempt: exact test email, or both fictional tenant UUID and exact test push-subscription UUID. Existing queue rows without provenance require separate read-only inspection; source changes do not certify or remove them.

## Data and workflow decisions

- Keep physical room metadata separate from contract-confirmed terms and inventory snapshots. Preserve accepted explicit force archive of an occupied room without terminating its contract. Manual/bulk activation to available must not hide an active contract; occupied cannot be invented with no active contract. Serialize integrity-changing mutations with relevant contract writes and retain history on delete.
- Current contract context is an authoritative filtered read, not the first active row among 50 historical contracts. Multiple active matches are a conflict, not arbitrary selection. Canonical room code stays stable when the display number changes; legacy nested routing remains compatible.
- Same-intent retry uses a stable operation ID, including reload recovery. Changed normalized intent must not silently replay an earlier operation. Unknown transport outcomes are reported honestly. Critical mutation/audit durability must be assessed together.
- Room/building changes invalidate inherited rent/defaults/services/readings/inventory and pending async continuations. Same-context manual edits and restored drafts are preserved; no values from another room or account may be restored silently. Existing per-building preferences remain above building defaults. Latest meter data is a dated suggestion, not a confirmed handover baseline; never prefill readings after the handover date.
- Contract, billing, DOCX readiness and room eligibility retain their separate meaning. Optional service/inventory steps remain optional. Save/refresh must settle before advancing setup. Keep issued document/invoice snapshots immutable; utility/profile effects at issue/calculation retain current accepted semantics and are explained rather than silently backfilled.

## Verification and rollout

Use real capability-map tests, negative scopes, blocked-before-write assertions, transport/reload/context regressions and SQL rollback/grants/lock tests. Run focused suites before full lint/typecheck/test/knowledge gates. Browser/device, target catalog, backup/recovery, recipient safety and production smoke require actual evidence; source/CI cannot close those gates. No shared-production mutation, destructive test, migration execution or merge is implied by this design.

## Capability reconciliation awaiting acceptance

Accepted capability documents retain their baseline requirements with links to this change until release acceptance. Some older room statements already conflict with develop's real capability map; this change preserves actual scoped owner/manager rights rather than treating those stale statements as new restrictions.

| Area | Source behavior / replacement requirement under verification |
| --- | --- |
| Room permissions | `rooms.create`: admin/owner; update: admin/owner/assigned manager; read: capability plus scope; destructive actions: admin, assigned owner, or assigned manager with `can_delete_master_data`. |
| Existing-building batch | Existing `POST /api/buildings/:id/rooms/batch` uses atomic batch core, 1–200 rooms, request ID, 201 new / 200 replay. The older no-standalone-batch statement is stale. |
| Sparse PATCH | Omitted building status, utility pricing types and grace period, and omitted room status, keep stored values. Create defaults must not reappear through partial Zod parsing. |
| Room context | `GET /api/rooms/:id/context` requires room/contract read and scope, returns `{ room, activeContract }`; filtered lookup independent of history pagination; multiple active matches give 409 `ROOM_MULTIPLE_ACTIVE_CONTRACTS`. Pending/error context disables check-in. |
| Status/history | Reject invented occupied state and available/maintenance with active occupancy; preserve explicit archive and existing contract. Any contract history, reading or document blocks hard deletion; audited atomic delete RPC required. |
| Setup retries | Account-scoped same-intent operation survives reload/unknown transport outcome; changed intent requires explicit reconciliation. RPC validates actor/scope/fingerprint and commits required audit with new writes. Legacy markers without fingerprint conflict. |
| Nonproduction | Server resolves target building and checks scope before QA/allowlist guard; mixed room bulk returns per-item failures, inventory apply rejects mixed unauthorized targets atomically. New-building create remains disabled outside production. Tenant-facing paths use the stricter actual-QA rule above. |

QA clone rollout uses a separate sanitized namespace and locks the legacy key before checking old markers. A legacy replay returns 409 reconciliation required, never the unsafe existing clone or a duplicate destination. Missing sanitized RPC returns 503 with no fallback. Structural labels are retained; existing legacy QA copies and label privacy still require live review.

## Hard-delete audit rollout

Single and bulk room hard deletes use `delete_room_with_audit`. The database deletes the authorized room and records the actor, deletion reason and minimal room/building snapshot in one transaction. Bulk building hard deletes reuse `delete_building_with_audit`. Each bulk item can succeed or fail independently. The aggregate summary remains best effort and carries counts. Per-entity evidence stays committed even if the summary insert fails. Parent-child correlation and transactional aggregate linkage in the [accepted audit capability](../../capabilities/entity-audit-log.md) remain open.

Apply the room integrity migration before `20261208110000_phase01_room_delete_audit.sql`, then confirm the RPC grants and the room history trigger with `supabase/verification/phase01_room_delete_audit.sql`. Run `supabase/tests/phase01-room-delete-audit.sql` only in an authorized isolated staging database. It checks audit-insert rollback, history rejection, actor and reason validation, grants, and successful durable events. Deploy the application after verifying the migration and API schema cache. A missing room delete RPC causes a single delete to return 503 and leaves an actionable per-item failure in a bulk result. Keep the additive RPC installed during an app rollback. Returning to app code that bypasses audited hard deletes would reopen the durability gap.
