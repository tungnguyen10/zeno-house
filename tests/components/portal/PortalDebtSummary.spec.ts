import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PortalDebtSummary from '~/components/portal/PortalDebtSummary.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import type { TenantFinancialSummary, TenantInvoiceListItem } from '~/types/tenant-portal'

const invoice = { id: 'older-unpaid', invoiceCode: 'INV-10', periodYear: 2026, periodMonth: 10, status: 'partial', balanceAmount: 200_000, dueDate: null, overdueDate: null } as TenantInvoiceListItem
const summary: TenantFinancialSummary = { outstandingAmount: 700_000, outstandingCount: 2, overdueAmount: 500_000, overdueCount: 1, nextInvoice: invoice }
function render(value = summary) {
  return mount(PortalDebtSummary, { props: { summary: value }, global: { components: { PortalButton }, stubs: { PortalCard: { template: '<div><slot /></div>' }, IconCheckSmall: true, IconSpinner: true, IconReceipt: true, IconCalendar: true } } })
}

describe('portal total debt action', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('renders authoritative all-period totals separately from the next invoice amount', () => {
    const wrapper = render()
    expect(wrapper.get('[data-debt-title]').text()).toBe('Tổng còn phải thanh toán · 2 hóa đơn')
    expect(wrapper.get('[data-debt-figure]').text()).toContain('700.000')
    expect(wrapper.text()).toContain('Gần nhất: kỳ 10/2026 còn 200.000')
    expect(wrapper.get('[data-debt-due]').text()).toBe('Chưa có hạn thanh toán')
    expect(wrapper.text()).toContain('Trong đó 1 hóa đơn quá hạn')
  })

  it('names the month of a single invoice and counts down to its due date', () => {
    const wrapper = render({
      outstandingAmount: 5_350_000, outstandingCount: 1, overdueAmount: 0, overdueCount: 0,
      nextInvoice: { ...invoice, periodMonth: 11, status: 'issued', balanceAmount: 5_350_000, dueDate: '2026-12-05', overdueDate: '2026-12-08' },
    })
    expect(wrapper.get('[data-debt-title]').text()).toBe('Hóa đơn tháng 11/2026')
    const due = wrapper.get('[data-debt-due]')
    expect(due.text()).toBe('Hạn thanh toán: 5/12/2026 (còn 4 ngày)')
    expect(due.classes()).toContain('text-portal-warning-ink')
    expect(wrapper.text()).not.toContain('Gần nhất')
  })

  it('tints the card and the figure by the most urgent status', () => {
    const overdue = render()
    expect(overdue.get('[data-debt-figure]').classes()).toContain('portal-money--overdue')
    expect(overdue.get('[data-debt-card]').classes()).toContain('bg-portal-danger/5')
    const dueOnly = render({ ...summary, overdueAmount: 0, overdueCount: 0 })
    expect(dueOnly.get('[data-debt-figure]').classes()).toContain('portal-money--due')
    expect(dueOnly.get('[data-debt-card]').classes()).toContain('bg-portal-accent-soft')
  })

  it('opens the prioritized outstanding invoice when exactly one invoice is outstanding', async () => {
    const wrapper = render({ ...summary, outstandingCount: 1, overdueCount: 0, overdueAmount: 0 })
    const cta = wrapper.get('[data-debt-cta]')
    expect(cta.text()).toBe('Thanh toán ngay')
    await cta.trigger('click')
    expect(wrapper.emitted('openInvoice')).toEqual([['older-unpaid']])
    expect(wrapper.emitted('openHistory')).toBeUndefined()
  })

  it('opens the outstanding list when several invoices are outstanding', async () => {
    const wrapper = render()
    const cta = wrapper.get('[data-debt-cta]')
    expect(cta.text()).toBe('Thanh toán ngay')
    await cta.trigger('click')
    expect(wrapper.emitted('openHistory')).toHaveLength(1)
    expect(wrapper.emitted('openInvoice')).toBeUndefined()
  })

  it('falls back to the outstanding list when the next invoice is unknown', async () => {
    const wrapper = render({ ...summary, nextInvoice: null })
    await wrapper.get('[data-debt-cta]').trigger('click')
    expect(wrapper.emitted('openHistory')).toHaveLength(1)
  })

  it('keeps the CTA for a single outstanding invoice when the next invoice is unknown', async () => {
    const wrapper = render({ ...summary, outstandingCount: 1, nextInvoice: null })
    await wrapper.get('[data-debt-cta]').trigger('click')
    expect(wrapper.emitted('openHistory')).toHaveLength(1)
    expect(wrapper.emitted('openInvoice')).toBeUndefined()
  })

  it('has no payment action when the authoritative total is settled', () => {
    const wrapper = render({ outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null })
    expect(wrapper.text()).toContain('Không có khoản cần thanh toán')
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
