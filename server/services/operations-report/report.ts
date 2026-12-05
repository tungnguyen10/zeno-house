import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type {
  OperationsBreakdownEntry,
  OperationsReport,
  OperationsReportCloseSource,
  OperationsReportClosure,
  ReserveFundSummary,
  ReserveFundTransaction,
} from '~/types/operations-report'
import type {
  OperationsReportCloseInput,
  OperationsReportViewQuery,
  OperationsReportReopenInput,
} from '~/utils/validators/operations-report'
import {
  EXPENSE_CATEGORY_LABELS,
  FIXED_COST_CATEGORY_LABELS,
  REVENUE_CHARGE_TYPES,
  type ExpenseCategory,
  type FixedCostCategory,
} from '~/utils/constants/operations-report'
import { BuildingRepository } from '../../repositories/buildings'
import { OperationsReportPeriodRepository } from '../../repositories/operations-report/periods'
import { OperationsReportRepository } from '../../repositories/operations-report/report'
import { calculateAccrualAmount, computeAccrualFormula, fixedCostApplies } from '../../utils/billing/accrual-formula'
import { computeAccrualInputs } from './accrual'
import { buildFinanceMetrics } from './finance-metrics'
import { ReserveFundService } from './reserve-funds'
import { assertBuildingScope, assertReportingScopeAllowed } from '../../utils/scope'
import { getReportingDataVersion } from '../../utils/reporting-data-version'
import { matchesDataScope } from '~/utils/data-scope'
import {
  cacheOperationsReport,
  getCachedOperationsReport,
  invalidateOperationsReport,
  operationsReportCacheKey,
} from './cache'

const REVENUE_LABELS: Record<string, string> = {
  rent: 'Tiền phòng',
  electricity: 'Điện thu khách',
  water: 'Nước thu khách',
  service: 'Dịch vụ',
  incidental: 'Khoản phát sinh',
  discount: 'Giảm giá',
  surcharge: 'Phụ thu',
  adjustment: 'Điều chỉnh',
  other: 'Khác',
}

function sumReserveTransactions(transactions: ReserveFundTransaction[]): number {
  return transactions.reduce(
    (sum, tx) => sum + (tx.type === 'deposit' ? tx.amount : -tx.amount),
    0,
  )
}

async function buildReserveSummary(
  transactions: ReserveFundTransaction[],
  effectiveRate: number,
  periodYear: number,
  periodMonth: number,
  closure: OperationsReportClosure,
  issuedRevenue: number,
  issuedProfitByRevenue: number,
): Promise<ReserveFundSummary> {
  const monthlyTransactions = transactions.filter(
    tx => tx.periodYear === periodYear && tx.periodMonth === periodMonth && !tx.voidedAt,
  )
  const accrual = monthlyTransactions.find(tx => tx.source === 'monthly_accrual')
  const monthlyDeduction = monthlyTransactions
    .filter(tx => tx.source === 'expense_deduction')
    .reduce((sum, tx) => sum + tx.amount, 0)
  const monthlyOtherIncome = monthlyTransactions
    .filter(tx => tx.source === 'other_income')
    .reduce((sum, tx) => sum + tx.amount, 0)
  const isClosedReport = closure.status === 'closed'
  const appliedAccrual = isClosedReport ? accrual : null
  const effectiveRatePercent = accrual?.reserveRatePercent ?? effectiveRate
  const monthlyAccrualEstimated = calculateAccrualAmount(issuedProfitByRevenue, effectiveRatePercent)
  const monthlyAccrualIsEstimated = !appliedAccrual
  const cumulativeBalance = sumReserveTransactions(transactions.filter(tx => !tx.voidedAt))
  const monthlyAccrual = appliedAccrual?.amount ?? 0
  return {
    effectiveRatePercent,
    issuedRevenue: appliedAccrual?.issuedRevenue ?? issuedRevenue,
    monthlyAccrual,
    monthlyAccrualEstimated,
    monthlyAccrualIsEstimated,
    monthlyDeduction,
    monthlyOtherIncome,
    monthlyBalance: monthlyOtherIncome + monthlyAccrual - monthlyDeduction,
    cumulativeBalance,
    cumulativeBalanceIsEstimated: false,
  }
}

