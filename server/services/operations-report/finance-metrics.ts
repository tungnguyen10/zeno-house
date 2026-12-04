import type { OperationsFinanceMetrics } from '~/types/operations-report'
import type { OperationsReportFinanceSnapshot } from '../../repositories/operations-report/report'

export interface FinanceBase {
  issuedRevenue: number
  otherIncomeProfitTotal: number
  collectedCash: number
  debt: number
}

/** D-07 formulas; see docs/changes/zeno-house-v2-optimization/wave-3-plan.md "Metric formulas". */
export function buildFinanceMetrics(base: FinanceBase, raw: OperationsReportFinanceSnapshot): OperationsFinanceMetrics {
  const cashIn = raw.cashInvoicePayments + raw.depositReceipts + raw.otherContractReceipts + raw.otherIncomeReceived
  const settled = base.collectedCash + raw.periodDepositOffset + raw.periodCreditOffset + base.debt
  return {
    revenue: {
      issued: base.issuedRevenue,
      otherIncomeProfit: base.otherIncomeProfitTotal,
      total: base.issuedRevenue + base.otherIncomeProfitTotal,
    },
    collection: {
      cash: base.collectedCash,
      depositOffset: raw.periodDepositOffset,
      creditOffset: raw.periodCreditOffset,
      outstanding: base.debt,
      reconciles: settled === base.issuedRevenue,
    },
    cashFlow: {
      invoiceCash: raw.cashInvoicePayments,
      depositReceipts: raw.depositReceipts,
      otherContractReceipts: raw.otherContractReceipts,
      otherIncome: raw.otherIncomeReceived,
      cashIn,
      refunds: raw.refundsTotal,
      net: cashIn - raw.refundsTotal,
    },
    deposit: {
      received: raw.depositReceipts,
      appliedToCharges: raw.cashDepositOffsets,
      refunded: raw.depositRefunds,
      heldNow: raw.depositHeldNow,
      heldAsOf: raw.asOf,
    },
  }
}
