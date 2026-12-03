---
type: Implementation Plan
title: "Phase 00 implementation plan and V2 execution checklist"
status: draft
tags: [v2, phase-00, governance]
---

# Phase 00 implementation plan and V2 execution checklist

Goal: make the agreed standards and latest-source V2 plan reviewable without changing business logic, migrations, data, architecture or release automation. Architecture: extend the existing OKF change; engineering standards live once in architecture; link accepted capabilities and domain plans rather than duplicating them. Scope: Markdown only, `AGENTS.md` plus `docs/**`; no SaaS or parallel knowledge root.

This is the **single umbrella implementation checklist**. Baseline, roadmap, risk and regression tables are reference catalogs, not competing task lists. Existing domain checklists remain canonical for their own implementation. Execute inline in small reviewable steps; every checked item needs [verification evidence](./verification.md). Checkmarks for document delivery do not imply risk remediation or cloud acceptance.

## Phase 00 work packages and acceptance

| Package / owner role | Files and deliverable | Acceptance |
| --- | --- | --- |
| P00-A / maintainer | `docs/architecture/project-standards.md`; root `AGENTS.md`; `docs/workflow.md`; `docs/architecture/rules.md` | All ZS IDs, risk levels, DoR/DoD and verification levels; preserve OKF/layering/shared-DB policy |
| P00-B / maintainer | `baseline-2026-12-03.md`, `brief.md`, `docs/index.md`, `docs/changes/index.md` | Full develop/main SHA, same-SHA CI, inventory, source versus historical/cloud distinction; reconcile stale statuses without erasing history |
| P00-C / domain reviewer | `workflow-baseline.md` | As-is/To-be, Keep/Improve/Missing, BR-001–020, data/snapshot/inheritance owners and dependencies linked to capabilities |
| P00-D / security/platform/finance reviewer | `risk-register.md`, `regression-matrix.md`, `docs/development/testing.md` | R-001–015 with evidence, priority, role, containment and exit; RG-01–25 inputs/results; no fabricated live/backup result |
| P00-E / maintainer | `master-roadmap.md`, this plan, change `index.md` | Phase 00–10 outcome/dependencies/reuse/exit and small-PR strategy; exactly one umbrella execution checklist |
| P00-F / maintainer + reviewer | `verification.md`, PR into develop | Actual knowledge/link/diff checks and current CI, explicit blockers and review/merge gate; docs-only comparison |

Paths without a root above are within `docs/changes/zeno-house-v2-optimization/`.

- [x] P00-A: Author canonical standards and route agents/workflow/architecture to them. Review all 12 IDs against agreed requirements.
- [x] P00-B: Refresh remote develop/main; pin full SHAs and same-SHA baseline CI; inventory files and reconcile old labels/counts, preserving November provenance.
- [x] P00-C: Document workflow, module deltas, BR traceability and logical ownership/default/snapshot semantics.
- [x] P00-D: Record safety controls, owners and pending recovery evidence; author scenario/security matrix without asserting execution.
- [x] P00-E: Publish phased dependency/acceptance roadmap and register it under this existing bundle; retain this one checklist.
- [x] P00-F1: Run `npm run knowledge:check`, local Markdown target validation and `git diff --check`; inspect full diff and verify only allowed Markdown paths changed versus pinned develop.
- [ ] P00-F2: Commit/push docs branch, open PR targeting develop and inspect actual head/CI jobs; record outcome/blockers without assuming green.
- [ ] P00-F3: Maintainer review and explicit merge approval; after CI/review and authorized merge record Phase 00 acceptance and enable Phase 01 readiness.

## Later phases — coordination only

Detailed tasks stay in linked domain plans from the [roadmap](./master-roadmap.md). These umbrella entries track phase acceptance, not a second copy of implementation tasks.

- [ ] Phase 01: Building/room/defaults/inventory and QA safety exits accepted (RG-01–04).
- [ ] Phase 02: Tenant/identity/conflict/privacy exits accepted (RG-02/05/22).
- [ ] Phase 03: Move-in/context/draft/DOCX exits accepted (RG-06–08).
- [ ] Phase 04: Billing/collection/correction/close exits accepted (RG-09–13/15).
- [ ] Phase 05: Renewal/return/deposit/settlement exits accepted (RG-14–16).
- [ ] Phase 06: Finance/reporting/profit/QA-scope exits accepted (RG-13/16/19/20).
- [ ] Phase 07: Portal/communication/session/device exits accepted (RG-17/18).
- [ ] Phase 08: Management-context/accessibility exits accepted (RG-19/23).
- [ ] Phase 09: Scoped automation/security/performance exits accepted (RG-21–23).
- [ ] Phase 10: Applicable full matrix, recovery, deployed smoke and explicit release sign-off accepted.

Ready for Phase 01 requires Phase 00 reviewed, CI passed, documentation synchronized and merged into develop with explicit approval; relevant safety controls must be confirmed before affected live QA. Backup/cloud checks remain open evidence requests, not required writes in this docs-only PR.
