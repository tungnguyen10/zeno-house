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
- `NUXT_NONPROD_WRITE_BUILDING_IDS` (comma-separated QA building UUIDs writable outside production)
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

Local development uses the **production** Supabase database; there is no preview or staging
database. Invoice email and other tenant-facing jobs written from local are picked up by the
production Cron, so the server blocks tenant-facing writes unless it runs as production:

- Guarded operations: period invoice issue, issue-and-pay, invoice reissue (including the AI
  executors that reach them), final checkout invoices (`contract_checkout_issue_final`,
  `contract_checkout_confirm`), and manual invoice email enqueue/resend.
- `NUXT_DEPLOYMENT_ENV` (falls back to `VERCEL_ENV` at build time) decides the environment. Only the
  exact value `production` bypasses the guard; missing or other values are treated as
  non-production (fail-closed).
- Blocked requests return HTTP 403 with code `NONPROD_WRITE_BLOCKED` and a Vietnamese message such
  as "Môi trường phát triển không được phát hành hóa đơn cho tòa nhà thật." Nothing is written and
  no audit row is created.
- To test on QA data, use a QA building (no real tenant personal data). Buildings created with
  **Tạo bản sao QA** (`buildings.is_qa = true`, see
  [QA building clone](../changes/qa-building-clone/index.md)) are writable outside production
  automatically; the flag cannot be changed after creation. Any other QA building must be listed in
  `.env`:

  ```bash
  NUXT_NONPROD_WRITE_BUILDING_IDS=<qa-building-uuid>,<another-qa-building-uuid>
  ```

  Only well-formed UUIDs count; an empty or malformed list unlocks nothing. Outside production the
  guard reads `buildings.is_qa` for ids that are not allowlisted; if that lookup fails, the write is
  refused.
- Operating a real building from a local machine requires deliberately setting
  `NUXT_DEPLOYMENT_ENV=production` in local `.env`. Do not leave it set; remove it right after use.

Vercel Production must set `NUXT_DEPLOYMENT_ENV=production` explicitly.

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
