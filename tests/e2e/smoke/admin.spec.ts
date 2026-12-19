import { expect, test } from '@playwright/test'
import { loginAs } from '../support/auth'
import { assertLocalBaseUrl } from '../support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

test('admin test đăng nhập và có vai trò admin', async ({ page }) => {
  await loginAs(page, 'admin')
  const response = await page.request.get('/api/users/me')
  expect(response.ok(), `/api/users/me: HTTP ${response.status()} ${(await response.text()).slice(0, 200)} (trang: ${new URL(page.url()).pathname})`).toBe(true)
  const { data } = await response.json() as { data: { role: string } }
  expect(data.role).toBe('admin')
})
