import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OperationsProfitShareSection from '~/components/operations-report/OperationsProfitShareSection.vue'
import { formatCurrency } from '~/utils/format/currency'

const stubs = {
  UiSection: { props: ['title'], template: '<section><h2>{{ title }}</h2><slot name="actions" /><slot /></section>' },
  UiMetricGrid: { template: '<div><slot /></div>' },
  UiMetric: { props: ['label', 'value', 'caption', 'tone'], template: '<div :data-tone="tone">{{ label }} {{ value }} {{ caption }}</div>' },
  UiAlert: { props: ['severity'], template: '<div role="alert" :data-severity="severity"><slot /></div>' },
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  UiSkeleton: { template: '<div data-test="skeleton" />' },
  UiEmptyState: { props: ['title', 'description'], template: '<div data-test="empty">{{ title }}<slot /><slot name="action" /></div>' },
}
const line = (id: string, name: string, ratioBp: number, amount: number, isRemainderRecipient = false) => ({ shareholderId: id, displayName: name, ratioBp, amount, isRemainderRecipient })
const plan = { id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '', lines: [
  { shareholderId: 'a', displayName: 'Cổ đông A', ratioBp: 6000, isRemainderRecipient: true, position: 1 },
  { shareholderId: 'b', displayName: 'Cổ đông B', ratioBp: 4000, isRemainderRecipient: false, position: 2 },
] }
const base = {
  buildingId: 'b-1', periodYear: 2026, periodMonth: 11,
  report: { status: 'closed' as const, closedAt: '2026-12-01T00:00:00Z', reopenedAfterAllocation: false },
  plan,
  preview: { profitBasis: 10_000_001, reserveAccrual: 1_000_000, reserveAccrualIsEstimated: false, distributable: 9_000_001, cashNet: 5_000_000,
    lines: [line('a', 'Cổ đông A', 6000, 5_400_001, true), line('b', 'Cổ đông B', 4000, 3_600_000)] },
  allocation: null, history: [], distributions: [], balances: [], shareholders: [],
}
const allocated = {
  ...base,
  allocation: { id: 'al-1', planId: 'p-1', profitBasis: 10_000_001, reserveAccrual: 1_000_000, distributable: 9_000_001, reportClosedAt: '2026-12-01T00:00:00Z', createdAt: '', supersededAt: null, supersedeReason: null, lines: base.preview.lines },
  balances: [
    { shareholderId: 'a', displayName: 'Cổ đông A', allocated: 5_400_001, distributed: 5_400_001, remaining: 0 },
    { shareholderId: 'b', displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 0, remaining: 3_600_000 },
  ],
}
const mountWith = (props: Record<string, unknown>) => mount(OperationsProfitShareSection, {
  props: { view: base, loading: false, error: null, canManage: false, canLock: false, canRecord: true, busy: false, ...props },
  global: { stubs },
})