async function assertBuildingReadable(
  event: H3Event,
  user: AuthUser,
  buildingId: string,
  mode: 'read' | 'write',
) {
  const building = await BuildingRepository.findById(event, buildingId)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  await assertBuildingScope(event, user, buildingId, mode)
  return building
}

function assertDataScope(isQa: boolean, dataScope: OperationsReportViewQuery['data_scope']) {
  if (matchesDataScope(isQa, dataScope)) return
  throwConflict(
    isQa
      ? 'Tòa nhà này là tòa QA. Chọn phạm vi “Dữ liệu QA” hoặc “Tất cả” để xem báo cáo.'
      : 'Tòa nhà này chứa dữ liệu thật. Chọn phạm vi “Dữ liệu thật” hoặc “Tất cả” để xem báo cáo.',
    { reason: 'REPORT_DATA_SCOPE_MISMATCH' },
  )
}

async function closeReportPeriod(
  event: H3Event,
  user: AuthUser | null,
  query: OperationsReportCloseInput,
  closeSource: OperationsReportCloseSource,
): Promise<OperationsReportClosure> {
  if (user) {
    if (!can(user, 'operations-report.close')) throwForbidden('Không có quyền chốt báo cáo vận hành')
    await assertBuildingReadable(event, user, query.building_id, 'write')
  }
  else {
    const building = await BuildingRepository.findById(event, query.building_id)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
  }

  const inputs = await computeAccrualInputs(event, query.building_id, query.period_year, query.period_month)
  return OperationsReportPeriodRepository.closeWithAccrualAndAudit(event, {
    buildingId: query.building_id,
    periodYear: query.period_year,
    periodMonth: query.period_month,
    billingPeriodId: inputs.billingPeriodId,
    issuedRevenue: inputs.issuedRevenue,
    reserveRatePercent: inputs.reserveRatePercent,
    accrualAmount: inputs.accrualAmount,
    closeSource,
    closedBy: user?.id ?? null,
  })
}

