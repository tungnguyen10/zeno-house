import { chmodSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { readE2eEnv } from './env'
import type { E2eRole } from './safety'

export const ADMIN_STATE = resolve(process.cwd(), 'tests/e2e/.auth/admin.json')

/** Saves a browser session with owner-only permissions. */
export async function saveState(page: Page, path: string): Promise<void> {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  await page.context().storageState({ path })
  chmodSync(path, 0o600)
}

const ATTEMPT_TIMEOUT = 15_000
const ATTEMPTS = 3

/**
 * /login re-navigates a few times right after load (hydration, query cleanup), which can swallow
 * the first submit; each attempt therefore re-fills the form, and stops early on a visible error.
 */
/**
 * Playwright titles a fill/type step with its value and the HTML report keeps the steps of passing
 * tests, so a password typed with fill() lands in playwright-report/. Set it through the DOM instead:
 * the step is titled "Evaluate" and the value travels only as an argument.
 */
async function setSecretValue(input: Locator, value: string): Promise<void> {
  await input.evaluate((el, secret) => {
    const field = el as HTMLInputElement
    field.value = secret
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

export async function loginViaUi(page: Page, email: string, password: string, options: { navigate?: boolean } = {}): Promise<void> {
  // `navigate: false` keeps the running SPA (as after an in-app logout) instead of reloading /login.
  if (options.navigate === false) await page.waitForURL(/\/login/)
  else await page.goto('/login')
  await page.waitForLoadState('networkidle')
  // Clicking before Vue hydrates submits the form natively and reloads /login.
  await page.waitForFunction(() => Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__))

  const alert = page.getByRole('alert').first()
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await page.locator('input[type="email"]').fill(email)
    await setSecretValue(page.locator('input[autocomplete="current-password"]'), password)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    const left = page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: ATTEMPT_TIMEOUT }).then(() => 'left' as const)
    const failed = alert.waitFor({ state: 'visible', timeout: ATTEMPT_TIMEOUT }).then(() => 'alert' as const)
    const outcome = await Promise.any([left, failed]).catch(() => 'timeout' as const)
    if (outcome === 'left') return
    if (outcome === 'alert') throw new Error(`Đăng nhập ${email} bị từ chối: ${(await alert.innerText()).trim()}`)
  }
  throw new Error(`Đăng nhập ${email} không rời /login sau ${ATTEMPTS} lần thử (URL: ${page.url()}).`)
}

const ROLE_PREFIX: Record<E2eRole, string> = {
  admin: 'E2E_ADMIN',
  manager: 'E2E_MANAGER',
  primary: 'E2E_PRIMARY',
  roommate: 'E2E_ROOMMATE',
}

export async function loginAs(page: Page, role: E2eRole, options: { navigate?: boolean } = {}): Promise<void> {
  const emailKey = `${ROLE_PREFIX[role]}_EMAIL`
  const passwordKey = `${ROLE_PREFIX[role]}_PASSWORD`
  const env = readE2eEnv([emailKey, passwordKey])
  await loginViaUi(page, env[emailKey], env[passwordKey], options)
  await expect(page).not.toHaveURL(/\/login/)
}