describe('OperationsProfitShareSection', () => {
  it('shows a skeleton while loading and a retryable error', async () => {
    expect(mountWith({ view: null, loading: true }).find('[data-test="skeleton"]').exists()).toBe(true)
    const failed = mountWith({ view: null, error: 'Không tải được phần chia lợi nhuận.' })
    expect(failed.text()).toContain('Không tải được phần chia lợi nhuận.')
    await failed.get('[data-test="profit-retry"]').trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
  })

  it('offers plan setup only to plan editors when no plan applies', () => {
    expect(mountWith({ view: { ...base, plan: null, preview: null }, canManage: true }).find('[data-test="profit-edit-plan"]').exists()).toBe(true)
    const owner = mountWith({ view: { ...base, plan: null, preview: null } })
    expect(owner.text()).toContain('Chưa có tỷ lệ chia cho tháng này')
    expect(owner.find('[data-test="profit-edit-plan"]').exists()).toBe(false)
  })

  it('labels an unlocked month as provisional and lets lockers lock a closed report', async () => {
    expect(mountWith({ canManage: true }).find('[data-test="profit-lock"]').exists()).toBe(false)
    const wrapper = mountWith({ canManage: true, canLock: true })
    expect(wrapper.text()).toContain('Tạm tính')
    expect(wrapper.text()).toContain(formatCurrency(5_400_001))
    expect(wrapper.find('[data-test="profit-record"]').exists()).toBe(false)
    await wrapper.get('[data-test="profit-lock"]').trigger('click')
    expect(wrapper.emitted('lock')).toHaveLength(1)
    const open = mountWith({ canManage: true, canLock: true, view: { ...base, report: { ...base.report, status: 'open', closedAt: null } } })
    expect(open.find('[data-test="profit-lock"]').exists()).toBe(false)
    expect(open.text()).toContain('Chốt báo cáo tháng trước khi chốt số chia.')
  })

  it('hides payout buttons and explains when the allocation is stale', () => {
    const stale = { ...allocated, report: { ...allocated.report, reopenedAfterAllocation: true } }
    const wrapper = mountWith({ view: stale })
    expect(wrapper.find('[data-test="profit-record"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Cần chốt lại số chia trước khi ghi nhận khoản chi mới')
  })

  it('shows balances and only offers recording where money remains', async () => {
    const wrapper = mountWith({ view: allocated })
    const buttons = wrapper.findAll('[data-test="profit-record"]')
    expect(buttons).toHaveLength(1)
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('record')?.[0]).toEqual(['b'])
    expect(wrapper.text()).toContain(formatCurrency(3_600_000))
    expect(mountWith({ view: allocated, canRecord: false }).find('[data-test="profit-record"]').exists()).toBe(false)
  })

  it('warns when cash is below the distributable amount and when the report changed after the lock', () => {
    expect(mountWith({ view: { ...base, preview: { ...base.preview, cashNet: 1 } } }).text()).toContain('Tiền thu thực tế trong tháng thấp hơn số được chia.')
    const changed = mountWith({ view: { ...allocated, report: { ...allocated.report, reopenedAfterAllocation: true } } })
    expect(changed.get('[data-severity="warning"]').text()).toContain('Báo cáo đã thay đổi sau khi chốt số chia')
  })

  it('lists voided distributions with their reason and no void action', () => {
    const view = { ...allocated, distributions: [
      { id: 'd-1', shareholderId: 'a', displayName: 'Cổ đông A', amount: 5_400_001, paidDate: '2026-12-05', method: 'Chuyển khoản', reference: 'CK-001', note: null, createdAt: '', voidedAt: null, voidReason: null },
      { id: 'd-0', shareholderId: 'a', displayName: 'Cổ đông A', amount: 1_000, paidDate: '2026-12-04', method: null, reference: null, note: null, createdAt: '', voidedAt: '2026-12-04', voidReason: 'Nhập nhầm' },
    ] }
    const wrapper = mountWith({ view })
    expect(wrapper.findAll('[data-test="profit-void"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('Đã hủy: Nhập nhầm')
  })

  it('renders nothing without a view, loading state or error', () => {
    expect(mountWith({ view: null }).html()).toBe('<!--v-if-->')
  })

  it('flags an estimated reserve accrual', () => {
    const view = { ...base, preview: { ...base.preview, reserveAccrualIsEstimated: true } }
    expect(mountWith({ view }).text()).toContain('Ước tính')
    expect(mountWith({}).text()).not.toContain('Ước tính')
  })

  it('lists earlier locks and lets lockers re-lock a locked month', async () => {
    const history = [{ ...allocated.allocation, id: 'al-0', supersededAt: '2026-12-02T00:00:00Z', supersedeReason: 'Sửa tỷ lệ' }]
    const wrapper = mountWith({ view: { ...allocated, history }, canLock: true })
    expect(wrapper.get('[data-test="profit-history"]').text()).toContain('Lần chốt trước (1)')
    expect(wrapper.text()).toContain('Sửa tỷ lệ')
    expect(wrapper.find('[data-test="profit-lock"]').exists()).toBe(false)
    await wrapper.get('[data-test="profit-relock"]').trigger('click')
    expect(wrapper.emitted('relock')).toHaveLength(1)
    expect(mountWith({ view: allocated }).find('[data-test="profit-relock"]').exists()).toBe(false)
    const open = { ...allocated, report: { ...allocated.report, status: 'open' as const, closedAt: null } }
    expect(mountWith({ view: open, canLock: true }).find('[data-test="profit-relock"]').exists()).toBe(false)
  })

  it('names the shareholder on repeated record buttons', () => {
    expect(mountWith({ view: allocated }).get('[data-test="profit-record"]').attributes('aria-label')).toContain('Cổ đông B')
  })
})
