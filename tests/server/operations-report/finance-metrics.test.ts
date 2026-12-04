import { describe, expect, it } from 'vitest'
import { buildFinanceMetrics } from '../../../server/services/operations-report/finance-metrics'

const raw = {
  periodDepositOffset: 1_500_000, periodCreditOffset: 0,
  cashInvoicePayments: 1_800_000, cashDepositOffsets: 1_500_000,
  depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncomeReceived: 500_000,
  refundsTotal: 2_000_000, depositRefunds: 2_000_000, depositHeldNow: 1_500_000,
  asOf: '2099-02-01T00:00:00.000Z',
}
const base = { issuedRevenue: 3_000_000, otherIncomeProfitTotal: 300_000, collectedCash: 1_000_000, debt: 500_000 }

describe('buildFinanceMetrics (D-07)', () => {
  it('separates revenue, collection, cash flow and deposit', () => {
    expect(buildFinanceMetrics(base, raw)).toEqual({
      revenue: { issued: 3_000_000, otherIncomeProfit: 300_000, total: 3_300_000 },
      collection: { cash: 1_000_000, depositOffset: 1_500_000, creditOffset: 0, outstanding: 500_000, reconciles: true },
      cashFlow: {
        invoiceCash: 1_800_000, depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncome: 500_000,
        cashIn: 7_300_000, refunds: 2_000_000, net: 5_300_000,
      },
      deposit: { received: 5_000_000, appliedToCharges: 1_500_000, refunded: 2_000_000, heldNow: 1_500_000, heldAsOf: raw.asOf },
    })
  })

  it('never counts a deposit offset as cash in', () => {
    const withOffset = buildFinanceMetrics(base, raw)
    const withoutOffset = buildFinanceMetrics(base, { ...raw, cashDepositOffsets: 0 })
    expect(withOffset.cashFlow).toEqual(withoutOffset.cashFlow)
    expect(withOffset.deposit.appliedToCharges).toBe(1_500_000)
  })

  it('flags invoice totals that do not reconcile', () => {
    expect(buildFinanceMetrics({ ...base, debt: 400_000 }, raw).collection.reconciles).toBe(false)
  })

  it('handles an empty month', () => {
    const zero = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'number' ? 0 : v])) as typeof raw
    const m = buildFinanceMetrics({ issuedRevenue: 0, otherIncomeProfitTotal: 0, collectedCash: 0, debt: 0 }, zero)
    expect(m.cashFlow.net).toBe(0)
    expect(m.collection.reconciles).toBe(true)
  })
})
