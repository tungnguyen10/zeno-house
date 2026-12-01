import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import Home from '~/pages/portal/index.vue'
import PortalDebtSummary from '~/components/portal/PortalDebtSummary.vue'
import PortalHomeActivity from '~/components/portal/PortalHomeActivity.vue'
import PortalHomeHero from '~/components/portal/PortalHomeHero.vue'
import PortalHomeShortcuts from '~/components/portal/PortalHomeShortcuts.vue'
import PortalHomeSpending from '~/components/portal/PortalHomeSpending.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import type { TenantContractSummary, TenantFinancialSummary, TenantInvoiceListItem, TenantManagementContact } from '~/types/tenant-portal'
import type { TenantNotificationListItem } from '~/types/tenant-notifications'

const page = readFileSync(resolve('app/pages/portal/index.vue'), 'utf8')
const spec = readFileSync(resolve('docs/capabilities/tenant-portal-ui.md'), 'utf8')

describe('portal home refreshed statement UI', () => {
  it('uses the shared portal page rhythm and leaves the display role to the debt figure', () => {
    expect(page).toContain('space-y-5 px-4 py-5')
    expect(page).not.toContain('portal-type-display')
  })

  it('follows the order: greeting with residence, invoice, quick support, activity, spending glance, then opt-in', () => {
    const order = ['<PortalHomeHero', '<PortalDebtSummary', '<PortalHomeShortcuts', '<PortalHomeActivity', '<PortalHomeSpending', '<PortalPushOptIn']
    const positions = order.map(tag => page.indexOf(tag))
    expect(positions.every(position => position > -1)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    expect(page).not.toContain('<PortalHomeRoomCard')
    expect(page).not.toContain('contract.monthlyRent')
  })

  it('shows only a compact spending glance, never the full chart metrics', () => {
    expect(page).not.toContain('<PortalSpendingChart')
    expect(page).not.toContain('buildPortalFinancialOverview')
    expect(page).not.toContain('<!-- Quick actions -->')
    expect(page).not.toContain("navigateTo('/portal/requests')")
    expect(page).not.toContain("navigateTo('/portal/profile')")
  })

  it('plays the staggered entrance once per session only', () => {
    expect(page).toContain("useState('portal-home-entered'")
    expect(page).toContain(":class=\"{ 'portal-stagger': animateEntrance }\"")
  })

  it('prioritizes the complete server debt summary', () => {
    expect(page).toContain(':summary="financialSummary"')
  })

  it('replaces misleading empty content with a retry state when bootstrap fails', () => {
    expect(page).toContain('error: bootstrapError')
    expect(page).toContain('v-if="!loading && bootstrapError"')
    expect(page).toContain('title="Không tải được trang chủ"')
    expect(page).toContain('action-label="Thử lại"')
    expect(page.indexOf('v-if="!loading && bootstrapError"')).toBeLessThan(page.indexOf('<!-- Greeting -->'))
  })

  it('records the financial overview behavior in the accepted portal spec', () => {
    expect(spec).toContain('### Requirement: Tenant financial overview')
    expect(spec).toContain('from the invoices already loaded and explicitly label that scope')
    expect(spec).toContain('exclude drafts and void invoices')
    expect(spec).toContain('up to the six newest loaded billing months in chronological order')
    expect(spec).toContain('the loaded valid invoices cover at least two distinct months')
    expect(spec).toContain('their amounts are added into one monthly bar and that month counts once in the average')
    expect(spec).toContain('Average monthly value SHALL divide by displayed month count, not invoice count')
    expect(spec).toContain('This chart SHALL NOT supply the complete outstanding-debt figure')
    expect(spec).toContain(
      'the chart displays each period’s total invoice value as one vertical bar',
    )
    expect(spec).not.toContain(
      'the chart distinguishes total invoice value from paid value',
    )
    expect(spec).toContain('chart animation is disabled')
    expect(spec).toContain('The home SHALL show only a compact glance of the same overview')
    expect(spec).not.toContain('The home SHALL NOT show this chart')
  })
})

const navigateToMock = vi.fn()
const contract = ref<TenantContractSummary | null>(null)
const summary = ref<TenantFinancialSummary>({
  outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null,
})
const openRequests = ref(0)
const activity = ref<TenantNotificationListItem[]>([])
const refreshInvoices = vi.fn(async () => {})
const refreshOpenRequests = vi.fn(async () => {})
const refreshActivity = vi.fn(async () => {})
const bootstrapError = ref<unknown>(null)
const invoiceRows = ref<TenantInvoiceListItem[]>([])

const nextInvoice = {
  id: 'inv-old', invoiceCode: 'INV-10', periodYear: 2026, periodMonth: 10, status: 'partial',
  totalAmount: 900_000, paidAmount: 100_000, balanceAmount: 800_000, dueDate: null, overdueDate: null,
} as TenantInvoiceListItem

let pullToRefresh: (() => Promise<boolean>) | undefined

const stubs = {
  PortalPullToRefresh: {
    props: ['onRefresh'],
    setup(props: { onRefresh: () => Promise<boolean> }) { pullToRefresh = props.onRefresh },
    template: '<div><slot /></div>',
  },
  PortalCard: { props: ['to'], template: '<div><slot /></div>' },
  PortalStatusBadge: true,
  PortalSkeleton: true,
  PortalEmptyState: { props: ['title', 'actionLabel'], emits: ['action'], template: '<div data-empty :data-action="actionLabel">{{ title }}</div>' },
  PortalPushOptIn: { template: '<div data-push-opt-in />' },
  ClientOnly: { template: '<div><slot /></div>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconChevronRight: true,
  IconCheckSmall: true,
  IconPhone: true,
  IconZalo: true,
  IconAlertCircle: true,
  IconBell: true,
  IconSpinner: true,
  IconUser: true,
  IconBuilding: true,
  IconDocumentText: true,
  IconReceipt: true,
  IconCalendar: true,
  IconMessageCircle: true,
  PortalSpendingChart: true,
}

function mountHome() {
  return mount(Home, {
    global: {
      stubs,
      mocks: { navigateTo: navigateToMock },
      components: { PortalDebtSummary, PortalHomeActivity, PortalHomeHero, PortalHomeShortcuts, PortalHomeSpending, PortalButton },
    },
  })
}

function setContract(managementContact: TenantManagementContact | null) {
  contract.value = {
    id: 'c1', roomNumber: '101', buildingName: 'Tòa A', contractCode: 'HĐ-1', endDate: '2027-01-01',
    status: 'active', assignmentRole: 'primary', primaryTenantName: null, managementContact,
  } as TenantContractSummary
}

describe('portal home — action-first composition', () => {
  beforeEach(() => {
    navigateToMock.mockClear()
    refreshInvoices.mockClear()
    refreshOpenRequests.mockClear()
    refreshActivity.mockClear()
    bootstrapError.value = null
    invoiceRows.value = []
    openRequests.value = 2
    activity.value = [{
      id: 'n1', kind: 'invoice.issued', title: 'Hóa đơn tháng 10/2026 đã được phát hành',
      createdAt: '2026-11-01T02:00:00Z', readAt: null, isRead: false,
    }]
    setContract({ phone: '0901234567', zalo: '0901234567' })
    summary.value = {
      outstandingAmount: 1_200_000, outstandingCount: 3, overdueAmount: 0, overdueCount: 0, nextInvoice,
    }
    vi.stubGlobal('definePageMeta', vi.fn())
    vi.stubGlobal('navigateTo', navigateToMock)
    vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
    vi.stubGlobal('usePortalProfile', () => ({ profile: ref({ fullName: 'Khách' }), status: ref('success') }))
    vi.stubGlobal('usePortalContract', () => ({ contract, status: ref('success') }))
    vi.stubGlobal('usePortalInvoices', () => ({
      invoices: computed(() => invoiceRows.value), latest: ref(null), financialSummary: summary,
      status: ref('success'), error: bootstrapError, refresh: refreshInvoices,
    }))
    vi.stubGlobal('usePortalOpenRequestCount', () => ({
      count: computed(() => openRequests.value), status: ref('success'), refresh: refreshOpenRequests,
    }))
    vi.stubGlobal('usePortalRecentActivity', () => ({
      items: activity, status: ref('success'), refresh: refreshActivity,
    }))
  })

  it('greets with the residence link, then shows the invoice, quick support and recent activity in order', () => {
    const wrapper = mountHome()
    expect(wrapper.get('[data-hero-name]').text()).toBe('Khách')
    expect(wrapper.get('[data-room-code]').text()).toBe('101')
    expect(wrapper.get('[data-portal-identity]').attributes('href')).toBe('/portal/room')
    expect(wrapper.findAll('[data-portal-identity]')).toHaveLength(1)
    const text = wrapper.text()
    const order = ['Khách', 'Tòa A', 'Thanh toán ngay', 'Hỗ trợ nhanh', 'Hoạt động gần đây'].map(label => text.indexOf(label))
    expect(order.every(position => position > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('surfaces open requests on the shortcut badge and first in recent activity', () => {
    const wrapper = mountHome()
    expect(wrapper.get('[data-open-requests]').text()).toBe('2 đang xử lý')
    expect(wrapper.get('[data-activity-row="requests"]').text()).toContain('2 yêu cầu đang được xử lý')
    expect(wrapper.get('[data-activity-row="notification"]').attributes('href')).toBe('/portal/notifications/n1')
  })

  it('drops the old attention and recent-invoice blocks', () => {
    const text = mountHome().text()
    expect(text).not.toContain('Cần chú ý')
    expect(text).not.toContain('Hóa đơn gần đây')
  })

  it('offers the contact shortcuts only when management published a number', () => {
    const withContact = mountHome()
    expect(withContact.find('a[href^="tel:"]').exists()).toBe(true)
    expect(withContact.find('a[href^="https://zalo.me/"]').exists()).toBe(true)
    setContract({ phone: null, zalo: null })
    const noContact = mountHome()
    expect(noContact.find('a[href^="tel:"]').exists()).toBe(false)
    expect(noContact.find('a[href^="https://zalo.me/"]').exists()).toBe(false)
    expect(noContact.text()).not.toContain('Gọi ban quản lý')
    expect(noContact.text()).not.toContain('Nhắn Zalo')
  })

  it('links the report shortcut to the compose route', () => {
    expect(mountHome().get('a[href="/portal/requests?compose=1"]').text()).toContain('Báo sự cố')
  })

  it('sends several outstanding invoices to the outstanding list', async () => {
    const wrapper = mountHome()
    await wrapper.get('[data-debt-cta]').trigger('click')
    expect(navigateToMock).toHaveBeenCalledWith('/portal/invoices?view=outstanding')
  })

  it('opens the single outstanding invoice directly', async () => {
    summary.value = { ...summary.value, outstandingCount: 1 }
    const wrapper = mountHome()
    await wrapper.get('[data-debt-cta]').trigger('click')
    expect(navigateToMock).toHaveBeenCalledWith('/portal/invoices/inv-old')
  })

  it('omits the spending glance with fewer than two months, and compares the newest month otherwise', () => {
    const empty = mountHome()
    expect(empty.find('[data-home-spending]').exists()).toBe(false)
    invoiceRows.value = [
      { ...nextInvoice, id: 'a', periodMonth: 10, totalAmount: 1_000_000 },
      { ...nextInvoice, id: 'b', periodMonth: 11, totalAmount: 1_200_000, status: 'issued' },
    ] as TenantInvoiceListItem[]
    const twoMonths = mountHome()
    expect(twoMonths.get('[data-home-spending]').text()).toContain('1.200.000')
    // One earlier month is shown as-is, not as an "average".
    expect(twoMonths.get('[data-home-spending-trend]').text()).toBe('Tháng 11/26, tháng trước 1.000.000 ₫')
    expect(twoMonths.get('[data-home-spending] a').attributes('href')).toBe('/portal/invoices')
    invoiceRows.value = [
      { ...nextInvoice, id: 'z', periodMonth: 9, totalAmount: 1_000_000 },
      ...invoiceRows.value,
    ] as TenantInvoiceListItem[]
    const threeMonths = mountHome()
    expect(threeMonths.get('[data-home-spending-trend]').text()).toBe('Tháng 11/26, cao hơn 20% so với bình quân')
    expect(threeMonths.text()).not.toContain('Tỷ lệ đã thanh toán')
  })

  it('keeps the retry state when bootstrap fails', () => {
    bootstrapError.value = new Error('boom')
    const wrapper = mountHome()
    expect(wrapper.get('[data-empty]').attributes('data-action')).toBe('Thử lại')
    expect(wrapper.text()).not.toContain('Hỗ trợ nhanh')
  })

  it('pull-to-refresh refreshes invoices, open requests and activity together and resolves true on success', async () => {
    mountHome()
    await expect(pullToRefresh!()).resolves.toBe(true)
    expect(refreshInvoices).toHaveBeenCalledTimes(1)
    expect(refreshOpenRequests).toHaveBeenCalledTimes(1)
    expect(refreshActivity).toHaveBeenCalledTimes(1)
  })

  it('pull-to-refresh resolves false when the invoice refresh leaves a bootstrap error', async () => {
    refreshInvoices.mockImplementationOnce(async () => { bootstrapError.value = new Error('boom') })
    mountHome()
    await expect(pullToRefresh!()).resolves.toBe(false)
    expect(refreshOpenRequests).toHaveBeenCalledTimes(1)
  })
})
