import { describe, expect, it } from 'vitest'
import { computeBuildingFinance, toSafeVnd, vietnamDateOfInstant } from '../../../server/domains/finance/rules'
import type { BiBuildingKey } from '../../__fixtures__/property/finance'
import { BI_AS_OF, BI_CANONICAL, BI_FINANCE_EXPECTED, toReceivableInputs } from '../../__fixtures__/property/finance'
import type { ReceivableInvoice } from '~/types/finance'

const KEYS: BiBuildingKey[] = ['vinhTan', 'thaoDien', 'binhThanh']
const DEC = { year: 2026, month: 12 }

function compute(key: BiBuildingKey, today = BI_AS_OF, period = DEC) {
  return computeBuildingFinance({ period, today, ...toReceivableInputs(key) })
}

function invoice(over: Partial<ReceivableInvoice> = {}): ReceivableInvoice {
  return { id: 'i1', status: 'issued', periodYear: 2026, periodMonth: 12, totalVnd: 1_000_000, balanceVnd: 1_000_000, overdueDate: '2026-12-25', ...over }
}

describe('computeBuildingFinance', () => {
  it('counts a this-month payment on an earlier invoice that is now fully paid', () => {
    const base = toReceivableInputs('vinhTan')
    const paidOff = {
      invoiceId: 'nov-paid', amountVnd: 2_000_000, paidAt: '2026-12-03T03:00:00.000Z', deleted: false,
      invoicePeriodYear: 2026, invoicePeriodMonth: 11, invoiceStatus: 'paid',
    }
    const before = computeBuildingFinance({ period: DEC, today: BI_AS_OF, ...base })
    const after = computeBuildingFinance({ period: DEC, today: BI_AS_OF, invoices: base.invoices, payments: [...base.payments, paidOff] })
    expect(after.finance!.netCollectedVnd).toBe(before.finance!.netCollectedVnd + 2_000_000)
    expect(after.finance!.openingBalanceVnd).toBe(before.finance!.openingBalanceVnd + 2_000_000)
    expect(after.finance!.closingBalanceVnd).toBe(before.finance!.closingBalanceVnd)
    expect(after.reconciles).toBe(true)
  })

  it('ignores a this-month payment on a future-period invoice', () => {
    const base = toReceivableInputs('vinhTan')
    const future = { invoiceId: 'jan', amountVnd: 1_000, paidAt: '2026-12-03T03:00:00.000Z', deleted: false, invoicePeriodYear: 2027, invoicePeriodMonth: 1, invoiceStatus: 'paid' }
    const result = computeBuildingFinance({ period: DEC, today: BI_AS_OF, invoices: base.invoices, payments: [...base.payments, future] })
    expect(result.finance).toEqual(BI_FINANCE_EXPECTED.vinhTan)
  })

  it('never hides overdue behind null even when balances cancel out', () => {
    const { finance } = computeBuildingFinance({
      period: DEC,
      today: BI_AS_OF,
      invoices: [
        invoice({ id: 'late', periodMonth: 10, balanceVnd: 100, totalVnd: 100, overdueDate: '2026-11-05' }),
        invoice({ id: 'credit', periodMonth: 10, balanceVnd: -100, totalVnd: -100, overdueDate: null }),
      ],
      payments: [],
    })
    expect(finance).not.toBeNull()
    expect(finance!.overdueCount).toBe(1)
  })

  it.each(KEYS)('matches BI_FINANCE_EXPECTED for %s', (key) => {
    expect(compute(key).finance).toEqual(BI_FINANCE_EXPECTED[key])
  })

  it('totals closing balance across buildings to BI_CANONICAL.outstandingVnd', () => {
    const sum = KEYS.reduce((a, k) => a + compute(k).finance!.closingBalanceVnd, 0)
    expect(sum).toBe(18_200_000)
    expect(sum).toBe(BI_CANONICAL.outstandingVnd)
  })

  it.each(KEYS)('reconciles opening + billed - collected to closing for %s', (key) => {
    const { finance, reconciles } = compute(key)
    expect(reconciles).toBe(true)
    expect(finance!.openingBalanceVnd + finance!.netBilledVnd - finance!.netCollectedVnd).toBe(finance!.closingBalanceVnd)
  })

  it('BI-06 at 2027-01-10: Binh Thanh carries December debt into January', () => {
    const { finance, reconciles } = compute('binhThanh', '2027-01-10', { year: 2027, month: 1 })
    expect(finance).toEqual({
      openingBalanceVnd: 5_000_000,
      netBilledVnd: 0,
      netCollectedVnd: 0,
      closingBalanceVnd: 5_000_000,
      overdueVnd: 5_000_000,
      overdueCount: 2,
    })
    expect(reconciles).toBe(true)
  })

  it('excludes void and counts the reissue once', () => {
    expect(compute('thaoDien').finance!.netBilledVnd).toBe(3_500_000)
  })

  it('buckets payments by Vietnam date', () => {
    const base = { period: DEC, today: BI_AS_OF, invoices: [invoice({ balanceVnd: 0 })] }
    const at = (paidAt: string) => computeBuildingFinance({
      ...base,
      payments: [{ invoiceId: 'i1', amountVnd: 1_000_000, paidAt, deleted: false }],
    }).finance!
    expect(vietnamDateOfInstant('2026-11-30T17:30:00Z')).toBe('2026-12-01')
    expect(at('2026-11-30T17:30:00Z').netCollectedVnd).toBe(1_000_000)
    expect(at('2026-11-30T16:30:00Z').netCollectedVnd).toBe(0)
  })

  it('ignores deleted payments', () => {
    const { finance } = computeBuildingFinance({
      period: DEC,
      today: BI_AS_OF,
      invoices: [invoice()],
      payments: [{ invoiceId: 'i1', amountVnd: 500_000, paidAt: '2026-12-10T03:00:00Z', deleted: true }],
    })
    expect(finance!.netCollectedVnd).toBe(0)
  })

  it('counts deposit-funded payments as collected (D-12)', () => {
    // Funding source is not part of the input: every non-deleted payment counts.
    const { finance, reconciles } = computeBuildingFinance({
      period: DEC,
      today: BI_AS_OF,
      invoices: [invoice({ balanceVnd: 400_000 })],
      payments: [{ invoiceId: 'i1', amountVnd: 600_000, paidAt: '2026-12-10T03:00:00Z', deleted: false }],
    })
    expect(finance!.netCollectedVnd).toBe(600_000)
    expect(reconciles).toBe(true)
  })

  it.each(KEYS)('overdue is a subset of closing for %s on every day to 2027-01-31', (key) => {
    const inputs = toReceivableInputs(key)
    const cursor = new Date('2026-12-01T00:00:00Z')
    while (cursor.toISOString().slice(0, 10) <= '2027-01-31') {
      const day = cursor.toISOString().slice(0, 10)
      const period = day < '2027-01-01' ? DEC : { year: 2027, month: 1 }
      const { finance } = computeBuildingFinance({ period, today: day, ...inputs })
      expect(finance!.overdueVnd).toBeLessThanOrEqual(finance!.closingBalanceVnd)
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
  })

  it('flags a mismatch without fixing it', () => {
    const inputs = toReceivableInputs('vinhTan')
    const invoices = inputs.invoices.map(i => i.id.endsWith('102-202612') ? { ...i, balanceVnd: i.balanceVnd + 1 } : i)
    expect(invoices).not.toEqual(inputs.invoices)
    const { finance, reconciles } = computeBuildingFinance({ period: DEC, today: BI_AS_OF, invoices, payments: inputs.payments })
    expect(reconciles).toBe(false)
    expect(finance!.closingBalanceVnd).toBe(6_200_001)
  })

  it('returns null when nothing is in scope', () => {
    expect(computeBuildingFinance({ period: DEC, today: BI_AS_OF, invoices: [], payments: [] }).finance).toBeNull()
    expect(computeBuildingFinance({
      period: DEC,
      today: BI_AS_OF,
      invoices: [invoice({ periodMonth: 10, balanceVnd: 0 }), invoice({ id: 'v', status: 'void', balanceVnd: 0 })],
      payments: [{ invoiceId: 'i1', amountVnd: 1_000_000, paidAt: '2026-10-10T03:00:00Z', deleted: false }],
    }).finance).toBeNull()
  })

  it('returns zeros, not null, when billed and fully collected in the period', () => {
    const { finance, reconciles } = computeBuildingFinance({
      period: DEC,
      today: BI_AS_OF,
      invoices: [invoice({ balanceVnd: 0, status: 'paid' })],
      payments: [{ invoiceId: 'i1', amountVnd: 1_000_000, paidAt: '2026-12-10T03:00:00Z', deleted: false }],
    })
    expect(finance).toEqual({
      openingBalanceVnd: 0, netBilledVnd: 1_000_000, netCollectedVnd: 1_000_000, closingBalanceVnd: 0, overdueVnd: 0, overdueCount: 0,
    })
    expect(reconciles).toBe(true)
  })
})

describe('toSafeVnd', () => {
  it('accepts safe integers and integer strings', () => {
    expect(toSafeVnd('1000')).toBe(1000)
    expect(toSafeVnd(42)).toBe(42)
  })
  it.each([1.5, 2 ** 53, 'abc', null, undefined, '1.5', Number.NaN])('rejects %s', (v) => {
    expect(() => toSafeVnd(v)).toThrow(RangeError)
  })
})
