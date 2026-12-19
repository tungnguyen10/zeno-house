import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type APIResponse, type Browser } from '@playwright/test'
import { ADMIN_STATE, loginViaUi } from '../support/auth'
import { E2E_ENV_FILE } from '../support/env'
import {
  E2E_ACCOUNTS,
  assertLocalBaseUrl,
  generatePassword,
  mergeEnvFile,
  pickContractWithRoommate,
  pickQaBuilding,
  type BuildingLite,
  type OccupantLite,
} from '../support/safety'

// Never record traces or screenshots here: requests carry passwords.
test.use({ storageState: existsSync(ADMIN_STATE) ? ADMIN_STATE : undefined, trace: 'off', screenshot: 'off' })

function readEnvFile(): string {
  return existsSync(E2E_ENV_FILE) ? readFileSync(E2E_ENV_FILE, 'utf8') : ''
}

/** Writes after every account so a later failure never loses a password that was already set. */
function saveEnv(values: Record<string, string>): void {
  writeFileSync(E2E_ENV_FILE, mergeEnvFile(readEnvFile(), values), { mode: 0o600 })
  chmodSync(E2E_ENV_FILE, 0o600)
}

async function json<T>(response: APIResponse, what: string): Promise<T> {
  expect(response.ok(), `${what}: HTTP ${response.status()}`).toBe(true)
  return (await response.json() as { data: T }).data
}

function envValue(key: string): string | undefined {
  const line = readEnvFile().split('\n').find(l => l.startsWith(`${key}=`))
  const value = line?.slice(key.length + 1)
  return value ? value : undefined
}

function log(message: string): void {
  process.stdout.write(`${message}\n`)
}

const TENANT_ROLES = ['primary', 'roommate'] as const
type TenantRole = typeof TENANT_ROLES[number]
const PREFIX: Record<TenantRole, string> = { primary: 'E2E_PRIMARY', roommate: 'E2E_ROOMMATE' }

/** Signs in with the temporary password and sets the final one; resumable from `.env.e2e.local` without admin. */
async function finishTenantOnboarding(browser: Browser, baseURL: string, role: TenantRole): Promise<void> {
  const prefix = PREFIX[role]
  const email = envValue(`${prefix}_EMAIL`)!
  const tempPassword = envValue(`${prefix}_TEMP_PASSWORD`)!
  // An explicit empty state: otherwise the project's admin storageState is applied to this context too.
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } })
  try {
    const page = await context.newPage()
    log(`- ${role}: đăng nhập bằng mật khẩu tạm`)
    await loginViaUi(page, email, tempPassword)
    log(`- ${role}: đặt mật khẩu mới`)
    const password = generatePassword()
    const response = await page.request.post('/api/auth/tenant-onboarding/password', { data: { password } })
    expect(response.ok(), `Đặt mật khẩu cho ${email}: HTTP ${response.status()}`).toBe(true)
    saveEnv({ [`${prefix}_PASSWORD`]: password, [`${prefix}_TEMP_PASSWORD`]: '' })
  }
  finally {
    await context.close().catch(() => undefined)
  }
}

function needsOnboarding(role: TenantRole): boolean {
  return Boolean(envValue(`${PREFIX[role]}_TEMP_PASSWORD`)) && !envValue(`${PREFIX[role]}_PASSWORD`)
}

function missingRoles(): string[] {
  return ['E2E_ADMIN', 'E2E_MANAGER', ...Object.values(PREFIX)].filter(prefix => !envValue(`${prefix}_PASSWORD`))
}

async function provisionStaff(api: APIRequestContext, role: 'admin' | 'manager', buildingIds: string[]): Promise<void> {
  const prefix = role === 'admin' ? 'E2E_ADMIN' : 'E2E_MANAGER'
  const email = E2E_ACCOUNTS[role]
  if (envValue(`${prefix}_PASSWORD`)) {
    log(`- ${role} ${email}: đã có`)
    return
  }
  const password = generatePassword()
  const fullName = role === 'admin' ? 'E2E Quản trị' : 'E2E Quản lý'
  const response = await api.post('/api/users', { data: { email, password, full_name: fullName, role, building_ids: buildingIds } })
  if (response.status() === 409) {
    throw new Error(`${email} đã tồn tại nhưng .env.e2e.local không có mật khẩu. Xoá tài khoản này trong màn quản lý người dùng rồi chạy lại.`)
  }
  await json(response, `Tạo ${role}`)
  saveEnv({ [`${prefix}_EMAIL`]: email, [`${prefix}_PASSWORD`]: password })
  log(`- ${role} ${email}: tạo mới`)
}

