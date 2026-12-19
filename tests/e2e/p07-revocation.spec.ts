import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

test('P07-2: tắt tài khoản người ở ghép chặn phiên đang mở ở request kế tiếp', async ({ browser, baseURL }) => {
  const { E2E_ROOMMATE_TENANT_ID: roommateId } = readE2eEnv(['E2E_ROOMMATE_TENANT_ID'])
  const fresh = { baseURL, ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } }
  const adminContext = await browser.newContext(fresh)
  const roommateContext = await browser.newContext(fresh)
  const admin = await adminContext.newPage()
  const roommate = await roommateContext.newPage()
  const setStatus = async (status: 'active' | 'disabled') => {
    const response = await admin.request.patch(`/api/tenants/${roommateId}/account`, { data: { status } })
    expect(response.ok(), `Đặt trạng thái ${status}: HTTP ${response.status()}`).toBe(true)
  }

  try {
    await loginAs(admin, 'admin')
    await loginAs(roommate, 'roommate')
    expect((await roommate.request.get('/api/tenant/me')).ok(), 'Trước khi thu hồi phải đọc được hồ sơ').toBe(true)

    await setStatus('disabled')
    const afterRevoke = await roommate.request.get('/api/tenant/me')
    expect(afterRevoke.ok(), 'Phiên đang mở vẫn đọc được hồ sơ sau khi tài khoản bị tắt').toBe(false)
    expect([401, 403, 404]).toContain(afterRevoke.status())

    await roommate.goto('/portal')
    await roommate.waitForLoadState('networkidle')
    const meOnPortal = await roommate.request.get('/api/tenant/me')
    expect(meOnPortal.ok()).toBe(false)
  }
  finally {
    // Always restore, so later runs and specs keep a working roommate account.
    await setStatus('active').catch(() => undefined)
    await adminContext.close()
    await roommateContext.close()
  }

  const again = await browser.newContext(fresh)
  try {
    const page = await again.newPage()
    await loginAs(page, 'roommate')
    expect((await page.request.get('/api/tenant/me')).ok(), 'Bật lại tài khoản thì người ở ghép đăng nhập được').toBe(true)
  }
  finally {
    await again.close()
  }
})