export const OperationsReportService = {
  async getReport(
    event: H3Event,
    user: AuthUser,
    query: OperationsReportViewQuery,
  ): Promise<OperationsReport> {
    if (!can(user, 'operations-report.read')) throwForbidden('Không có quyền xem báo cáo vận hành')
    assertReportingScopeAllowed(user, query.data_scope)

    const building = await assertBuildingReadable(event, user, query.building_id, 'read')
    const isQaBuilding = building.isQa === true
    assertDataScope(isQaBuilding, query.data_scope)

    // Captured before any read so a concurrent write cannot be cached under the new version.
    const version = getReportingDataVersion()
    const includeReserveFund = can(user, 'reserve-fund.read')
    const cacheKey = operationsReportCacheKey(
      query.building_id,
      query.period_year,
      query.period_month,
      includeReserveFund,
      version,
    )
    const cached = getCachedOperationsReport(cacheKey)
    if (cached) return cached

    const [snapshot, financeRaw] = await Promise.all([
      OperationsReportRepository.fetchSnapshot(
        event, query.building_id, query.period_year, query.period_month,
      ),
      OperationsReportRepository.fetchFinanceSnapshot(
        event, query.building_id, query.period_year, query.period_month,
      ).catch((error: unknown) => {
        console.error(
          `[operations-report] finance snapshot failed building=${query.building_id} period=${query.period_year}-${query.period_month}`,
          (error as { message?: string })?.message ?? 'unknown error',
        )
        return null
      }),
    ])
    const { billing, fixedCosts: allFixedCosts, expenses, prepaidItems, closure } = snapshot

    // --- Revenue ---------------------------------------------------------
    const issuedRevenue = billing.invoices.reduce((s, inv) => s + inv.totalAmount, 0)
    const collectedCash = billing.invoices.reduce((s, inv) => s + inv.collected, 0)
    const otherIncomes = snapshot.otherIncomes
    let otherIncomeProfitTotal = 0
    let otherIncomeReserveTotal = 0
    for (const income of otherIncomes) {
      if (income.allocationTarget === 'profit') otherIncomeProfitTotal += income.amount
      else otherIncomeReserveTotal += income.amount
    }
    const otherIncomeTotal = otherIncomeProfitTotal + otherIncomeReserveTotal
    const totalOperatingRevenue = issuedRevenue + otherIncomeProfitTotal
    const debt = billing.invoices.reduce((s, inv) => s + inv.balanceAmount, 0)

    const revenueMap = new Map<string, number>()
    for (const inv of billing.invoices) {
      for (const charge of inv.charges) {
        const key = (REVENUE_CHARGE_TYPES as readonly string[]).includes(charge.chargeType)
          ? charge.chargeType
          : 'other'
        revenueMap.set(key, (revenueMap.get(key) ?? 0) + charge.amount)
      }
    }
    const revenueByType: OperationsBreakdownEntry[] = [...revenueMap.entries()].map(
      ([key, amount]) => ({ key, label: REVENUE_LABELS[key] ?? key, amount }),
    )

    // --- Fixed costs (applicable to this period) -------------------------
    const applicableFixedCosts = allFixedCosts.filter(c => fixedCostApplies(c, query.period_year, query.period_month))
    const fixedCostMap = new Map<string, number>()
    for (const cost of applicableFixedCosts) {
      fixedCostMap.set(cost.category, (fixedCostMap.get(cost.category) ?? 0) + cost.amount)
    }
    const fixedCostByCategory: OperationsBreakdownEntry[] = [...fixedCostMap.entries()].map(
      ([key, amount]) => ({
        key,
        label: FIXED_COST_CATEGORY_LABELS[key as FixedCostCategory] ?? key,
        amount,
      }),
    )

    // --- Monthly expenses ------------------------------------------------
    // Exclude reserve-funded expenses from operation profit calculation
    // (they're paid from reserve fund, tracked separately)
    const directExpenses = expenses.filter(e => e.fundedBy !== 'reserve_fund')
    const expenseMap = new Map<string, number>()
    for (const exp of directExpenses) {
      expenseMap.set(exp.category, (expenseMap.get(exp.category) ?? 0) + exp.amount)
    }
    const expenseByCategory: OperationsBreakdownEntry[] = [...expenseMap.entries()].map(
      ([key, amount]) => ({
        key,
        label: EXPENSE_CATEGORY_LABELS[key as ExpenseCategory] ?? key,
        amount,
      }),
    )

    const {
      fixedCostTotal,
      directMonthlyExpenseTotal: monthlyExpenseTotal,
      prepaidAllocationTotal,
      totalExpense,
    } = computeAccrualFormula({
      periodYear: query.period_year,
      periodMonth: query.period_month,
      invoiceTotals: billing.invoices.map(inv => inv.totalAmount),
      fixedCosts: allFixedCosts,
      expenses,
      prepaidMonthlyAmounts: prepaidItems.map(item => item.monthlyAmount),
      reserveRatePercent: 0,
    })
    const reserveFund = includeReserveFund
      ? await buildReserveSummary(
          snapshot.reserveTransactions,
          snapshot.reserveRate?.reserveRatePercent ?? 0,
          query.period_year,
          query.period_month,
          closure,
          issuedRevenue,
          issuedRevenue - totalExpense,
        )
      : null

    // --- Utility margins -------------------------------------------------
    const electricityCollected = revenueMap.get('electricity') ?? 0
    const electricityInput = expenseMap.get('electricity_input') ?? 0
    const waterCollected = revenueMap.get('water') ?? 0
    const waterInput = expenseMap.get('water_input') ?? 0

    const report: OperationsReport = {
      buildingId: query.building_id,
      periodYear: query.period_year,
      periodMonth: query.period_month,
      billingPeriodStatus: billing.periodStatus,
      closure,
      metrics: {
        issuedRevenue,
        collectedCash,
        otherIncomeProfitTotal,
        otherIncomeReserveTotal,
        otherIncomeTotal,
        totalCollectedCash: collectedCash + otherIncomeTotal,
        totalOperatingRevenue,
        settlementAllocationTotal: billing.settlementAllocationTotal ?? 0,
        refundTotal: billing.refundTotal ?? 0,
        debt,
        fixedCostTotal,
        monthlyExpenseTotal,
        prepaidAllocationTotal,
        totalExpense,
        profitByRevenue: totalOperatingRevenue - totalExpense,
        profitByCash: collectedCash + otherIncomeProfitTotal - totalExpense,
      },
      otherIncomes,
      revenueByType,
      expenseByCategory,
      fixedCostByCategory,
      electricity: {
        collected: electricityCollected,
        input: electricityInput,
        margin: electricityCollected - electricityInput,
      },
      water: {
        collected: waterCollected,
        input: waterInput,
        margin: waterCollected - waterInput,
      },
      reserveFund,
      isQaBuilding,
      finance: financeRaw
        ? buildFinanceMetrics({ issuedRevenue, otherIncomeProfitTotal, collectedCash, debt }, financeRaw)
        : null,
      fixedCosts: applicableFixedCosts,
      expenses,
      prepaidItems,
    }
    cacheOperationsReport(cacheKey, report)
    return report
  },

  async refreshReserveAccrual(
    event: H3Event,
    user: AuthUser,
    query: OperationsReportCloseInput,
  ) {
    if (!can(user, 'reserve-fund.refresh-accrual')) {
      throwForbidden('Không có quyền cập nhật quỹ dự phòng')
    }
    await assertBuildingReadable(event, user, query.building_id, 'write')
    const inputs = await computeAccrualInputs(event, query.building_id, query.period_year, query.period_month)
    const transaction = await ReserveFundService.refreshAccrualWithAudit(event, user, {
      buildingId: query.building_id,
      periodYear: query.period_year,
      periodMonth: query.period_month,
      billingPeriodId: inputs.billingPeriodId,
      issuedRevenue: inputs.issuedRevenue,
      reserveRatePercent: inputs.reserveRatePercent,
      amount: inputs.accrualAmount,
    })
    invalidateOperationsReport(query.building_id)
    return transaction
  },

  async close(
    event: H3Event,
    user: AuthUser,
    input: OperationsReportCloseInput,
  ): Promise<OperationsReportClosure> {
    const closure = await closeReportPeriod(event, user, input, 'manual')
    invalidateOperationsReport(input.building_id)
    return closure
  },

  async closeSystem(
    event: H3Event,
    input: OperationsReportCloseInput,
  ): Promise<OperationsReportClosure> {
    const closure = await closeReportPeriod(event, null, input, 'auto')
    invalidateOperationsReport(input.building_id)
    return closure
  },

  async reopen(
    event: H3Event,
    user: AuthUser,
    input: OperationsReportReopenInput,
  ): Promise<OperationsReportClosure> {
    if (!can(user, 'operations-report.reopen')) throwForbidden('Không có quyền mở lại báo cáo vận hành')
    await assertBuildingReadable(event, user, input.building_id, 'write')
    const closure = await OperationsReportPeriodRepository.reopenWithAudit(event, {
      buildingId: input.building_id,
      periodYear: input.period_year,
      periodMonth: input.period_month,
      reopenedBy: user.id,
      reason: input.reason,
    })
    invalidateOperationsReport(input.building_id)
    return closure
  },
}
