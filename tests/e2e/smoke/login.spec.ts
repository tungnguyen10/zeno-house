import { expect, test } from '@playwright/test'
import { loginAs } from '../support/auth'
import { readE2eEnv } from '../support/env'
import { assertLocalBaseUrl } from '../support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

test('quản lý đăng nhập và chỉ thấy toà QA', async ({ page }) => {
  const { E2E_QA_BUILDING_ID } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  await loginAs(page, 'manager')
  const response = await page.request.get('/api/buildings?limit=100')
  expect(response.ok()).toBe(true)
  const { data } = await response.json() as { data: { id: string, isQa: boolean }[] }
  expect(data.map(b => b.id)).toEqual([E2E_QA_BUILDING_ID])
  expect(data[0]!.isQa).toBe(true)
})

for (const role of ['primary', 'roommate'] as const) {
  test(`người thuê (${role}) đăng nhập vào portal`, async ({ page }) => {
    await loginAs(page, role)
    await expect(page).toHaveURL(/\/portal/)
  })
}
