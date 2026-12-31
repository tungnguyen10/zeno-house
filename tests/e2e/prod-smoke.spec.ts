import { expect, test } from '@playwright/test'

// Read-only checks against production: no login, no writes.
test.beforeEach(({ baseURL }) => {
  expect(new URL(baseURL!).hostname, 'prod-smoke chỉ chạy trên production').not.toBe('localhost')
})

test('trang đăng nhập production tải được và có form', async ({ page }) => {
  const response = await page.goto('/login')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Đăng nhập Zeno House' })).toBeVisible()
  await expect(page.locator('input[type="email"]')).toBeVisible()
})

test('trang chủ và sitemap production trả 200', async ({ request }) => {
  expect((await request.get('/')).status()).toBe(200)
  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toContain('<urlset')
})

test('API nội bộ và API người thuê từ chối khi chưa đăng nhập', async ({ request }) => {
  for (const path of ['/api/users/me', '/api/buildings', '/api/tenant/me', '/api/invoices']) {
    const response = await request.get(path)
    expect(response.ok(), `${path} không được trả dữ liệu khi chưa đăng nhập`).toBe(false)
    expect([401, 403, 404], `${path}: HTTP ${response.status()}`).toContain(response.status())
  }
})
