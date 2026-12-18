# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

The rules above are the canonical cross-agent contract shared with Codex/Copilot. Change rules there, not here. This file only adds Claude-specific orientation.

## Shared skills

Project skills live once in `.agents/skills/`; `.claude/skills` and `.codex/skills` are symlinks to it. Add or update skills only in `.agents/skills/` (keep `skills-lock.json` in sync for GitHub-sourced skills).
- `zeno-house`: orientation and context routing (`references/context-map.md`), plus the UI polish workflow (`references/ui-polish-workflow.md`).
- `frontend-design` + `hallmark`: both are required for user-visible UI changes, per the UI polish workflow.
- `nuxt`, `pinia`, `supabase`, `shadcn-vue`, `emil-design-eng`, `web-design-guidelines`: framework and design references.

## Commands

```bash
npm run dev                 # Nuxt dev server (HTTPS, see nuxt.config.ts)
npm test                    # vitest run (all)
npx vitest run tests/server/billing/adjustments.test.ts   # single file
npx vitest run -t "name of test"                          # by test name
npm run test:coverage       # coverage gate covers only server/services/billing/**
npm run typecheck           # nuxt typecheck (vue-tsc)
npm run lint                # eslint; lint:fix to autofix
npm run check:patterns      # repositories use throwDbError/throwInternal; client uses ~/utils/api-error
npm run knowledge:check     # validate the OKF docs/** bundle and index links
```

CI runs install, `knowledge:check`, lint, typecheck and `test:coverage`. The pre-commit hook runs `lint-staged` (eslint --fix on `*.ts`/`*.vue`).

## Architecture map (beyond the layering rules in AGENTS.md)

- **Server middleware order:** `server/middleware/00.portal-privacy` → `01.auth` → `02.namespace`. The last one classifies the API namespace (`server/utils/api-namespace.ts`) against the role: admin/owner/manager are internal; tenants use `server/api/tenant/**` and `app/pages/portal`. Permissions and building scope: `server/utils/{permissions,scope,roles}.ts`. Managers are scoped to their assigned buildings.
- **API envelope:** handlers return `{ data, meta? }` or `{ error }`.
- **Database:** migrations in `supabase/migrations/`, SQL checks in `supabase/{tests,verification}`. Work targets the Supabase cloud project. `app/types/database.types.ts` is regenerated from the cloud schema after a migration is applied (see `docs/development/*-rollout.md`).
- **Background work:** Nitro tasks in `server/tasks/**` (ai, invoice-email, operations-report), woken in production by Supabase Cron + Vault, not Vercel Cron (`docs/development/scheduled-workers.md`).
- **AI assistant:** `server/{api,services,repositories}/ai/**`, `app/composables/useAiChat.ts`, behind kill switches and flags that stay off in production until staging checks pass.
- **V2 program:** `docs/changes/zeno-house-v2-optimization/` (`implementation-plan.md` is the single checklist; `verification.md`, `regression-matrix.md`, `risk-register.md`).

## Testing notes

- Vitest runs in happy-dom; `~`/`@` → `app/`. `#supabase/server` and `#imports` are mocked in `tests/__mocks__/`.
- Billing is the highest-risk area: put logic in pure rules in `server/services/billing/rules.ts` and use the deterministic builders in `tests/__fixtures__/billing/`. Service tests mock repositories.
