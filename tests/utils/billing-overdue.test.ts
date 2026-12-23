import { describe, expect, it } from 'vitest'
import { isOverdueInvoice, overdueInvoiceFilter, PAYABLE_INVOICE_STATUSES } from '~/utils/billing/overdue'

const base = { status: 'issued', balance: 1_000_000, overdueDate: '2026-12-18' }

describe('isOverdueInvoice', () => {
  it('is true for a part-paid invoice past its overdue date', () => {
    expect(isOverdueInvoice({ ...base, status: 'partial' }, '2026-12-19')).toBe(true)
  })
  it('is true for an issued invoice past its overdue date', () => {
    expect(isOverdueInvoice(base, '2026-12-19')).toBe(true)
  })
  it('is false when the overdue date equals today', () => {
    expect(isOverdueInvoice({ ...base, overdueDate: '2026-12-19' }, '2026-12-19')).toBe(false)
  })
  it.each(['paid', 'void', 'draft'])('is false for %s', (status) => {
    expect(isOverdueInvoice({ ...base, status }, '2026-12-19')).toBe(false)
  })
  it('is false without a balance or an overdue date', () => {
    expect(isOverdueInvoice({ ...base, balance: 0 }, '2026-12-19')).toBe(false)
    expect(isOverdueInvoice({ ...base, overdueDate: null }, '2026-12-19')).toBe(false)
  })
})

describe('overdueInvoiceFilter', () => {
  it('builds the PostgREST branch from the payable statuses', () => {
    expect(PAYABLE_INVOICE_STATUSES).toEqual(['issued', 'partial', 'overdue'])
    expect(overdueInvoiceFilter('2026-12-19'))
      .toBe('and(status.in.(issued,partial,overdue),overdue_date.lt.2026-12-19,balance_amount.gt.0)')
  })
  it('rejects a malformed date', () => {
    expect(() => overdueInvoiceFilter('19/12/2026')).toThrow(RangeError)
  })
})
