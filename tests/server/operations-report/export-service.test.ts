import ExcelJS from 'exceljs'
import { vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import type { OperationsReport } from '~/types/operations-report'

const findBuildingById = vi.fn()
const getReport = vi.fn()
const assertBuildingScope = vi.fn()
const canMock = vi.fn()

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findById: findBuildingById },
}))

vi.mock('../../../server/services/operations-report/report', () => ({
  OperationsReportService: { getReport },
}))

vi.mock('../../../server/utils/scope', async importOriginal => ({
  ...await importOriginal<typeof import('../../../server/utils/scope')>(),
  assertBuildingScope,
}))

const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as AuthUser
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser

const report: OperationsReport = {
  isQaBuilding: false,
  finance: null,
  buildingId: 'building-1',
  periodYear: 2026,
  periodMonth: 6,
  metrics: {
    issuedRevenue: 5_000_000,
    collectedCash: 4_000_000,
    otherIncomeTotal: 800_000, otherIncomeProfitTotal: 0, otherIncomeReserveTotal: 800_000,
    totalOperatingRevenue: 5_000_000, totalCollectedCash: 4_800_000,
    settlementAllocationTotal: 0, refundTotal: 0,
    debt: 1_000_000,
    fixedCostTotal: 10_000_000,
    monthlyExpenseTotal: 1_500_000,
    prepaidAllocationTotal: 250_000,
    totalExpense: 11_750_000,
    profitByRevenue: -6_750_000,
    profitByCash: -7_750_000,
  },
  otherIncomes: [{
    id: 'sale', buildingId: 'building-1', periodYear: 2026, periodMonth: 6, name: 'Thanh lý máy giặt',
    receivedDate: '2026-06-15', amount: 800_000, allocationTarget: 'reserve_fund',
    payer: null, paymentMethod: null, transactionReference: null, note: null,
    createdAt: '', updatedAt: '', createdBy: null, voidedAt: null, voidedBy: null, voidReason: null,
  }],
  revenueByType: [{ key: 'rent', label: 'Tiền phòng', amount: 5_000_000 }],
  expenseByCategory: [{ key: 'repair', label: 'Sửa chữa / bảo trì', amount: 1_500_000 }],
  fixedCostByCategory: [{ key: 'rent', label: 'Tiền thuê nhà', amount: 10_000_000 }],
  electricity: { collected: 1_000_000, input: 700_000, margin: 300_000 },
  water: { collected: 500_000, input: 300_000, margin: 200_000 },
  fixedCosts: [
    {
      id: 'fixed-1',
      buildingId: 'building-1',
      category: 'rent',
      amount: 10_000_000,
      effectiveFromPeriodYear: 2026,
      effectiveFromPeriodMonth: 1,
      effectiveToPeriodYear: null,
      effectiveToPeriodMonth: null,
      note: null,
      createdBy: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ],
  expenses: [
    {
      id: 'expense-1',
      buildingId: 'building-1',
      periodYear: 2026,
      periodMonth: 6,
      expenseDate: '2026-06-15',
      category: 'repair',
      amount: 1_500_000,
      payee: 'Vendor',
      paymentMethod: null,
      note: null,
      receiptUrl: null,
      receiptSignedUrl: null,
      createdBy: null,
      voidedAt: null,
      voidedBy: null,
      voidReason: null,
      createdAt: '2026-06-15T00:00:00Z',
      updatedAt: '2026-06-15T00:00:00Z',
    },
  ],
  prepaidItems: [
    {
      id: 'prepaid-1',
      name: 'Internet năm',
      category: 'internet',
      monthlyAmount: 250_000,
    },
  ],
}

describe('OperationsReportExportService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', canMock)
    canMock.mockImplementation((user: AuthUser, capability: string) => {
      if (capability === 'reporting.qa-scope') return user.app_metadata.role === 'admin'
      return capability === 'operations-report.export'
        ? user.app_metadata.role === 'admin' || user.app_metadata.role === 'owner'
        : true
    })
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Nhà Mẫu' })
    assertBuildingScope.mockResolvedValue(undefined)
    getReport.mockResolvedValue(report)
  })

  it('requires export capability', async () => {
    const { OperationsReportExportService } = await import(
      '../../../server/services/operations-report/export'
    )

    await expect(
      OperationsReportExportService.buildWorkbook({} as never, manager, {
        building_id: 'building-1',
        period_year: 2026,
        period_month: 6,
        data_scope: 'real',
      }),
    ).rejects.toMatchObject({ statusCode: 403 })

    expect(findBuildingById).not.toHaveBeenCalled()
    expect(getReport).not.toHaveBeenCalled()
  })

  it('enforces scope and returns a named workbook with report sections', async () => {
    const { OperationsReportExportService } = await import(
      '../../../server/services/operations-report/export'
    )

    const result = await OperationsReportExportService.buildWorkbook({} as never, admin, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real',
    })

    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), admin, 'building-1', 'read')
    expect(result.fileName).toBe('bao-cao-van-hanh-nha-mau-2026-06.xlsx')
    expect(result.buffer.length).toBeGreaterThan(0)

    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(result.buffer)
    const sheet = workbook.getWorksheet('Báo cáo vận hành')
    expect(sheet).toBeDefined()
    const rows = sheet!.getSheetValues()
    expect(rows).toContainEqual(expect.arrayContaining(['Tổng đã thu của kỳ', 4_800_000]))
    expect(rows).toContainEqual(expect.arrayContaining(['Thanh lý máy giặt', 800_000, 'Quỹ dự phòng']))
    expect(sheet?.getCell('A1').value).toBe('BÁO CÁO VẬN HÀNH 06/2026')
    expect(sheet?.getCell('A1').fill).toMatchObject({ fgColor: { argb: 'FFEAF2F8' } })
    expect(sheet?.getCell('A2').font?.color).toEqual({ argb: 'FF526579' })
    expect(sheet?.getCell('A3').alignment?.horizontal).toBe('right')
    expect(sheet?.getCell('A3').value).toMatch(/^Ngày \d{2} tháng \d{2} năm \d{4}$/)
    expect(sheet?.getCell('A4').value).toBe('Tổng quan')
    expect(sheet?.getCell('A4').fill).toMatchObject({ fgColor: { argb: 'FFEEF3F7' } })
    expect(sheet?.getCell('C5').numFmt).toBe('#,##0')
    expect(sheet?.getCell('C5').border?.bottom?.style).toBe('thin')
  })

  it('rejects a non-admin export under the qa scope before any read', async () => {
    const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
    const owner = { id: 'owner-1', app_metadata: { role: 'owner' } } as AuthUser
    await expect(OperationsReportExportService.buildWorkbook({} as never, owner, {
      building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'qa',
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(findBuildingById).not.toHaveBeenCalled()
    expect(getReport).not.toHaveBeenCalled()
  })

  it('passes the data scope through and keeps real-building naming', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Tòa A', isQa: false })
    const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
    const query = { building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'real' as const }
    const { fileName, buffer } = await OperationsReportExportService.buildWorkbook({} as never, admin, query)
    expect(getReport).toHaveBeenCalledWith(expect.anything(), admin, query)
    expect(fileName).toBe('bao-cao-van-hanh-toa-a-2026-06.xlsx')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer)
    expect(String(wb.worksheets[0]!.getCell('A1').value)).toBe('BÁO CÁO VẬN HÀNH 06/2026')
  })

  it('marks a QA building export in the title and filename', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Tòa A QA', isQa: true })
    getReport.mockResolvedValue({ ...report, isQaBuilding: true })
    const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
    const { fileName, buffer } = await OperationsReportExportService.buildWorkbook({} as never, admin, {
      building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'qa',
    })
    expect(fileName).toBe('bao-cao-van-hanh-qa-toa-a-qa-2026-06.xlsx')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer)
    expect(String(wb.worksheets[0]!.getCell('A1').value)).toBe('BÁO CÁO VẬN HÀNH 06/2026 — DỮ LIỆU QA')
  })

  it('renders the finance section, with a placeholder when finance is null', async () => {
    const { OperationsReportExportService } = await import('../../../server/services/operations-report/export')
    const query = { building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'real' as const }
    const values = async () => {
      const { buffer } = await OperationsReportExportService.buildWorkbook({} as never, admin, query)
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(buffer)
      return wb.worksheets[0]!.getSheetValues()
    }

    expect(await values()).toContainEqual(expect.arrayContaining(['Chưa có số liệu dòng tiền (cơ sở dữ liệu chưa cập nhật)']))

    getReport.mockResolvedValue({
      ...report,
      finance: {
        revenue: { issued: 0, otherIncomeProfit: 0, total: 0 },
        collection: { cash: 0, depositOffset: 0, creditOffset: 0, outstanding: 0, reconciles: true },
        cashFlow: { invoiceCash: 0, depositReceipts: 0, otherContractReceipts: 0, otherIncome: 0, cashIn: 0, refunds: 0, net: 5_300_000 },
        deposit: { received: 0, appliedToCharges: 0, refunded: 0, heldNow: 1_500_000, heldAsOf: '2099-02-01T00:00:00.000Z' },
      },
    })
    const rows = await values()
    expect(rows).toContainEqual(expect.arrayContaining(['Thu tiền, dòng tiền và tiền cọc']))
    expect(rows).toContainEqual(expect.arrayContaining(['Dòng tiền ròng', 5_300_000]))
    expect(rows).toContainEqual(expect.arrayContaining(['Cọc đang giữ', 1_500_000]))
  })
})
