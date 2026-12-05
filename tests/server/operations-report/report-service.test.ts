import { vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import type { BuildingExpense, BuildingFixedCost } from '~/types/operations-report'
import type { ReportBillingData } from '../../../server/repositories/operations-report/report'
import { can as realCan } from '../../../server/utils/permissions'

const reportingVersion = vi.hoisted(() => ({ value: 1 }))
vi.mock('../../../server/utils/reporting-data-version', () => ({
  getReportingDataVersion: () => reportingVersion.value,
  bumpReportingDataVersion: () => ++reportingVersion.value,
}))

const findBuildingById = vi.fn()
const fetchSnapshot = vi.fn()
const fetchFinanceSnapshot = vi.fn()
const listFixedCosts = vi.fn()
const listExpenses = vi.fn()
const listActiveAllocations = vi.fn()
const getReserveFund = vi.fn()
const findEffectiveRate = vi.fn()
const findOrOpenClosure = vi.fn()
const closeClosure = vi.fn()
const reopenClosure = vi.fn()
const closeWithAccrualAndAudit = vi.fn()
const reopenWithAudit = vi.fn()
const refreshAccrualWithAudit = vi.fn()
const assertBuildingScope = vi.fn()
const appendAudit = vi.fn()

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findById: findBuildingById },
}))

vi.mock('../../../server/repositories/operations-report/report', () => ({
  OperationsReportRepository: { fetchSnapshot, fetchFinanceSnapshot },
}))

vi.mock('../../../server/repositories/operations-report/periods', () => ({
  OperationsReportPeriodRepository: {
    findOrOpen: findOrOpenClosure,
    close: closeClosure,
    reopen: reopenClosure,
    closeWithAccrualAndAudit,
    reopenWithAudit,
  },
}))

vi.mock('../../../server/repositories/operations-report/fixed-costs', () => ({
  BuildingFixedCostRepository: { listByBuilding: listFixedCosts },
}))

vi.mock('../../../server/repositories/operations-report/expenses', () => ({
  BuildingExpenseRepository: { list: listExpenses },
}))

vi.mock('../../../server/services/operations-report/prepaid-expenses', () => ({
  PrepaidExpenseService: { listActiveAllocations },
}))

vi.mock('../../../server/services/operations-report/reserve-funds', () => ({
  ReserveFundService: {
    get: getReserveFund,
    findEffectiveRate,
    refreshAccrualWithAudit,
  },
}))

vi.mock('../../../server/utils/scope', async importOriginal => ({
  ...await importOriginal<typeof import('../../../server/utils/scope')>(),
  assertBuildingScope,
}))
vi.mock('../../../server/services/audit', () => ({ AuditService: { append: appendAudit } }))

const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as AuthUser
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser
const owner = { id: 'owner-1', app_metadata: { role: 'owner' } } as AuthUser

