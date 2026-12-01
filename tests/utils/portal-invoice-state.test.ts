import { describe, expect, it } from 'vitest'
import { portalDueCountdown, portalInvoiceState, portalToday } from '~/utils/tenant-portal/invoice-state'

describe('tenant invoice obligation display', () => {
  const due = { status: 'issued' as const, balanceAmount: 200_000, dueDate: '2026-11-01', overdueDate: '2026-11-05' }

  it('distinguishes missing due dates from settled balances', () => {
    expect(portalInvoiceState({ ...due, dueDate: null, overdueDate: null })).toMatchObject({ outstanding: true, dueLabel: 'Chưa có hạn thanh toán', inGrace: false })
  })

  it('only explains grace for a positive active obligation', () => {
    expect(portalInvoiceState(due, '2026-11-03')).toMatchObject({ outstanding: true, inGrace: true, overdue: false })
    for (const status of ['paid', 'void', 'draft'] as const) {
      expect(portalInvoiceState({ ...due, status }, '2026-11-03')).toMatchObject({ outstanding: false, inGrace: false, graceLabel: null })
    }
    expect(portalInvoiceState({ ...due, balanceAmount: 0 }, '2026-11-03').inGrace).toBe(false)
  })

  it('treats overdue partial balances as overdue after the grace endpoint', () => {
    expect(portalInvoiceState({ ...due, status: 'partial' }, '2026-11-06')).toMatchObject({ overdue: true, inGrace: false })
    expect(portalInvoiceState(due, '2026-11-05').inGrace).toBe(true)
  })

  it('uses the Vietnamese billing day across the UTC boundary', () => {
    expect(portalToday(new Date('2026-11-27T18:00:00Z'))).toBe('2026-11-28')
  })
})

describe('portalDueCountdown', () => {
  const due = { status: 'issued' as const, balanceAmount: 200_000, dueDate: '2026-12-05', overdueDate: '2026-12-08' }

  it('counts whole calendar days before the due date', () => {
    expect(portalDueCountdown(due, '2026-11-20')).toEqual({ text: 'còn 15 ngày', tone: 'neutral' })
    expect(portalDueCountdown(due, '2026-12-01')).toEqual({ text: 'còn 4 ngày', tone: 'soon' })
    expect(portalDueCountdown(due, '2026-12-05')).toEqual({ text: 'đến hạn hôm nay', tone: 'soon' })
  })

  it('stays a warning inside grace and turns late after it', () => {
    expect(portalDueCountdown(due, '2026-12-07')).toEqual({ text: 'đã qua hạn 2 ngày', tone: 'soon' })
    expect(portalDueCountdown(due, '2026-12-09')).toEqual({ text: 'quá hạn 4 ngày', tone: 'late' })
  })

  it('says nothing without a due date or an outstanding balance', () => {
    expect(portalDueCountdown({ ...due, dueDate: null, overdueDate: null }, '2026-12-01')).toBeNull()
    expect(portalDueCountdown({ ...due, status: 'paid', balanceAmount: 0 }, '2026-12-01')).toBeNull()
  })
})
