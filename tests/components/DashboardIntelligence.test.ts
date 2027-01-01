import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import DashboardIntelligence from '~/components/dashboard/DashboardIntelligence.vue'
import DashboardReceivablesPanel from '~/components/dashboard/DashboardReceivablesPanel.vue'
import DashboardOccupancyPanel from '~/components/dashboard/DashboardOccupancyPanel.vue'
import DashboardInvoiceQueue from '~/components/dashboard/DashboardInvoiceQueue.vue'
import DashboardBuildingTable from '~/components/dashboard/DashboardBuildingTable.vue'
import BillingReceivableLedger from '~/components/billing/BillingReceivableLedger.vue'
import BillingReceivableItem from '~/components/billing/BillingReceivableItem.vue'
import type { DashboardSummary, PendingOperation } from '~/types/dashboard'
import { propertyFixture } from '../__fixtures__/property/buildings'
import { biReceivablesOverview } from '../helpers/receivables-overview'

const pass = (tag: string) => defineComponent({
  inheritAttrs: false,
  setup(_, { slots, attrs }) { return () => h(tag, attrs, slots.default?.()) },
})
const THAO_DIEN = propertyFixture.thaoDien.id

function pendingOf(type: PendingOperation['type'], id: string): PendingOperation {
  return { type, building: { id, slug: id, name: id }, period: '2026-12', count: 1, severity: 'warning' }
}

function summary(): DashboardSummary {
  const buildingBreakdown = Object.values(propertyFixture).map((b) => {
    const count = (s: string) => b.rooms.filter(r => r.status === s).length
    return {
      id: b.id, slug: b.id, name: b.name, isQa: false,
      rooms: { total: b.rooms.length, occupied: count('occupied'), available: count('available'), maintenance: count('maintenance') },
    }
  })
  const bucket = (invoiceTotal: number, paidAmount: number) => ({ invoiceTotal, paidAmount, categories: {} as never })
  return {
    buildings: { total: 3 },
    rooms: { total: 48, occupied: 42, available: 4, maintenance: 2 },
    tenants: { total: 60 },
    contracts: { active: 42, expired: 0, expiringSoon: 0, expiringUrgent: 0 },
    billing: { currentMonth: { period: '2026-12', invoiceTotal: 27_200_000, paidAmount: 18_500_000, outstandingAmount: 8_700_000, overdueAmount: 0, collectionRate: 0.68 } },
    buildingBreakdown,
    billingTrend: [{
      period: '2026-12', invoiceTotal: 27_200_000, paidAmount: 18_500_000, outstandingAmount: 0, overdueAmount: 0, categories: {} as never,
      byBuilding: { [THAO_DIEN]: bucket(3_500_000, 0) },
    }],
    revenueBreakdown: { totalIssued: 0, totalPaid: 0, categories: [] },
    pendingOperations: [pendingOf('overdue_invoices', THAO_DIEN), pendingOf('missing_readings', propertyFixture.vinhTan.id)],
  }
}

