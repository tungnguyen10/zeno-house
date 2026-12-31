import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { assertLocalBaseUrl, E2E_ACCOUNTS } from './support/safety'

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
    if (!response.ok()) throw new Error(`Đặt trạng thái ${status} cho tài khoản người ở ghép test: HTTP ${response.status()}`)
  }
  let original: 'active' | 'disabled' | null = null
  let restoreError: unknown = null

  try {
    await loginAs(admin, 'admin')
    await loginAs(roommate, 'roommate')
    const me = await roommate.request.get('/api/tenant/me')
    expect(me.ok(), 'Trước khi thu hồi phải đọc được hồ sơ').toBe(true)

    // Only ever touch the e2e roommate: the tenant id must be the one this login resolves to, and
    // its portal account must be the e2e email. A stale or overridden id stops here, before any write.
    expect((await me.json() as { data: { id: string } }).data.id, 'E2E_ROOMMATE_TENANT_ID không khớp tài khoản người ở ghép test').toBe(roommateId)
    const account = await admin.request.get(`/api/tenants/${roommateId}/account`)
    expect(account.ok(), `Trạng thái tài khoản: HTTP ${account.status()}`).toBe(true)
    const state = (await account.json() as { data: { email: string | null, status: 'active' | 'disabled' | null } }).data
    expect(state.email, 'Tài khoản của tenant này không phải tài khoản người ở ghép test').toBe(E2E_ACCOUNTS.roommate)
    expect(state.status).toBe('active')
    original = state.status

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
    // Restore what was there before, so later runs and specs keep a working roommate account.
    // A failed restore is reported loudly: otherwise later specs fail with a confusing login error.
    if (original) {
      await setStatus(original).catch((error: unknown) => {
        restoreError = error
        console.error(`[P07-2] KHÔNG KHÔI PHỤC ĐƯỢC tài khoản người ở ghép test về "${original}". Bật lại trong app trước lần chạy sau.`)
      })
    }
    await adminContext.close()
    await roommateContext.close()
  }
  if (restoreError) throw restoreError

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