function fixedCost(overrides: Partial<BuildingFixedCost>): BuildingFixedCost {
  return {
    id: 'fc-1',
    buildingId: 'building-1',
    category: 'rent',
    amount: 10_000_000,
    effectiveFromPeriodYear: 2026,
    effectiveFromPeriodMonth: 1,
    effectiveToPeriodYear: null,
    effectiveToPeriodMonth: null,
    note: null,
    receiptUrl: null,
    receiptSignedUrl: null,
    createdBy: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function expense(overrides: Partial<BuildingExpense>): BuildingExpense {
  return {
    id: 'exp-1',
    buildingId: 'building-1',
    periodYear: 2026,
    periodMonth: 6,
    expenseDate: '2026-06-10',
    category: 'other',
    amount: 500_000,
    payee: null,
    paymentMethod: null,
    note: null,
    fundedBy: 'direct',
    createdBy: null,
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    createdAt: '2026-06-10T00:00:00Z',
    updatedAt: '2026-06-10T00:00:00Z',
    ...overrides,
  }
}

const billing: ReportBillingData = {
  periodId: 'period-1',
  periodStatus: 'closed',
  invoices: [
    {
      id: 'inv-1',
      totalAmount: 5_000_000,
      balanceAmount: 1_000_000,
      collected: 4_000_000,
      charges: [
        { chargeType: 'rent', amount: 3_000_000 },
        { chargeType: 'electricity', amount: 1_500_000 },
        { chargeType: 'water', amount: 500_000 },
      ],
    },
  ],
}

describe('OperationsReportService.getReport', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const { clearOperationsReportCache } = await import('../../../server/services/operations-report/cache')
    clearOperationsReportCache()
    vi.stubGlobal('can', realCan)
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Building 1' })
    assertBuildingScope.mockResolvedValue(undefined)
    listFixedCosts.mockResolvedValue([fixedCost({})])
    listExpenses.mockResolvedValue([
      expense({ category: 'electricity_input', amount: 900_000 }),
      expense({ id: 'exp-2', category: 'water_input', amount: 200_000 }),
      expense({ id: 'exp-3', category: 'repair', amount: 300_000 }),
    ])
    listActiveAllocations.mockResolvedValue([
      { id: 'prepaid-1', name: 'Internet năm', category: 'internet', monthlyAmount: 250_000 },
    ])
    findOrOpenClosure.mockResolvedValue({
      id: 'closure-1',
      buildingId: 'building-1',
      periodYear: 2026,
      periodMonth: 6,
      status: 'closed',
      closeSource: 'manual',
      closedAt: '2026-06-30T16:55:00Z',
      closedBy: 'admin-1',
      reopenedAt: null,
      reopenedBy: null,
      reopenReason: null,
      createdAt: '',
      updatedAt: '',
    })
    closeClosure.mockResolvedValue({
      id: 'closure-1',
      buildingId: 'building-1',
      periodYear: 2026,
      periodMonth: 6,
      status: 'closed',
      closeSource: 'manual',
      closedAt: '2026-06-30T16:55:00Z',
      closedBy: 'admin-1',
      reopenedAt: null,
      reopenedBy: null,
      reopenReason: null,
      createdAt: '',
      updatedAt: '',
    })
    closeWithAccrualAndAudit.mockImplementation(closeClosure)
    reopenClosure.mockResolvedValue({
      id: 'closure-1',
      buildingId: 'building-1',
      periodYear: 2026,
      periodMonth: 6,
      status: 'open',
      closeSource: null,
      closedAt: null,
      closedBy: null,
      reopenedAt: '2026-06-30T17:00:00Z',
      reopenedBy: 'admin-1',
      reopenReason: 'fix expense',
      createdAt: '',
      updatedAt: '',
    })
    reopenWithAudit.mockImplementation(reopenClosure)
    refreshAccrualWithAudit.mockResolvedValue({ id: 'accrual-1' })
    findEffectiveRate.mockResolvedValue({ reserveRatePercent: 5 })
    getReserveFund.mockResolvedValue({
      id: 'fund-1',
      buildingId: 'building-1',
      balance: 100_000,
      createdAt: '',
      transactions: [
        {
          id: 'accrual-1',
          fundId: 'fund-1',
          type: 'deposit',
          source: 'monthly_accrual',
          amount: 250_000,
          date: '2026-06-01',
          periodYear: 2026,
          periodMonth: 6,
          billingPeriodId: 'period-1',
          reserveRatePercent: 5,
          issuedRevenue: 5_000_000,
          linkedExpenseId: null,
          note: null,
          createdBy: 'admin-1',
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
          createdAt: '',
        },
        {
          id: 'deduction-1',
          fundId: 'fund-1',
          type: 'withdrawal',
          source: 'expense_deduction',
          amount: 300_000,
          date: '2026-06-10',
          periodYear: 2026,
          periodMonth: 6,
          billingPeriodId: null,
          reserveRatePercent: null,
          issuedRevenue: null,
          linkedExpenseId: 'exp-3',
          note: null,
          createdBy: 'admin-1',
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
          createdAt: '',
        },
      ],
    })
    fetchFinanceSnapshot.mockResolvedValue(null)
    fetchSnapshot.mockImplementation(async () => {
      const fund = await getReserveFund()
      const rate = await findEffectiveRate()
      return {
        billing,
        otherIncomes: [],
        fixedCosts: await listFixedCosts(),
        expenses: await listExpenses(),
        prepaidItems: await listActiveAllocations(),
        closure: await findOrOpenClosure(),
        reserveTransactions: fund.transactions,
        reserveRate: rate,
      }
    })
  })

  async function run() {
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )
    return OperationsReportService.getReport({} as never, admin, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real' as const,
    })
  }

  it('adds the finance block and keeps legacy metrics unchanged', async () => {
    fetchFinanceSnapshot.mockResolvedValue({
      periodDepositOffset: 0, periodCreditOffset: 0,
      cashInvoicePayments: 4_000_000, cashDepositOffsets: 0,
      depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncomeReceived: 500_000,
      refundsTotal: 0, depositRefunds: 0, depositHeldNow: 1_500_000,
      asOf: '2099-02-01T00:00:00.000Z',
    })
    const report = await run()
    expect(report.finance?.collection.cash).toBe(report.metrics.collectedCash)
    expect(report.finance?.revenue.total).toBe(report.metrics.totalOperatingRevenue)
    expect(report.finance!.collection.depositOffset + report.finance!.collection.creditOffset)
      .toBe(report.metrics.settlementAllocationTotal)
    expect(report.finance?.collection.reconciles).toBe(true)
  })

  it('returns finance null and logs when the finance RPC fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchFinanceSnapshot.mockRejectedValue(new Error('boom'))
    const report = await run()
    expect(report.finance).toBeNull()
    expect(report.metrics.issuedRevenue).toBeGreaterThan(0)
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]![0]).toContain('building-1')
    errorSpy.mockRestore()
  })

  it('returns finance null when the RPC is not deployed', async () => {
    const report = await run()
    expect(report.finance).toBeNull()
    expect(report.metrics.issuedRevenue).toBeGreaterThan(0)
  })

  it('aggregates revenue, expenses, fixed costs and profit metrics', async () => {
    const report = await run()

    expect(report.metrics.issuedRevenue).toBe(5_000_000)
    expect(report.metrics.collectedCash).toBe(4_000_000)
    expect(report.metrics.debt).toBe(1_000_000)

    // Fixed cost (rent, open-ended, started before period) applies.
    expect(report.metrics.fixedCostTotal).toBe(10_000_000)
    // Monthly expenses: 900k + 200k + 300k
    expect(report.metrics.monthlyExpenseTotal).toBe(1_400_000)
    expect(report.metrics.prepaidAllocationTotal).toBe(250_000)
    expect(report.metrics.totalExpense).toBe(11_650_000)

    expect(report.metrics.profitByRevenue).toBe(5_000_000 - 11_650_000)
    expect(report.metrics.profitByCash).toBe(4_000_000 - 11_650_000)
    expect(report.closure.status).toBe('closed')
    expect(report.billingPeriodStatus).toBe('closed')
    expect(report.prepaidItems).toHaveLength(1)
    expect(report.reserveFund).toEqual({
      effectiveRatePercent: 5,
      issuedRevenue: 5_000_000,
      monthlyAccrual: 250_000,
      monthlyAccrualEstimated: 0,
      monthlyAccrualIsEstimated: false,
      monthlyDeduction: 300_000,
      monthlyOtherIncome: 0,
      monthlyBalance: -50_000,
      cumulativeBalance: -50_000,
      cumulativeBalanceIsEstimated: false,
    })
  })


  it('counts each building receipt once and excludes both allocations from the reserve percentage at close', async () => {
    const baseline = await fetchSnapshot()
    const snapshot = {
      ...baseline,
      fixedCosts: [], expenses: [], prepaidItems: [],
      closure: { ...baseline.closure, status: 'open' },
      otherIncomes: [
        { allocationTarget: 'profit', amount: 300_000 },
        { allocationTarget: 'reserve_fund', amount: 800_000 },
      ],
      reserveTransactions: [{
        source: 'other_income', type: 'deposit', amount: 800_000, periodYear: 2026, periodMonth: 6,
      }],
    }
    fetchSnapshot.mockResolvedValue(snapshot)
    const report = await run()
    expect(report.metrics).toMatchObject({
      issuedRevenue: 5_000_000, collectedCash: 4_000_000, debt: 1_000_000,
      otherIncomeTotal: 1_100_000, totalCollectedCash: 5_100_000,
      totalOperatingRevenue: 5_300_000, profitByRevenue: 5_300_000, profitByCash: 4_300_000,
    })
    expect(report.reserveFund).toMatchObject({
      monthlyOtherIncome: 800_000, monthlyAccrualEstimated: 250_000, monthlyBalance: 800_000,
      cumulativeBalance: 800_000,
    })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await OperationsReportService.closeSystem({} as never, {
      building_id: 'building-1', period_year: 2026, period_month: 6,
    })
    expect(closeWithAccrualAndAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      issuedRevenue: 5_000_000, accrualAmount: 250_000,
    }))
  })

  it('separates noncash settlement and deposit refunds from revenue cash and operating expense', async () => {
    const original = await fetchSnapshot()
    fetchSnapshot.mockResolvedValueOnce({ ...original, billing: { ...original.billing, settlementAllocationTotal: 700_000, refundTotal: 250_000 } })
    const report = await run()
    expect(report.metrics).toMatchObject({ collectedCash: 4_000_000, settlementAllocationTotal: 700_000, refundTotal: 250_000, totalExpense: 11_650_000, profitByCash: 4_000_000 - 11_650_000 })
  })

  it('reuses a scoped closed-period report snapshot', async () => {
    const first = await run()
    const second = await run()

    expect(second).toBe(first)
    expect(fetchSnapshot).toHaveBeenCalledTimes(1)
  })

  it('computes utility margins from revenue vs input expenses', async () => {
    const report = await run()

    expect(report.electricity).toEqual({
      collected: 1_500_000,
      input: 900_000,
      margin: 600_000,
    })
    expect(report.water).toEqual({
      collected: 500_000,
      input: 200_000,
      margin: 300_000,
    })
  })

  it('reports incidental invoice revenue under its own Vietnamese label', async () => {
    billing.invoices[0]?.charges.push({ chargeType: 'incidental', amount: 150_000 })
    try {
      const report = await run()
      expect(report.revenueByType).toContainEqual({
        key: 'incidental',
        label: 'Khoản phát sinh',
        amount: 150_000,
      })
    }
    finally {
      billing.invoices[0]?.charges.pop()
    }
  })

  it('excludes fixed costs that ended before the report period', async () => {
    listFixedCosts.mockResolvedValue([
      fixedCost({ effectiveToPeriodYear: 2026, effectiveToPeriodMonth: 3 }),
    ])

    const report = await run()

    expect(report.metrics.fixedCostTotal).toBe(0)
    expect(report.fixedCosts).toHaveLength(0)
  })

  it('enforces read scope on the requested building', async () => {
    await run()
    expect(assertBuildingScope).toHaveBeenCalledWith(
      expect.anything(),
      admin,
      'building-1',
      'read',
    )
  })

  it('does not expose reserve details when user lacks reserve-fund.read', async () => {
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )

    const report = await OperationsReportService.getReport({} as never, manager, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real' as const,
    })

    expect(report.reserveFund).toBeNull()
  })

  it('uses estimated monthly accrual when report is open', async () => {
    findOrOpenClosure.mockResolvedValueOnce({
      id: 'closure-1',
      buildingId: 'building-1',
      periodYear: 2026,
      periodMonth: 6,
      status: 'open',
      closeSource: null,
      closedAt: null,
      closedBy: null,
      reopenedAt: '2026-06-30T17:00:00Z',
      reopenedBy: 'admin-1',
      reopenReason: 'fix expense',
      createdAt: '',
      updatedAt: '',
    })
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )

    const report = await OperationsReportService.getReport({} as never, admin, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real' as const,
    })

    expect(report.reserveFund).toMatchObject({
      monthlyAccrual: 0,
      monthlyAccrualEstimated: 0,
      monthlyAccrualIsEstimated: true,
      cumulativeBalance: -50_000,
      cumulativeBalanceIsEstimated: false,
    })
  })

  it('closes report and refreshes reserve accrual from latest operations profit', async () => {
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )

    const closure = await OperationsReportService.close({} as never, admin, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real' as const,
    })

    expect(closure.status).toBe('closed')
    expect(closeWithAccrualAndAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      closeSource: 'manual',
      closedBy: 'admin-1',
      issuedRevenue: 5_000_000,
      reserveRatePercent: 5,
    }))
    expect(appendAudit).not.toHaveBeenCalled()
  })

  it('denies owner manual close and refresh accrual controls', async () => {
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )

    await expect(
      OperationsReportService.close({} as never, owner, {
        building_id: 'building-1',
        period_year: 2026,
        period_month: 6,
      }),
    ).rejects.toMatchObject({ statusCode: 403 })

    await expect(
      OperationsReportService.refreshReserveAccrual({} as never, owner, {
        building_id: 'building-1',
        period_year: 2026,
        period_month: 6,
      }),
    ).rejects.toMatchObject({ statusCode: 403 })
  })

  it('system close refreshes accrual and marks close source auto', async () => {
    const { OperationsReportService } = await import(
      '../../../server/services/operations-report/report'
    )

    await OperationsReportService.closeSystem({} as never, {
      building_id: 'building-1',
      period_year: 2026,
      period_month: 6,
      data_scope: 'real' as const,
    })

    expect(closeWithAccrualAndAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      closeSource: 'auto',
      closedBy: null,
    }))
    expect(appendAudit).not.toHaveBeenCalled()
  })

  it('audits reserve refresh and report reopen', async () => {
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')

    await OperationsReportService.refreshReserveAccrual({} as never, admin, {
      building_id: 'building-1', period_year: 2026, period_month: 6,
    })
    await OperationsReportService.reopen({} as never, admin, {
      building_id: 'building-1', period_year: 2026, period_month: 6, reason: 'fix expense',
    })

    expect(refreshAccrualWithAudit).toHaveBeenCalledWith(expect.anything(), admin, expect.objectContaining({
      issuedRevenue: 5_000_000,
      reserveRatePercent: 5,
      amount: 0,
    }))
    expect(reopenWithAudit).toHaveBeenCalled()
    expect(appendAudit).not.toHaveBeenCalled()
  })
})

