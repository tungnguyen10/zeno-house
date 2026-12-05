---
type: Verification Record
title: "contract-documents — verification checkpoint"
status: draft
change_state: verification-pending
tags: [change, verification, contracts, documents, docx, pii]
---

# Contract documents — verification

> Tasks 1–10 implemented TDD-first on Node 22. Code only (no git, no visual QA). Cloud gate (migration + Storage bucket + cron) is maintainer-run. Dependency gate: `docxtemplater`/`pizzip` were already in package.json (installed), so no new install.

## Local (source) — run on Node 22 (2026-11-12)

- [x] `npm run typecheck` — pass (Supabase env warnings only).
- [x] `npm test` — **2724/2724 pass** (453 files).
- [x] `npm run lint` — 0 errors (1 pre-existing `vue/no-v-html` warning, unrelated).
- [x] `npm run knowledge:check` — OK.

## What shipped

**DOCX pipeline (T2–5):** `app/utils/format/vnd-words.ts` (vndToWords); template sources `server/assets/contract-templates/{hop-dong-thue-phong,phu-luc-hop-dong}/v1.docx` + `manifest.ts` (converted from the existing docxtpl template to docxtemplater `{{ }}` / `{{#loop}}` syntax, added services table + Phụ lục 1 inventory table, via `scripts/build-contract-templates.mjs`); `render.ts` (docxtemplater, nullGetter throws → no leftover placeholders); `build-data.ts` + `missing.ts` + `sources.ts` (ContractDocumentData builder + collectMissing).

**Migration (T6):** `20261111130000_contract_documents.sql` — private `contract-documents` bucket; `contract_documents` table (status machine, unique-active partial index, immutability trigger, FK `on delete restrict`); replaced PR2's `contract_inventory_items` immutability trigger with one locking after an issued/signed contract doc (`CONTRACT_INVENTORY_LOCKED`); RPCs reserve/finalize/fail/sign/void/claim_stale; service-role-only. Verification SQL.

**Service/API/worker (T7–8):** `ContractDocumentRepository`; `ContractDocumentService` (list/check/preview/issue/regenerate/sign/void/readiness/download) with reserve→upload→finalize + compensation (upload fail → fail keeps snapshot; finalize fail → delete object + fail) and `request_id` idempotency; capabilities `contract-documents.read/issue` (admin/owner/manager) + `sign/void` (admin/owner); audit actions + Vietnamese labels; validators; 9 API routes; cleanup worker `POST /api/internal/contract-documents/cleanup` (secret header + `runtimeConfig.contractDocumentsCleanupSecret`). snapshot/storage_path never leave the server. Added `contract-documents/` to the audit mutation registry.

**Remove-flow guards:** `ContractService.remove`/`RoomService.remove` (+ bulk) pre-check `contract_documents` → 409 `details.contractDocuments` / bulk reason `has_contract_documents` (FK is `on delete restrict`).

**UI (T9):** contract detail "Tài liệu" section (`#documents`) with version list + download/sign/void/regenerate; `ContractDocumentIssueDialog` (check → preview/issue, reused for appendix); contract create page wired to `/api/contract-documents/readiness` to swap the primary button and issue DOCX after create.

## Deltas / fixes applied by parent

- First "backend" fork only completed Tasks 2–6; Task 7 (service orchestration) and Task 8 (routes/worker) were missing (suite stayed green because nothing forced them). Completed via follow-up forks; the UI fork had correctly refused to build on absent endpoints.
- Lint: removed a `require('pizzip')` (→ top import) and `console.log` (→ `console.warn`) the template-build/inspect scripts left; fixed a `no-dynamic-delete` in the cleanup-worker test.
- Audit mutation registry: added `contract-documents/` policy (the governance test requires every mutation route prefix to be declared).
- cleanup-worker test mocked `removeObject` as a non-promise → route's `.catch` threw; fixed the mock to resolve.
- `ContractDocumentsSection.vue`: typed the status→`UiBadge` variant map as `StatusVariant` (was `string`).

## Visual QA — run by maintainer

- [x] Issue dialog: missing-data list vs ready; preview vs publish; contract created from the create page with "Tạo & xuất DOCX" issues the document and shows a download button (`hd-qav2-2026-0003`)
- [x] Documents section: version list, download, mark signed, void with reason (≥ 10 characters enforced), re-issue as a new version; manager sees only download and issue, sign/void return 403
- [x] Issued DOCX downloaded from storage: valid package, no leftover placeholders, parties, dates and amounts rendered; utility prices now carry currency and unit
- [x] Contract detail loads on a hard reload (two SSR/identifier bugs fixed)
- [ ] Appendix from an amendment row and regenerate of a failed document — unit tests and SQL verification only

## Cloud gates (order matters)

- [x] Migration `20261111130000_contract_documents.sql` applied; `contract-documents` private bucket created — production, 2026-11-15
- [x] `supabase/verification/contract_documents.sql` passed — production, 2026-11-15 (unique-active incl. failed; immutability and status transitions; no delete; claim_stale; inventory locked after issued; FK restrict; grants; bucket private)
- [x] `pg_cron` entry `contract-documents-cleanup` (every 15 minutes) active; Vault secret `contract_documents_cleanup_secret` created; local cleanup endpoint returns 403 without or with a wrong secret and 200 with the right one. The same value must be set as `NUXT_CONTRACT_DOCUMENTS_CLEANUP_SECRET` in the Vercel environment before deploy
- [x] Types regenerated; `as never` casts removed — see commit history on `feat/v2-pr0-pr4b`
- [ ] Deployed smoke (issue, download, sign, void + re-issue, blocked delete) — the same flow passed on a local dev server against the production database; repeat after deploy
- [x] Deleting a room that has contract documents is blocked with `contractDocuments` in the 409 details

## Wave 4 update (2026-12-04)

Required fields are declared per template (`requiredFields` in `server/assets/contract-templates/manifest.ts`) and evaluated identically by check, preview, issue and create-page readiness; the contract template also requires building address, room number and invoice bank name, account holder and number. See [Wave 4 verification](../zeno-house-v2-optimization/verification.md). Source only; deployed smoke above remains open.

## 2026-11-16 baseline scope clarification

The reviewed `server/services/contract-documents/index.ts` explicitly rejects `type !== 'contract'` via `assertContractType`. Although PR4b design described independent appendices, **appendix issuance is not implemented**; do not archive or promote that requirement as delivered. A separate scoped implementation and acceptance suite are needed. Deployed download/sign/void/reissue and failed regeneration gates above remain open. [Baseline checkpoint](../zeno-house-v2-optimization/baseline-2026-11-16.md).
