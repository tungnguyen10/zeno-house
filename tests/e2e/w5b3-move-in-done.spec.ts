import { statSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { assertLocalBaseUrl } from './support/safety'

// Leaves a room, an active contract and an issued DOCX in the QA building: active contracts and
// contracts with documents cannot be deleted. Runs only on purpose.
test.skip(process.env.E2E_ALLOW_PERMANENT !== '1', 'Ghi dữ liệu vĩnh viễn vào toà QA; chạy với E2E_ALLOW_PERMANENT=1.')
test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

async function noHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)
}

test('W5b-3: màn Done sau khi tạo hợp đồng, tải DOCX, liên kết và giao diện 375/768 px', async ({ page }, testInfo) => {
  const { E2E_QA_BUILDING_ID: qa } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  const runId = Date.now().toString().slice(-6)
  page.on('response', r => {
    if (r.url().includes('/api/contract-documents')) process.stdout.write(`DOC ${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}\n`)
  })
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)

  const roomResponse = await page.request.post('/api/rooms', {
    data: { building_id: qa, room_number: `E2E-${runId}`, floor: 9, monthly_rent: 3_000_000 },
  })
  expect(roomResponse.ok(), `Tạo phòng test: HTTP ${roomResponse.status()}`).toBe(true)
  const room = (await roomResponse.json() as { data: { id: string } }).data

  await page.goto(`/dashboard/contracts/create?building_id=${qa}&room_id=${room.id}`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('combobox', { name: 'Khách thuê' }).click()
  await page.getByPlaceholder('Tìm theo tên hoặc số điện thoại...').fill(`E2E Người thuê ${runId}`)
  await page.getByRole('option', { name: /Thêm khách mới:/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm khách mới' })
  await dialog.getByLabel('Số điện thoại').fill(`0101${runId}`)
  // The DOCX needs the tenant's identity fields (fictional values).
  await dialog.locator('[data-test="qc-toggle-id"]').click()
  await dialog.getByLabel('Số CMND/CCCD').fill(`0010${runId}01`)
  await dialog.getByLabel('Ngày sinh').fill('01/01/1995')
  await dialog.getByLabel('Ngày cấp').fill('01/01/2021')
  await dialog.getByLabel('Nơi cấp').fill('Cục Cảnh sát QLHC về TTXH')
  await dialog.getByLabel('Địa chỉ thường trú').fill('1 Đường Thử Nghiệm, Hà Nội')
  // Readiness is fetched after the tenant is chosen; "Tạo & xuất DOCX" skips the DOCX if it has not arrived.
  const readiness = page.waitForResponse(r => r.url().includes('/api/contract-documents/readiness'))
  await dialog.locator('[data-test="qc-submit"]').click()
  await expect(dialog).toBeHidden()
  expect((await readiness).ok()).toBe(true)
  await expect(page.locator('[data-test="docx-missing"]')).toHaveCount(0)

  await page.getByText('Một phần', { exact: true }).click()
  await page.getByLabel('Số đã thu').fill('1000000')
  await page.getByLabel('Chỉ số điện').fill('100')
  await page.getByLabel('Chỉ số nước').fill('10')
  await page.getByRole('button', { name: 'Tạo & xuất DOCX' }).click()

  await expect(page.getByText(/^Đã tạo hợp đồng /)).toBeVisible({ timeout: 60_000 })
  const checklist = page.locator('section').filter({ hasText: /^Đã tạo hợp đồng/ })
  // Issuing the DOCX runs before the checklist refreshes and can take a while on the dev server.
  await expect(checklist.getByText('Thu tiền cọc')).toBeVisible({ timeout: 120_000 })
  await expect(checklist.getByRole('link', { name: 'Ghi nhận cọc' })).toHaveAttribute('href', /#payments$/)
  await expect(checklist.getByText(/Đã xuất hợp đồng DOCX|Xuất hợp đồng DOCX|Đang tạo file DOCX/)).toBeVisible()
  await expect(checklist.getByRole('link', { name: 'Cấp tài khoản' })).toHaveAttribute('href', /provision=/)
  await expect(checklist.getByText('Đã ghi số bàn giao')).toBeVisible()

  const docx = checklist.getByRole('button', { name: 'Tải DOCX' })
  await expect(docx, 'DOCX phải được xuất cùng lúc tạo hợp đồng').toBeVisible({ timeout: 60_000 })
  const [download] = await Promise.all([page.waitForEvent('download'), docx.click()])
  expect(download.suggestedFilename()).toMatch(/\.docx$/)
  const file = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(file)
  expect(statSync(file).size).toBeGreaterThan(1000)

  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(300)
    expect(await noHorizontalOverflow(page), `Màn Done tràn ngang ở ${width}px`).toBe(true)
    await testInfo.attach(`done-${width}px`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  }
  await page.setViewportSize({ width: 1280, height: 900 })

  const provisionHref = await checklist.getByRole('link', { name: 'Cấp tài khoản' }).getAttribute('href')
  await page.goto(provisionHref!)
  await page.waitForLoadState('networkidle')
  const provisionDialog = page.getByRole('dialog')
  await expect(provisionDialog, 'Liên kết ?provision= phải mở hộp thoại cấp tài khoản').toBeVisible()
  await provisionDialog.getByRole('button', { name: /Huỷ|Hủy|Đóng/ }).first().click()
  await expect(provisionDialog).toBeHidden()
})
