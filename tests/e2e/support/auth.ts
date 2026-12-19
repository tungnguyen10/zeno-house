import { chmodSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { readE2eEnv } from './env'
import type { E2eRole } from './safety'

export const ADMIN_STATE = resolve(process.cwd(), 'tests/e2e/.auth/admin.json')

/** Saves a browser session with owner-only permissions. */
export async function saveState(page: Page, path: string): Promise<void> {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  await page.context().storageState({ path })
  chmodSync(path, 0o600)
}

// The dev server compiles a page on first visit, which can take most of a minute.
const LOGIN_TIMEOUT = 90_000

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  // Clicking before Vue hydrates submits the form natively and reloads /login.
  await page.waitForFunction(() => Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__))
  await page.locator('input[type="email"]').fill(email)
  await page.locator('input[autocomplete="current-password"]').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  const alert = page.getByRole('alert')
  const left = page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: LOGIN_TIMEOUT }).then(() => 'left' as const)
  const failed = alert.first().waitFor({ state: 'visible', timeout: LOGIN_TIMEOUT }).then(() => 'alert' as const)
  const outcome = await Promise.any([left, failed]).catch(() => 'timeout' as const)
  if (outcome === 'alert') throw new Error(`Đăng nhập ${email} bị từ chối: ${(await alert.first().innerText()).trim()}`)
  if (outcome === 'timeout') throw new Error(`Đăng nhập ${email} không rời /login sau ${LOGIN_TIMEOUT / 1000} giây (URL: ${page.url()}).`)
}

const ROLE_KEYS: Record<E2eRole, ['E2E_MANAGER_EMAIL' | 'E2E_PRIMARY_EMAIL' | 'E2E_ROOMMATE_EMAIL', 'E2E_MANAGER_PASSWORD' | 'E2E_PRIMARY_PASSWORD' | 'E2E_ROOMMATE_PASSWORD']> = {
  manager: ['E2E_MANAGER_EMAIL', 'E2E_MANAGER_PASSWORD'],
  primary: ['E2E_PRIMARY_EMAIL', 'E2E_PRIMARY_PASSWORD'],
  roommate: ['E2E_ROOMMATE_EMAIL', 'E2E_ROOMMATE_PASSWORD'],
}

export async function loginAs(page: Page, role: E2eRole): Promise<void> {
  const [emailKey, passwordKey] = ROLE_KEYS[role]
  const env = readE2eEnv([emailKey, passwordKey])
  await loginViaUi(page, env[emailKey], env[passwordKey])
  await expect(page).not.toHaveURL(/\/login/)
}
