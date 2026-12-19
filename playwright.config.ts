import { defineConfig, devices } from '@playwright/test'

const LOCAL_URL = 'https://localhost:3000'

/**
 * E2E runs against the local app, which points at the production database but may only write
 * to QA buildings (local write guard). It never runs in CI. See docs/changes/e2e-qa-harness.
 */
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: LOCAL_URL,
    ignoreHTTPSErrors: true,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    actionTimeout: 20_000,
    navigationTimeout: 90_000,
    // Traces record action arguments, including the password set during login: keep them off.
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.E2E_SKIP_WEBSERVER
    ? undefined
    : {
        command: 'npm run dev',
        url: LOCAL_URL,
        ignoreHTTPSErrors: true,
        // Never reuse a server started elsewhere: its env may say production, which turns the local
        // write guard off. A busy port makes the run fail instead. These values win over .env files.
        reuseExistingServer: false,
        env: { NUXT_DEPLOYMENT_ENV: 'e2e-local', VERCEL_ENV: '' },
        timeout: 180_000,
      },
  projects: [
    {
      name: 'admin-login',
      testMatch: /setup\/admin-login\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], headless: false },
      timeout: 6 * 60_000,
    },
    {
      name: 'provision',
      testMatch: /setup\/provision\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
      timeout: 8 * 60_000,
    },
    {
      name: 'qa',
      testMatch: /.*\.spec\.ts/,
      testIgnore: /prod-smoke\.spec\.ts/,
      // No traces: they record filled values, including the admin test password.
      use: { ...devices['Desktop Chrome'], trace: 'off' },
      // The dev server compiles pages on first visit.
      timeout: 2 * 60_000,
    },
    {
      name: 'prod-smoke',
      testMatch: /prod-smoke\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: process.env.E2E_PROD_URL ?? 'https://home.zenocorp.vn', trace: 'off' },
    },
  ],
})
