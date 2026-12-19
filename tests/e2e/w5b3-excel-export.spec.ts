import ExcelJS from 'exceljs'
import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

test('W5b-3: xuất Excel báo cáo vận hành toà QA tải được và gắn nhãn dữ liệu QA', async ({ page }, testInfo) => {
  const { E2E_QA_BUILDING_ID: qa } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)

  const report = page.waitForResponse(r => r.url().includes('/api/operations-report?') && r.request().method() === 'GET')
  await page.goto(`/dashboard/operations-report?building_id=${qa}&data_scope=qa&period_year=2026&period_month=11`)
  expect((await report).ok(), 'Báo cáo toà QA phải tải được ở phạm vi QA').toBe(true)
  await page.waitForLoadState('networkidle')

  await page.getByRole('button', { name: 'Thêm hành động' }).first().click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Xuất Excel' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
  const file = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(file)

  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(file)
  const title = String(workbook.worksheets[0]!.getCell('A1').value ?? '')
  expect(title).toContain('BÁO CÁO VẬN HÀNH')
  expect(title, 'File xuất từ toà QA phải được gắn nhãn').toContain('DỮ LIỆU QA')
})
