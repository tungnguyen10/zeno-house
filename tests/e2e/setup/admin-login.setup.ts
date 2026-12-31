import { expect, test } from '@playwright/test'
import { ADMIN_STATE, saveState } from '../support/auth'

test.use({ trace: 'off', screenshot: 'off' })

// The owner signs in by hand; the password never passes through scripts or logs.
// The saved session is used once by `npm run e2e:provision`, which deletes it afterwards.
test('chủ dự án đăng nhập admin một lần', async ({ page }) => {
  await page.goto('/login')
  process.stdout.write('Đăng nhập bằng tài khoản admin trong cửa sổ Chromium vừa mở (tối đa 5 phút).\n')
  await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 5 * 60_000 })

  const response = await page.request.get('/api/users/me')
  expect(response.ok(), 'Không đọc được hồ sơ sau khi đăng nhập').toBe(true)
  const { data } = await response.json() as { data: { role: string } }
  expect(data.role, 'Cần đăng nhập bằng tài khoản admin').toBe('admin')

  await saveState(page, ADMIN_STATE)
  process.stdout.write('Đã lưu phiên admin. Chạy tiếp: npm run e2e:provision\n')
})
