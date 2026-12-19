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

function hasKey(text: string, key: string): boolean {
  return text.split('\n').some(line => line.startsWith(`${key}=`) && line.length > key.length + 1)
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

async function finishTenantOnboarding(browser: Browser, baseURL: string, email: string, tempPassword: string): Promise<string> {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  try {
    const page = await context.newPage()
    await loginViaUi(page, email, tempPassword)
    const password = generatePassword()
    const response = await page.request.post('/api/auth/tenant-onboarding/password', { data: { password } })
    expect(response.ok(), `Đặt mật khẩu cho ${email}: HTTP ${response.status()}`).toBe(true)
    return password
  }
  finally {
    await context.close()
  }
}

async function provisionTenant(
  api: APIRequestContext,
  browser: Browser,
  baseURL: string,
  role: 'primary' | 'roommate',
  tenantId: string,
): Promise<string> {
  const prefix = role === 'primary' ? 'E2E_PRIMARY' : 'E2E_ROOMMATE'
  const rotate = process.env.E2E_ROTATE === '1'
  let credentials: { email: string, tempPassword: string }

  const created = await api.post(`/api/tenants/${tenantId}/account`, { data: { email: E2E_ACCOUNTS[role] } })
  if (created.status() === 409) {
    if (!rotate && hasKey(readEnvFile(), `${prefix}_PASSWORD`)) return 'đã có'
    credentials = await json(await api.post(`/api/tenants/${tenantId}/account/reset-password`), `Đặt lại mật khẩu ${role}`)
  }
  else {
    credentials = await json(created, `Tạo tài khoản ${role}`)
  }

  const password = await finishTenantOnboarding(browser, baseURL, credentials.email, credentials.tempPassword)
  saveEnv({ [`${prefix}_TENANT_ID`]: tenantId, [`${prefix}_EMAIL`]: credentials.email, [`${prefix}_PASSWORD`]: password })
  return created.status() === 409 ? 'đặt lại mật khẩu' : 'tạo mới'
}

test('tạo tài khoản E2E trong toà QA', async ({ page, browser, baseURL }) => {
  assertLocalBaseUrl(baseURL!)
  if (!existsSync(ADMIN_STATE)) throw new Error('Chưa có phiên admin. Chạy npm run e2e:admin-login trước.')

  try {
    const api = page.request
    const me = await json<{ role: string }>(await api.get('/api/users/me'), 'Đọc hồ sơ admin')
    expect(me.role, 'Phiên đã lưu không phải admin').toBe('admin')

    const buildings = await json<BuildingLite[]>(await api.get('/api/buildings?include_hidden=true&limit=100'), 'Danh sách toà')
    const qa = pickQaBuilding(buildings, process.env.E2E_QA_BUILDING_ID)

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

    const summary: string[] = [`Toà QA: ${qa.name}`]

    const managerPassword = generatePassword()
    const manager = await api.post('/api/users', {
      data: { email: E2E_ACCOUNTS.manager, password: managerPassword, full_name: 'E2E Quản lý', role: 'manager', building_ids: [qa.id] },
    })
    if (manager.status() === 409) {
      if (!hasKey(readEnvFile(), 'E2E_MANAGER_PASSWORD')) {
        throw new Error(`${E2E_ACCOUNTS.manager} đã tồn tại nhưng .env.e2e.local không có mật khẩu. Xoá tài khoản này trong màn quản lý người dùng rồi chạy lại.`)
      }
      summary.push(`Quản lý ${E2E_ACCOUNTS.manager}: đã có`)
    }
    else {
      await json(manager, 'Tạo quản lý')
      saveEnv({ E2E_MANAGER_EMAIL: E2E_ACCOUNTS.manager, E2E_MANAGER_PASSWORD: managerPassword })
      summary.push(`Quản lý ${E2E_ACCOUNTS.manager}: tạo mới`)
    }

    summary.push(`Người thuê chính: ${await provisionTenant(api, browser, baseURL!, 'primary', pick.primaryTenantId)}`)
    summary.push(`Người ở ghép: ${await provisionTenant(api, browser, baseURL!, 'roommate', pick.roommateTenantId)}`)

    process.stdout.write(`${summary.join('\n')}\n`)
  }
  finally {
    rmSync(ADMIN_STATE, { force: true })
  }
})
