import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import DashboardPendingList from '../../app/components/dashboard/DashboardPendingList.vue'
import type { PendingOperation } from '../../app/types/dashboard'

const emptyStub = defineComponent({
  props: ['title', 'description'],
  template: '<div data-test="empty"><slot /></div>',
})

function buildItem(overrides: Partial<PendingOperation> = {}): PendingOperation {
  return {
    type: 'overdue_invoices',
    building: { id: 'b1', slug: 'toa-a', name: 'Toa A' },
    period: '2026-06',
    count: 3,
    severity: 'danger',
    amount: 12_000_000,
    ...overrides,
  }
}

function mountList(items: PendingOperation[]) {
  return mount(DashboardPendingList, {
    props: { items },
    global: {
      stubs: {
        UiEmptyState: emptyStub,
        NuxtLink: defineComponent({
          props: ['to'],
          setup(props, { slots }) { return () => h('a', { href: props.to }, slots.default?.()) },
        }),
      },
    },
  })
}

describe('DashboardPendingList', () => {
  it('renders empty state when items is empty', () => {
    const wrapper = mountList([])
    expect(wrapper.find('[data-test="empty"]').exists()).toBe(true)
  })

  it('renders rows for each item with formatted amount', () => {
    const wrapper = mountList([buildItem({ amount: 12_000_000 })])
    const text = wrapper.text()
    expect(text).toContain('Quá hạn')
    expect(text).toContain('Toa A')
    expect(text).toContain('Tháng 6/2026')
    // 12.000.000 ₫ (vi-VN formatting)
    expect(text).toMatch(/12[.\u00a0]000[.\u00a0]000/)
    const list = wrapper.get('[data-pending-list]')
    expect(list.classes()).not.toContain('border-dark-border')
    expect(list.classes()).not.toContain('bg-dark-surface')
  })

  it('renders em-dash when amount is undefined', () => {
    const wrapper = mountList([
      buildItem({ type: 'missing_readings', severity: 'warning', amount: undefined }),
    ])
    expect(wrapper.text()).toContain('—')
  })

  it('uses severity-colored dot for danger', () => {
    const wrapper = mountList([buildItem({ severity: 'danger' })])
    const html = wrapper.html()
    expect(html).toContain('bg-error-vivid')
  })

  it('uses severity-colored dot for warning', () => {
    const wrapper = mountList([buildItem({ severity: 'warning', amount: undefined })])
    expect(wrapper.html()).toContain('bg-warning')
  })

  it('uses severity-colored dot for info', () => {
    const wrapper = mountList([buildItem({ severity: 'info', amount: undefined })])
    expect(wrapper.html()).toContain('bg-cyan')
  })

  it('links overdue items to the all-years overdue invoice list', () => {
    const wrapper = mountList([buildItem({ period: '2026-10', periodCount: 2 })])
    expect(wrapper.get('a').attributes('href')).toBe('/dashboard/invoices?building_id=b1&status=overdue&period_year=all')
  })

  it('labels the oldest period with "Từ" only when several periods are overdue', () => {
    expect(mountList([buildItem({ period: '2026-10', periodCount: 2 })]).text()).toContain('Từ 10/2026')
    const single = mountList([buildItem({ period: '2026-10', periodCount: 1 })]).text()
    expect(single).toContain('10/2026')
    expect(single).not.toContain('Từ 10/2026')
  })

  it('names expired contracts and the month the oldest one ended', () => {
    const wrapper = mountList([buildItem({ type: 'expired_contracts', period: '2026-12', count: 16, amount: undefined })])
    expect(wrapper.text()).toContain('Hợp đồng quá hạn')
    expect(wrapper.text()).toContain('Từ 12/2026')
    expect(wrapper.text()).toContain('16')
    expect(wrapper.get('a').attributes('href')).toContain('/dashboard/contracts?building_id=b1')
  })
})