async function provisionTenant(api: APIRequestContext, role: TenantRole, tenantId: string): Promise<string> {
  const prefix = PREFIX[role]
  const rotate = process.env.E2E_ROTATE === '1'
  if (!rotate && envValue(`${prefix}_PASSWORD`)) return 'đã có'

  log(`- ${role}: tạo tài khoản`)
  const created = await api.post(`/api/tenants/${tenantId}/account`, { data: { email: E2E_ACCOUNTS[role] } })
  const credentials = created.status() === 409
    ? await json<{ email: string, tempPassword: string }>(await api.post(`/api/tenants/${tenantId}/account/reset-password`), `Đặt lại mật khẩu ${role}`)
    : await json<{ email: string, tempPassword: string }>(created, `Tạo tài khoản ${role}`)
  // Saved at once so a failed onboarding can resume without another admin session.
  saveEnv({
    [`${prefix}_TENANT_ID`]: tenantId,
    [`${prefix}_EMAIL`]: credentials.email,
    [`${prefix}_TEMP_PASSWORD`]: credentials.tempPassword,
    [`${prefix}_PASSWORD`]: '',
  })
  return created.status() === 409 ? 'đặt lại mật khẩu' : 'tạo mới'
}

test('tạo tài khoản E2E trong toà QA', async ({ page, browser, baseURL }) => {
  assertLocalBaseUrl(baseURL!)

  try {
    for (const role of TENANT_ROLES) {
      if (needsOnboarding(role)) await finishTenantOnboarding(browser, baseURL!, role)
    }
    if (missingRoles().length === 0 && process.env.E2E_ROTATE !== '1') {
      log('Đủ tài khoản E2E, không cần phiên admin.')
      return
    }
    if (!existsSync(ADMIN_STATE)) {
      throw new Error(`Còn thiếu: ${missingRoles().join(', ')}. Chạy npm run e2e:admin-login rồi chạy lại.`)
    }

    const api = page.request
    const me = await json<{ role: string }>(await api.get('/api/users/me'), 'Đọc hồ sơ admin')
    expect(me.role, 'Phiên đã lưu không phải admin').toBe('admin')

    const buildings = await json<BuildingLite[]>(await api.get('/api/buildings?include_hidden=true&limit=100'), 'Danh sách toà')
    const qa = pickQaBuilding(buildings, process.env.E2E_QA_BUILDING_ID)
    log(`Toà QA: ${qa.name}`)

    const contracts = await json<{ id: string, tenantId: string }[]>(
      await api.get(`/api/contracts?building_id=${qa.id}&status=active&limit=200`),
      'Hợp đồng toà QA',
    )
    const occupants: Record<string, OccupantLite[]> = {}
    for (const contract of contracts) {
      occupants[contract.id] = await json(await api.get(`/api/contracts/${contract.id}/occupants`), 'Người ở trong hợp đồng')
    }
    const pick = pickContractWithRoommate(contracts, occupants)
    saveEnv({ E2E_QA_BUILDING_ID: qa.id, E2E_CONTRACT_ID: pick.contractId })

    // Owner decision 2026-12-19: a dedicated global admin test account, so admin-only specs run unattended.
    await provisionStaff(api, 'admin', [])
    await provisionStaff(api, 'manager', [qa.id])

    log(`- primary: ${await provisionTenant(api, 'primary', pick.primaryTenantId)}`)
    log(`- roommate: ${await provisionTenant(api, 'roommate', pick.roommateTenantId)}`)
  }
  finally {
    rmSync(ADMIN_STATE, { force: true })
  }

  // Onboarding needs no admin rights, so it runs after the admin session is gone.
  for (const role of TENANT_ROLES) {
    if (needsOnboarding(role)) await finishTenantOnboarding(browser, baseURL!, role)
  }
  const missing = missingRoles()
  expect(missing, `Còn thiếu mật khẩu: ${missing.join(', ')}`).toEqual([])
  log('Đủ tài khoản E2E.')
})