function mountView(props: Record<string, unknown> = {}) {
  return mount(DashboardIntelligence, {
    props: { summary: summary(), overview: biReceivablesOverview(), receivablesState: 'ready', buildingId: null, ...props } as never,
    global: {
      components: {
        DashboardReceivablesPanel, DashboardOccupancyPanel, DashboardInvoiceQueue, DashboardBuildingTable,
        BillingReceivableLedger, BillingReceivableItem,
      },
      stubs: {
        UiSurfacePanel: pass('section'), UiSkeleton: pass('i'), UiEmptyState: true, IconChevronRight: true,
        DashboardContractsSummaryCard: true,
        DashboardPendingList: { props: ['items'], template: '<p data-test="pending">{{ items.map(i => i.type).join() }}</p>' },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  })
}
const flat = (text: string) => text.replace(/[\s\u00A0]+/g, ' ')

describe('DashboardReceivablesPanel', () => {
  it('keeps keyboard focus in the panel after "Thử lại"', async () => {
    const wrapper = mount(DashboardReceivablesPanel, {
      attachTo: document.body,
      props: { state: 'error', totals: null, period: '2026-12', collectionRate: null },
      global: { stubs: { UiSurfacePanel: pass('section'), UiSkeleton: pass('i') } },
    })
    const button = wrapper.get('button')
    button.element.focus()
    await button.trigger('click')
    await wrapper.setProps({ state: 'loading' })
    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(document.activeElement).toBe(wrapper.get('section').element)
    wrapper.unmount()
  })
})

describe('DashboardIntelligence', () => {
  it('shows the approved figures with the carry-over wording', () => {
    const wrapper = mountView()
    const text = flat(wrapper.text())
    expect(flat(wrapper.get('[data-test="receivables-total"]').text())).toBe('18.200.000 ₫')
    expect(text).toContain('Nợ từ kỳ trước9.500.000 ₫')
    expect(text).toContain('+ Phát sinh tháng 1227.200.000 ₫')
    expect(text).toContain('− Đã thu trong tháng 1218.500.000 ₫')
    expect(text).toContain('= Còn phải thu18.200.000 ₫')
    expect(text).toContain('Trong đó quá hạn9.500.000 ₫')
    expect(text).toContain('Chưa quá hạn8.700.000 ₫')
    expect(text).toContain('Hóa đơn tháng 12 đã thu 68,0%.')
    expect(wrapper.get('[data-test="occupancy-rate"]').text()).toBe('87,5%')
    expect(text).toContain('42/48 phòng, gồm cả phòng bảo trì')
    expect(wrapper.find('[data-test="ledger-mismatch"]').exists()).toBe(false)
  })

  it('opens every overdue invoice of the scope, across years', () => {
    const link = mountView().get('[data-test="open-overdue"]')
    expect(link.text()).toBe('Mở 3 hóa đơn quá hạn')
    expect(link.attributes('href')).toBe('/dashboard/invoices?period_year=all&status=overdue')
    expect(mountView({ qaBuildingsAvailable: true }).get('[data-test="open-overdue"]').text()).toBe('Mở hóa đơn quá hạn')
  })

  it('lists invoices by group, and the total row adds the buildings', () => {
    const wrapper = mountView()
    const overdue = flat(wrapper.get('[data-test="invoices-overdue"]').text())
    expect(overdue).toContain('Vĩnh Tân · Phòng 101Kỳ 10/2026 · đến hạn 05/11')
    const open = flat(wrapper.get('[data-test="invoices-open"]').text())
    expect(open).toContain('Kỳ 12/2026 · đến hạn 25/12 · đã thu một phần')
    expect(open).toContain('đến hạn 05/01/2027')
    expect(wrapper.get('tr[data-row="total"]').findAll('td').map(td => flat(td.text())))
      .toEqual(['87,5%', '42/48', '4', '2', '18.500.000 ₫', '18.200.000 ₫', '9.500.000 ₫'])
  })

  it('links to the unpaid invoices that the list leaves out', () => {
    expect(mountView().find('[data-test="open-unpaid"]').exists()).toBe(false)
    const overview = biReceivablesOverview()
    overview.buildings[0]!.notOverdueCount = 40
    const link = mountView({ overview }).get('[data-test="open-unpaid"]')
    expect(link.attributes('href')).toBe('/dashboard/invoices?period_year=all&status=issued&status=partial&status=overdue')
  })

  it('applies the building filter to every block', () => {
    const wrapper = mountView({ buildingId: THAO_DIEN })
    const text = flat(wrapper.text())
    expect(flat(wrapper.get('[data-test="receivables-total"]').text())).toBe('7.000.000 ₫')
    expect(wrapper.get('[data-test="occupancy-rate"]').text()).toBe('83,3%')
    expect(text).toContain('Hóa đơn tháng 12 đã thu 0,0%.')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(text).not.toContain('Phòng 101')
    expect(wrapper.get('[data-test="open-overdue"]').attributes('href')).toContain(`building_id=${THAO_DIEN}`)
    expect(text).toContain('toàn phạm vi')
    expect(text).toContain('Không thiếu chỉ số')
  })

  it('drops the overdue pending item only while the invoice block is shown', () => {
    expect(mountView().get('[data-test="pending"]').text()).toBe('missing_readings')
    for (const receivablesState of ['error', 'off', 'loading']) {
      expect(mountView({ receivablesState, overview: null }).get('[data-test="pending"]').text(), receivablesState)
        .toBe('overdue_invoices,missing_readings')
    }
  })

  it('keeps rooms and shows a dash, never 0, when receivables fail', async () => {
    const wrapper = mountView({ receivablesState: 'error', overview: null })
    expect(wrapper.text()).toContain('Không tải được công nợ.')
    expect(wrapper.get('[data-test="occupancy-rate"]').text()).toBe('87,5%')
    expect(wrapper.get('tr[data-row="total"]').findAll('td').slice(-3).map(td => td.text())).toEqual(['—', '—', '—'])
    expect(wrapper.text()).not.toContain('0 ₫')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retryReceivables')).toHaveLength(1)
  })

  it('has no finance block without permission', () => {
    const wrapper = mountView({ receivablesState: 'off', overview: null })
    expect(wrapper.text()).not.toContain('Còn phải thu')
    expect(wrapper.text()).not.toContain('Hóa đơn cần thu')
    expect(wrapper.get('tr[data-row="total"]').findAll('td')).toHaveLength(4)
  })

  it('says there is nothing to collect when a building has no debt', () => {
    const overview = biReceivablesOverview()
    const wrapper = mountView({ overview: { ...overview, buildings: [], items: [] } })
    expect(flat(wrapper.get('[data-test="receivables-total"]').text())).toBe('0 ₫')
    expect(wrapper.text()).toContain('Không còn khoản nào phải thu.')
    expect(wrapper.find('[data-test="open-overdue"]').exists()).toBe(false)
  })

  it('warns when the ledger does not add up', () => {
    const overview = biReceivablesOverview()
    overview.buildings[0]!.netCollectedVnd += 1
    expect(mountView({ overview }).find('[data-test="ledger-mismatch"]').exists()).toBe(true)
  })
})
