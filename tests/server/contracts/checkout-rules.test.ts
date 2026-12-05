import { describe, expect, it } from 'vitest'
import { calculateCheckoutTotals } from '../../../app/utils/checkout'
import { checkoutDraftSchema, checkoutRefundSchema, checkoutConfirmSchema, checkoutChargeModesSchema, checkoutDepositShortfallAckSchema } from '../../../app/utils/validators/checkout'
import { mapCheckoutBundle, mapCheckoutPreview } from '../../../app/utils/mappers/checkout'

describe('checkout money conservation', () => {
  it('includes prorated rent and final charges before calculating held deposit', () => {
    expect(calculateCheckoutTotals({ depositHeld: 5_000_000, creditHeld: 0, existingDebt: 200_000, finalChargesTotal: 1_096_000 }))
      .toEqual({ totalDue: 1_296_000, refundDue: 3_704_000, additionalDue: 0, creditApplied: 0, depositApplied: 1_296_000 })
  })
  it('uses approved credit before deposits and preserves exact balances', () => {
    expect(calculateCheckoutTotals({ depositHeld: 100_001, creditHeld: 30_001, existingDebt: 50_003, finalChargesTotal: 0 }))
      .toEqual({ totalDue: 50_003, refundDue: 79_999, additionalDue: 0, creditApplied: 30_001, depositApplied: 20_002 })
  })
  it('leaves debt when held funds are insufficient', () => {
    expect(calculateCheckoutTotals({ depositHeld: 100, creditHeld: 20, existingDebt: 250, finalChargesTotal: 50 }).additionalDue).toBe(180)
  })
  it.each([-1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER])('rejects unsafe money %s', (amount) => {
    expect(() => calculateCheckoutTotals({ depositHeld: amount, creditHeld: 0, existingDebt: 0, finalChargesTotal: 0 })).toThrow()
  })
})

describe('checkout boundary validation', () => {
  const input = { actual_return_date: '2026-10-01', reason: 'Trả phòng', electricity: { reading: 500 } }
  it('accepts a real ISO date and metered handover', () => {
    expect(checkoutDraftSchema.safeParse(input).success).toBe(true)
  })
  it.each(['2026-02-30', '2026-13-01', '01/10/2026'])('rejects invalid calendar date %s', (date) => {
    expect(checkoutDraftSchema.safeParse({ ...input, actual_return_date: date }).success).toBe(false)
  })
  it('requires a reason when overriding consumption, including zero', () => {
    expect(checkoutDraftSchema.safeParse({ ...input, electricity: { reading: 0, usageOverride: 0 } }).success).toBe(false)
    expect(checkoutDraftSchema.safeParse({ ...input, electricity: { reading: 0, usageOverride: 0, reason: 'Đổi đồng hồ' } }).success).toBe(true)
  })
  it('rejects client-supplied totals', () => {
    expect(checkoutConfirmSchema.safeParse({ operation_id: 'a', snapshot_hash: 'abc', amount: 42 }).success).toBe(false)
  })
  it('rejects zero or fractional refunds', () => {
    const refund = { operation_id: 'dc7a4269-7888-4fa8-8a23-30d36431af37', paid_at: '2026-10-01', payment_method: 'Chuyển khoản' }
    expect(checkoutRefundSchema.safeParse({ ...refund, amount: 0 }).success).toBe(false)
    expect(checkoutRefundSchema.safeParse({ ...refund, amount: 1.5 }).success).toBe(false)
  })
  it('requires a reason for each waived final line', () => {
    const input = { expected_updated_at: '2026-10-01T00:00:00Z', modes: { rent: { mode: 'waived', reason: '' } } }
    expect(checkoutChargeModesSchema.safeParse(input).success).toBe(false)
    expect(checkoutChargeModesSchema.safeParse({ ...input, modes: { rent: { mode: 'waived', reason: 'Đã thỏa thuận miễn thu' } } }).success).toBe(true)
  })
  it('requires a non-empty reason to acknowledge a deposit shortfall', () => {
    const ack = { operation_id: 'dc7a4269-7888-4fa8-8a23-30d36431af37', amount: 500_000 }
    expect(checkoutDepositShortfallAckSchema.safeParse({ ...ack, reason: '' }).success).toBe(false)
    expect(checkoutDepositShortfallAckSchema.safeParse({ ...ack, reason: '   ' }).success).toBe(false)
    expect(checkoutDepositShortfallAckSchema.safeParse({ ...ack, reason: 'Khách chuyển khoản thiếu' }).success).toBe(true)
  })
  it('rejects a zero or negative deposit shortfall acknowledgement amount', () => {
    const ack = { operation_id: 'dc7a4269-7888-4fa8-8a23-30d36431af37', reason: 'Khách chuyển khoản thiếu' }
    expect(checkoutDepositShortfallAckSchema.safeParse({ ...ack, amount: 0 }).success).toBe(false)
    expect(checkoutDepositShortfallAckSchema.safeParse({ ...ack, amount: -1 }).success).toBe(false)
  })
})

describe('checkout deposit-reconciliation mapper (D-11)', () => {
  const okAck = { amount: 500_000, reason: 'Khách chuyển khoản thiếu', acknowledgedBy: 'dc7a4269-7888-4fa8-8a23-30d36431af37', createdAt: '2026-12-04T13:05:12.123456+07:00' }
  const bundleRow = { checkout: null, statement: null, depositHeld: 0, creditHeld: 0, refunds: [], sources: [] }
  const previewRow = { snapshotHash: 'h', depositHeld: 0, creditHeld: 0, existingDebt: 0, finalChargesTotal: 0, totalDue: 0, refundDue: 0, additionalDue: 0, depositApplied: 0, creditApplied: 0, charges: [], invoices: [], blockers: [] }
  it('accepts a bundle and a preview without the new keys (pre-migration deployment)', () => {
    expect(() => mapCheckoutBundle(bundleRow)).not.toThrow()
    expect(() => mapCheckoutPreview(previewRow)).not.toThrow()
  })
  it('accepts valid deposit-reconciliation keys, including a non-Z-suffixed timestamptz createdAt', () => {
    const row = { ...bundleRow, depositAgreed: 5_000_000, depositReceived: 4_500_000, depositShortfall: 500_000, depositShortfallAck: okAck }
    expect(() => mapCheckoutBundle(row)).not.toThrow()
    expect(() => mapCheckoutPreview({ ...previewRow, depositAgreed: 5_000_000, depositReceived: 4_500_000, depositShortfall: 500_000, depositShortfallAck: okAck })).not.toThrow()
  })
  it('accepts a null depositShortfallAck', () => {
    expect(() => mapCheckoutBundle({ ...bundleRow, depositShortfallAck: null })).not.toThrow()
  })
  it('rejects a negative depositShortfall', () => {
    expect(() => mapCheckoutBundle({ ...bundleRow, depositShortfall: -1 })).toThrow()
  })
  it('rejects a depositShortfallAck with an empty reason or an unparseable createdAt', () => {
    expect(() => mapCheckoutBundle({ ...bundleRow, depositShortfallAck: { ...okAck, reason: '' } })).toThrow()
    expect(() => mapCheckoutBundle({ ...bundleRow, depositShortfallAck: { ...okAck, createdAt: 'not-a-date' } })).toThrow()
  })
})
