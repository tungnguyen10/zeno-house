import { describe, expect, it } from 'vitest'
import type { BillingDraftGridRow } from '~/types/billing'
import { buildDraftExceptions } from '~/utils/billing/draft-exceptions'

const cell = (meterType: 'electricity' | 'water', editable = true) => ({
  meterType, required: true, editable, previousReadingId: 'p', previousValue: 10, currentReadingId: null, currentValue: null,
  readingDate: null, usage: null, previousUsage: null, rate: 1, amount: null, pricingType: 'per_kwh', overrideId: null,
  source: 'monthly', blockerCode: null,
}) as BillingDraftGridRow['electricity']

function row(over: Partial<BillingDraftGridRow>): BillingDraftGridRow {
  return {
    key: over.roomId ?? 'room-1', rowType: 'billable_contract', roomId: 'room-1', roomNumber: '101', floor: 1,
    contractId: 'c-1', tenantId: 't-1', tenantName: 'Khách Giả Lập', contractCode: 'hd-zh-2026-0001',
    invoiceId: null, invoiceStatus: null, editable: true, status: 'blocked',
    electricity: cell('electricity'), water: cell('water'), rentAndServiceTotal: 0, draftTotal: null,
    blockers: [], warnings: [], lines: [], ...over,
  }
}

const ctx = { buildingId: 'b-1' }

describe('buildDraftExceptions', () => {
  it('targets the exact cell, modal or page for each code', () => {
    const items = buildDraftExceptions([
      row({ blockers: [
        { code: 'missing_current_reading', message: 'Thiếu chỉ số nước kỳ này', meta: { room_id: 'room-1', meter_type: 'water' } },
        { code: 'negative_consumption', message: 'Chỉ số điện…', meta: { room_id: 'room-1', meter_type: 'electricity' } },
        { code: 'missing_electricity_rate', message: 'Chưa cấu hình giá điện mặc định', meta: { meter_type: 'electricity' } },
      ] }),
      row({ key: 'room-2', roomId: 'room-2', roomNumber: '102', checkoutHref: '/dashboard/contracts/hd-old#checkout', blockers: [
        { code: 'checkout_required', message: 'Mở bảng tính cuối', meta: { checkout_id: 'co-1' } },
      ], warnings: [
        { code: 'occupant_fallback_to_contract', message: 'Dùng số người trên hợp đồng', meta: { meter_type: 'water' } },
      ] }),
    ], ctx)

    expect(items.map(i => [i.roomNumber, i.code, i.target])).toEqual([
      ['101', 'missing_current_reading', { kind: 'reading', meterType: 'water' }],
      ['101', 'missing_electricity_rate', { kind: 'link', href: '/dashboard/buildings/b-1/settings#basics' }],
      ['101', 'negative_consumption', { kind: 'override', meterType: 'electricity' }],
      ['102', 'checkout_required', { kind: 'link', href: '/dashboard/contracts/hd-old#checkout' }],
      ['102', 'occupant_fallback_to_contract', { kind: 'link', href: '/dashboard/contracts/hd-zh-2026-0001#occupants' }],
    ])
    expect(items[0]).toMatchObject({ severity: 'blocker', label: 'Thiếu chỉ số kỳ này · Nước', actionLabel: 'Nhập chỉ số' })
    expect(items[4]!.severity).toBe('warning')
  })

  it('falls back to the drawer when the row or cell cannot be edited', () => {
    const [item] = buildDraftExceptions([row({
      editable: false,
      water: cell('water', false),
      blockers: [{ code: 'missing_current_reading', message: 'Thiếu chỉ số nước kỳ này', meta: { meter_type: 'water' } }],
    })], ctx)
    expect(item!.target).toEqual({ kind: 'detail' })
  })

  it('falls back to the drawer for rate blockers when the building id is unknown', () => {
    const [item] = buildDraftExceptions([row({ blockers: [{ code: 'missing_electricity_rate', message: 'Chưa cấu hình giá điện mặc định', meta: { meter_type: 'electricity' } }] })], { buildingId: '' })
    expect(item!.target).toEqual({ kind: 'detail' })
  })

  it('reads the meter from the message for drafts without meta', () => {
    const [item] = buildDraftExceptions([row({ blockers: [{ code: 'missing_previous_reading', message: 'Thiếu chỉ số điện kỳ trước (và không có handover_in)' }] })], ctx)
    expect(item!.target).toEqual({ kind: 'override', meterType: 'electricity' })
  })

  it('skips vacant baselines and already invoiced rows', () => {
    expect(buildDraftExceptions([
      row({ rowType: 'vacant_baseline', blockers: [{ code: 'missing_current_reading', message: 'x', meta: { meter_type: 'water' } }] }),
      row({ status: 'issued', invoiceId: 'inv-1', blockers: [{ code: 'duplicate_invoice', message: 'x', meta: { invoice_id: 'inv-1' } }] }),
    ], ctx)).toEqual([])
  })
})
