---
type: Development Guide
title: "local-setup"
status: stable
tags: [engineering, reference]
---

# Local Setup

## Requirements

- Node.js compatible with the checked-in lockfile.
- npm, using the committed `package-lock.json`.
- Supabase project credentials in `.env`.

## Install And Run

```bash
npm install
npm run dev
```

The Nuxt dev server is configured with HTTPS in `nuxt.config.ts`:

```ts
devServer: {
  https: true,
}
```

Expect a local HTTPS URL from Nuxt rather than plain `http://localhost:3000`.

## Environment Variables

Nuxt runtime config is declared in `nuxt.config.ts`.

Private server runtime values:

- `NUXT_RESEND_API_KEY`
- `NUXT_RESEND_FROM`
- `NUXT_RESEND_REPLY_TO` (optional)
- `NUXT_RESEND_WEBHOOK_SECRET`
- `NUXT_INVOICE_EMAIL_DISPATCH_SECRET`
- `NUXT_DEPLOYMENT_ENV` (`production` only on Vercel Production; see the write guard below)
- `NUXT_NONPROD_WRITE_BUILDING_IDS` (comma-separated building UUIDs allowed for ordinary guarded setup writes outside production)
- `ADMIN_EMAIL`
- `NUXT_TURNSTILE_SECRET_KEY`

Public runtime values:

- `NUXT_PUBLIC_SITE_URL`
- `NUXT_PUBLIC_GA_ID`
- `NUXT_PUBLIC_TURNSTILE_SITE_KEY`
- `NUXT_PUBLIC_INVOICE_EMAIL_ENABLED` (default `false`)
- `NUXT_PUBLIC_VAPID_PUBLIC_KEY` (tenant Web Push public key; empty shows device push as not configured, the inbox still works)

Supabase values are consumed by `@nuxtjs/supabase`; keep service-role or secret keys out of browser-exposed variables.
For invoice email, use a verified Resend sender in `NUXT_RESEND_FROM`, point the Resend webhook
at `/api/webhooks/resend`, and never expose the API key, webhook secret, or dispatch secret through
`NUXT_PUBLIC_*`.

Scheduled workers do not run automatically in local development. Use an authenticated request to
the relevant `/api/internal/**` endpoint when testing a worker; production scheduler setup is in
[Scheduled Workers](./scheduled-workers.md).

## Production Database Write Guard

Local and preview environments use the production Supabase database. Production workers can
process rows written by these environments. Only the exact value `production` in
`NUXT_DEPLOYMENT_ENV` (or the build-time fallback `VERCEL_ENV`) bypasses the environment guard.
Vercel Production must set `NUXT_DEPLOYMENT_ENV=production` explicitly.

- Ordinary building, room, and inventory setup mutations outside production require either the
  persisted QA flag or an explicit UUID entry in `NUXT_NONPROD_WRITE_BUILDING_IDS`.
- Invoice issue, issue-and-pay, reissue, final checkout issue and confirmation, manual invoice
  email enqueue/resend, and announcement publish require `buildings.is_qa = true` outside
  production. The ordinary-write allowlist cannot authorize these actions. Invoice creation
  can also enqueue outbound work through database triggers.
- For tenant-facing tests, use an approved [QA building clone](../changes/qa-building-clone/index.md)
  with fictional tenants. Configure the separate sender allowlists for QA email recipients,
  QA tenant IDs, and QA push subscription IDs. Workers check these before sending a QA delivery.
- Every QA-guarded write outside production (routes classified `qa-guard` in `server/utils/nonprod-write-policy.ts`) also requires `NUXT_NONPROD_DB_REF`; the 110 `residual-real-write` routes and `own-account` routes are not covered and still write without it.
  The value is the 20-character Supabase project ref taken from the project URL
  (`https://<ref>.supabase.co`). It must equal the ref of
  the configured Supabase URL. When it is empty or different, the guard logs `[NONPROD_DB_UNKNOWN]`
  and refuses the write with `NONPROD_WRITE_BLOCKED`, before any QA lookup or allowlist check.
  Production ignores it.
- The server fails closed on an unavailable QA lookup. A guard denial returns
  `NONPROD_WRITE_BLOCKED` without writing the blocked change. Bulk email enqueue reports
  the denial for each affected invoice.

## Common Commands

```bash
npm run dev
npm run build
npm run preview
npm run lint
npm run lint:fix
npm run typecheck
npm test
npm run test:watch
npm run test:coverage
```

## Useful Entry Points

- Nuxt config: `nuxt.config.ts`
- Global styles and font face: `app/assets/scss/main.scss`
- Tailwind tokens: `tailwind.config.ts`
- Default layout: `app/layouts/default.vue`
- Auth layout: `app/layouts/auth.vue`
- Route guard: `app/middleware/auth.global.ts`
- Server auth middleware: `server/middleware/01.auth.ts`

## Development Notes

- Business data should go through `server/api/**`, not direct Supabase calls from pages or components.
- Add Zod validators before adding or expanding API input contracts.
- Add mappers before returning new DB fields to the client.
- Follow `docs/ui-patterns/design-system.md` when adding UI.
