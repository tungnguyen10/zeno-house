import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

interface Room { id: string, roomNumber: string, status: string }
interface TenantRow { id: string, fullName: string, phone: string }

const TEST_NAME_PREFIX = 'E2E Khách '

/** Removes this spec's tenants (by name prefix and the fictional 0100 phone range), including leftovers of failed runs. */
async function sweepTestTenants(page: Page): Promise<void> {
  const rows = (await (await page.request.get(`/api/tenants?q=${encodeURIComponent(TEST_NAME_PREFIX.trim())}&limit=100`)).json() as { data: TenantRow[] }).data
  for (const tenant of rows.filter(t => t.fullName.startsWith(TEST_NAME_PREFIX) && t.phone.startsWith('0100'))) {
    const removed = await page.request.delete(`/api/tenants/${tenant.id}`, { data: { reason: 'Dọn dữ liệu test E2E (R-008)' } })
    expect(removed.ok(), `Dọn khách test: HTTP ${removed.status()}`).toBe(true)
  }
}

async function openQuickCreate(page: Page, url: string, name: string, phone: string): Promise<void> {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
  await page.getByRole('combobox', { name: 'Khách thuê' }).click()
  await page.getByPlaceholder('Tìm theo tên hoặc số điện thoại...').fill(name)
  await page.getByRole('option', { name: /Thêm khách mới:/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm khách mới' })
  await expect(dialog.getByLabel('Họ tên')).toHaveValue(name)
  await dialog.getByLabel('Số điện thoại').fill(phone)
}

test('R-008: tạo nhanh cùng một khách từ hai tab chỉ tạo một khách', async ({ page, context }) => {
  const { E2E_QA_BUILDING_ID: qa } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  const runId = Date.now().toString().slice(-6)
  const name = `E2E Khách ${runId}`
  const phone = `0100${runId}`
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)

  const rooms = (await (await page.request.get(`/api/rooms?building_id=${qa}&limit=200`)).json() as { data: Room[] }).data
  const room = rooms.find(r => r.status === 'available')
  expect(room, 'Toà QA cần một phòng trống').toBeTruthy()
  const url = `/dashboard/contracts/create?building_id=${qa}&room_id=${room!.id}`

  const tab2 = await context.newPage()
  try {
    await openQuickCreate(page, url, name, phone)
    await openQuickCreate(tab2, url, name, phone)

    await page.getByRole('dialog', { name: 'Thêm khách mới' }).locator('[data-test="qc-submit"]').click()
    await expect(page.getByRole('dialog', { name: 'Thêm khách mới' })).toBeHidden()

    await tab2.getByRole('dialog', { name: 'Thêm khách mới' }).locator('[data-test="qc-submit"]').click()
    const dialog2 = tab2.getByRole('dialog', { name: 'Thêm khách mới' })
    await expect(dialog2.getByText('Đã có khách với Số điện thoại này:')).toBeVisible()
    await expect(dialog2.getByText(name)).toBeVisible()
    await expect(dialog2.locator('[data-test="qc-use-existing"]')).toBeEnabled()

    const found = (await (await page.request.get(`/api/tenants?q=${phone}&limit=20`)).json() as { data: TenantRow[] }).data
    expect(found.filter(t => t.phone.replace(/\D/g, '').endsWith(phone.slice(1))), 'Chỉ được có một khách với số này').toHaveLength(1)
  }
  finally {
    await tab2.close()
    await sweepTestTenants(page)
    await page.request.delete('/api/contracts/create-draft')
  }
  const left = (await (await page.request.get(`/api/tenants?q=${phone}&limit=20`)).json() as { data: TenantRow[] }).data
  expect(left, 'Khách test phải được dọn sau khi chạy').toHaveLength(0)
})
