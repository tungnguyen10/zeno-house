import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

interface PeriodRow { period: { periodYear: number, periodMonth: number, status: string } }

/** Read-only: opens the QA building's draft period and only focuses inputs; nothing is saved. */
test('W5b-3: panel ngoại lệ của kỳ nháp liệt kê lỗi chặn trước cảnh báo, nhãn dễ đọc, mỗi dòng một hành động', async ({ page }) => {
  const { E2E_QA_BUILDING_ID: qa } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)
  const periods = (await (await page.request.get(`/api/billing/periods?building_id=${qa}&limit=50`)).json() as { data: PeriodRow[] }).data
  const draft = periods.map(p => p.period).find(p => p.status === 'draft')
  expect(draft, 'Toà QA cần một kỳ đang nháp').toBeTruthy()
  const period = `${draft!.periodYear}-${String(draft!.periodMonth).padStart(2, '0')}`

  await page.goto(`/dashboard/billing/${qa}/${period}`)
  await page.waitForLoadState('networkidle')
  const panel = page.getByRole('region', { name: 'Cần xử lý trước khi phát hành' })
  await expect(panel).toBeVisible()

  const items = await panel.getByRole('listitem').evaluateAll(nodes => nodes.map(node => ({
    blocker: Boolean(node.querySelector('svg.text-status-danger')),
    text: (node as HTMLElement).innerText,
    actions: node.querySelectorAll('[data-test="exception-action"], [data-test="exception-link"]').length,
  })))
  expect(items.length).toBeGreaterThan(0)
  const firstWarning = items.findIndex(item => !item.blocker)
  if (firstWarning >= 0) expect(items.slice(firstWarning).every(item => !item.blocker), 'Lỗi chặn phải đứng trước cảnh báo').toBe(true)
  for (const item of items) {
    expect(item.actions, `Mỗi dòng đúng một hành động: ${item.text}`).toBe(1)
    expect(item.text, 'Nhãn phải là chữ cho người đọc, không phải mã lỗi').not.toMatch(/\b[A-Z]{2,}_[A-Z_]+\b/)
  }

  // Mobile: the action brings the row's input into view and focuses it.
  await page.setViewportSize({ width: 375, height: 800 })
  await page.waitForTimeout(300)
  await panel.locator('[data-test="exception-action"]').first().click()
  await expect.poll(() => page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || !['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return 'not-an-input'
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= window.innerHeight ? 'visible' : 'offscreen'
  }), { message: 'Hành động phải đưa con trỏ vào ô nhập và cuộn ô đó vào màn hình' }).toBe('visible')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'Không tràn ngang ở 375px').toBe(true)
})