const view = (overrides: Record<string, unknown> = {}) => ({
  building_id: 'building-1', period_year: 2026, period_month: 6, data_scope: 'real' as const, ...overrides,
})
const scopeMismatch = { data: { error: { details: { reason: 'REPORT_DATA_SCOPE_MISMATCH' } } } }

describe('OperationsReportService data scope', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    reportingVersion.value = 1
    const { clearOperationsReportCache } = await import('../../../server/services/operations-report/cache')
    clearOperationsReportCache()
    vi.stubGlobal('can', realCan)
    assertBuildingScope.mockResolvedValue(undefined)
    listFixedCosts.mockResolvedValue([])
    listExpenses.mockResolvedValue([])
    listActiveAllocations.mockResolvedValue([])
    findEffectiveRate.mockResolvedValue({ reserveRatePercent: 5 })
    getReserveFund.mockResolvedValue({ id: 'fund-1', buildingId: 'building-1', balance: 0 })
    findOrOpenClosure.mockResolvedValue({
      id: 'closure-1', buildingId: 'building-1', periodYear: 2026, periodMonth: 6, status: 'closed',
      closeSource: 'manual', closedAt: '2026-06-30T16:55:00Z', closedBy: 'admin-1',
      reopenedAt: null, reopenedBy: null, reopenReason: null, createdAt: '', updatedAt: '',
    })
    fetchFinanceSnapshot.mockResolvedValue(null)
    fetchSnapshot.mockImplementation(async () => ({
      billing,
      otherIncomes: [],
      fixedCosts: [],
      expenses: [],
      prepaidItems: [],
      closure: await findOrOpenClosure(),
      reserveTransactions: [],
      reserveRate: { reserveRatePercent: 5 },
    }))
  })

  it('rejects a QA building under the default real scope before reading the snapshot', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'QA copy', isQa: true })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, admin, view()))
      .rejects.toMatchObject({ statusCode: 409, ...scopeMismatch })
    expect(fetchSnapshot).not.toHaveBeenCalled()
  })

  it('rejects a real building under the qa scope', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'Real', isQa: false })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, admin, view({ data_scope: 'qa' })))
      .rejects.toMatchObject({ statusCode: 409, ...scopeMismatch })
    expect(fetchSnapshot).not.toHaveBeenCalled()
  })

  it.each([
    [true, 'qa'], [true, 'all'], [false, 'real'], [false, 'all'],
  ] as const)('serves isQa=%s under %s and reports the flag', async (isQa, dataScope) => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    const report = await OperationsReportService.getReport({} as never, admin, view({ data_scope: dataScope }))
    expect(report.isQaBuilding).toBe(isQa)
  })

  it.each(['qa', 'all'] as const)('rejects a non-admin under the %s scope before any read', async (dataScope) => {
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, manager, view({ data_scope: dataScope })))
      .rejects.toMatchObject({ statusCode: 403, message: 'Chỉ quản trị viên được xem dữ liệu QA.' })
    expect(findBuildingById).not.toHaveBeenCalled()
    expect(fetchSnapshot).not.toHaveBeenCalled()
  })

  it('still enforces building scope before the data-scope gate', async () => {
    assertBuildingScope.mockRejectedValueOnce(Object.assign(new Error('Không tìm thấy'), { statusCode: 404 }))
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'QA', isQa: true })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await expect(OperationsReportService.getReport({} as never, manager, view())).rejects.toMatchObject({ statusCode: 404 })
  })

  it('recomputes a cached closed report after a data version bump', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa: false })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    await OperationsReportService.getReport({} as never, admin, view())
    await OperationsReportService.getReport({} as never, admin, view())
    expect(fetchSnapshot).toHaveBeenCalledTimes(1)
    reportingVersion.value += 1
    await OperationsReportService.getReport({} as never, admin, view())
    expect(fetchSnapshot).toHaveBeenCalledTimes(2)
  })

  it('recomputes after invalidateOperationsReport bumps the version', async () => {
    findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa: false })
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    const { invalidateOperationsReport } = await import('../../../server/services/operations-report/cache')
    await OperationsReportService.getReport({} as never, admin, view())
    const before = reportingVersion.value
    invalidateOperationsReport('building-1')
    expect(reportingVersion.value).toBe(before + 1)
    await OperationsReportService.getReport({} as never, admin, view())
    expect(fetchSnapshot).toHaveBeenCalledTimes(2)
  })

  it('expires a closed report after five minutes', async () => {
    vi.useFakeTimers()
    try {
      findBuildingById.mockResolvedValue({ id: 'building-1', name: 'B', isQa: false })
      const { OperationsReportService } = await import('../../../server/services/operations-report/report')
      await OperationsReportService.getReport({} as never, admin, view())
      vi.advanceTimersByTime(300_001)
      await OperationsReportService.getReport({} as never, admin, view())
      expect(fetchSnapshot).toHaveBeenCalledTimes(2)
    }
    finally {
      vi.useRealTimers()
    }
  })
})
