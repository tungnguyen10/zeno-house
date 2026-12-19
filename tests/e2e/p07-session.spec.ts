import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './support/auth'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

interface TenantProfile {
  id: string
  code: string
  dateOfBirth: string | null
  permanentAddress: string | null
  idNumber: string | null
  emergencyContactPhone: string | null
}

async function profile(page: Page): Promise<TenantProfile> {
  const response = await page.request.get('/api/tenant/me')
  expect(response.ok()).toBe(true)
  return (await response.json() as { data: TenantProfile }).data
}

/** Values only the tenant themself sees; names are excluded because room members legitimately see them. */
function privateMarkers(p: TenantProfile): string[] {
  return [p.id, p.code, p.dateOfBirth, p.permanentAddress, p.idNumber, p.emergencyContactPhone]
    .filter((v): v is string => typeof v === 'string' && v.length >= 4)
}

/** Everything the running SPA could still hold: rendered text, Nuxt payload, web storage, Cache Storage. */
async function clientState(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const parts: string[] = [document.body.innerText]
    const app = (document.querySelector('#__nuxt') as { __vue_app__?: { $nuxt?: { payload?: unknown } } } | null)?.__vue_app__
    parts.push(JSON.stringify(app?.$nuxt?.payload ?? {}))
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i)!
        parts.push(key, store.getItem(key) ?? '')
      }
    }
    if ('caches' in window) {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        for (const request of await cache.keys()) {
          const response = await cache.match(request)
          const type = response?.headers.get('content-type') ?? ''
          if (response && type.includes('json')) parts.push(request.url, await response.text())
        }
      }
    }
    return parts.join('\n')
  })
}

/** Start waiting for the portal bootstrap before logging in: login may already land on /portal and load it. */
function bootstrapLoaded(page: Page) {
  return page.waitForResponse(r => r.url().includes('/api/tenant/bootstrap') && r.ok())
}

async function openPortal(page: Page, bootstrap: ReturnType<typeof bootstrapLoaded>): Promise<void> {
  if (!page.url().includes('/portal')) await page.goto('/portal')
  await bootstrap
  await page.waitForLoadState('networkidle')
}

async function logoutInApp(page: Page): Promise<void> {
  await page.goto('/portal/profile')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.waitForURL(/\/login/)
}

test('P07-2: phiên A→B→A trên cùng thiết bị không lộ dữ liệu của người trước', async ({ page }) => {
  let ready = bootstrapLoaded(page)
  await loginAs(page, 'primary')
  await openPortal(page, ready)
  const a = await profile(page)
  const aMarkers = privateMarkers(a)
  expect(aMarkers.length, 'Người thuê chính cần ít nhất một trường riêng để đối chiếu').toBeGreaterThan(0)
  for (const path of ['/portal/invoices', '/portal/profile']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
  }
  // Control: the markers must be visible to A, or the leak check below proves nothing.
  const stateAsA0 = await clientState(page)
  expect(aMarkers.some(m => stateAsA0.includes(m)), 'Đối chứng: dữ liệu riêng của A phải có trong phiên của A').toBe(true)

  await logoutInApp(page)
  ready = bootstrapLoaded(page)
  await loginAs(page, 'roommate', { navigate: false })
  await openPortal(page, ready)
  const b = await profile(page)
  expect(b.id).not.toBe(a.id)
  await page.goto('/portal/profile')
  await page.waitForLoadState('networkidle')
  const stateAsB = await clientState(page)
  expect(privateMarkers(b).some(m => stateAsB.includes(m)), 'Đối chứng: dữ liệu riêng của B phải có trong phiên của B').toBe(true)
  for (const marker of aMarkers) {
    expect(stateAsB.includes(marker), 'Phiên của người ở ghép còn giữ dữ liệu riêng của người thuê chính').toBe(false)
  }

  await logoutInApp(page)
  ready = bootstrapLoaded(page)
  await loginAs(page, 'primary', { navigate: false })
  await openPortal(page, ready)
  expect((await profile(page)).id).toBe(a.id)
  await page.goto('/portal/profile')
  await page.waitForLoadState('networkidle')
  const stateAsA = await clientState(page)
  for (const marker of privateMarkers(b)) {
    expect(stateAsA.includes(marker), 'Phiên của người thuê chính còn giữ dữ liệu riêng của người ở ghép').toBe(false)
  }
})
