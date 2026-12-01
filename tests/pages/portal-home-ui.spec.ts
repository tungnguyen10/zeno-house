import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import Home from '~/pages/portal/index.vue'
import PortalDebtSummary from '~/components/portal/PortalDebtSummary.vue'
import PortalHomeAttention from '~/components/portal/PortalHomeAttention.vue'
import PortalHomeShortcuts from '~/components/portal/PortalHomeShortcuts.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import type { TenantContractSummary, TenantFinancialSummary, TenantInvoiceListItem, TenantManagementContact } from '~/types/tenant-portal'

const page = readFileSync(resolve('app/pages/portal/index.vue'), 'utf8')
const spec = readFileSync(resolve('docs/capabilities/tenant-portal-ui.md'), 'utf8')

describe('portal home refreshed statement UI', () => {
  it('uses the shared portal page and type rhythm', () => {
    expect(page).toContain('space-y-5 px-4 py-5')
    // The display role belongs to the debt figure (PortalDebtSummary), the one hero amount.
    expect(page).not.toContain('portal-type-display')
    expect(page).toContain('portal-type-heading')
    expect(page).toContain('portal-type-caption')
  })

  it('renders the latest invoice as a status-coloured money statement without a side-stripe', () => {
    expect(page).not.toContain(':accent=')
    expect(page).toContain('`portal-money--${portalInvoiceStatementAccent(latestState.displayStatus)}`')
    expect(page).toContain('portal-money')
    expect(page).toContain('formatCurrencyNumber(latest.totalAmount)')
    expect(page).toContain('class="portal-money-unit"')
  })

  it('leads with a one-line identity and puts the debt summary first (D3)', () => {
    expect(page).toContain('<!-- Identity line -->')
    expect(page).toContain('data-portal-identity')
    expect(page).not.toContain('<!-- Identity hero')
    expect(page).not.toContain('Room keycard')
    expect(page).not.toContain('contract.monthlyRent')
    expect(page).not.toContain('Người đứng hợp đồng')
    expect(page.indexOf('<!-- Identity line -->')).toBeLessThan(page.indexOf('<PortalDebtSummary'))
    expect(page.indexOf('<PortalDebtSummary')).toBeLessThan(page.indexOf('Hóa đơn gần đây'))
  })

  it('moves the push opt-in below the money flow and the shortcuts (F24)', () => {
    expect(page.indexOf('<PortalPushOptIn')).toBeGreaterThan(page.indexOf('<PortalHomeShortcuts'))
    expect(page.indexOf('<PortalPushOptIn')).toBeGreaterThan(page.indexOf('Hóa đơn gần đây'))
  })

  it('no longer carries the spending chart or its metrics', () => {
    expect(page).not.toContain('PortalSpendingChart')
    expect(page).not.toContain('buildPortalFinancialOverview')
    expect(page).not.toContain('Chi phí gần đây')
    expect(page).not.toContain('<!-- Quick actions -->')
    expect(page).not.toContain("navigateTo('/portal/requests')")
    expect(page).not.toContain("navigateTo('/portal/profile')")
  })

  it('prioritizes the complete server debt summary ahead of recent history', () => {
    expect(page).toContain(':summary="financialSummary"')
    expect(page.indexOf('<PortalDebtSummary')).toBeLessThan(page.indexOf('Hóa đơn gần đây'))
    expect(page).toContain('latestState.dueLabel')
  })

  it('replaces misleading empty content with a retry state when bootstrap fails', () => {
    expect(page).toContain('error: bootstrapError')
    expect(page).toContain('v-if="!loading && bootstrapError"')
    expect(page).toContain('title="Không tải được trang chủ"')
    expect(page).toContain('action-label="Thử lại"')
    expect(page.indexOf('v-if="!loading && bootstrapError"')).toBeLessThan(page.indexOf('<!-- Identity line -->'))
  })

  it('uses semantic second-level headings for home sections', () => {
    expect(page).toContain('<h2 class="portal-type-heading')
    expect(page).not.toContain('<h3 class="portal-type-heading')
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
  })
})

const navigateToMock = vi.fn()
const contract = ref<TenantContractSummary | null>(null)
const summary = ref<TenantFinancialSummary>({
  outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null,
})
const openRequests = ref(0)
const unread = ref(0)
const refreshInvoices = vi.fn(async () => {})
const refreshOpenRequests = vi.fn(async () => {})
const bootstrapError = ref<unknown>(null)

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
}

function mountHome() {
  return mount(Home, {
    global: {
      stubs,
      mocks: { navigateTo: navigateToMock },
      components: { PortalDebtSummary, PortalHomeAttention, PortalHomeShortcuts, PortalButton },
    },
  })
}

function setContract(managementContact: TenantManagementContact | null) {
  contract.value = {
    id: 'c1', roomNumber: '101', buildingName: 'Tòa A', managementContact,
  } as TenantContractSummary
}

describe('portal home — action-first composition', () => {
  beforeEach(() => {
    navigateToMock.mockClear()
    refreshInvoices.mockClear()
    refreshOpenRequests.mockClear()
    bootstrapError.value = null
    openRequests.value = 2
    unread.value = 3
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
      invoices: computed(() => []), latest: ref(null), financialSummary: summary,
      status: ref('success'), error: bootstrapError, refresh: refreshInvoices,
    }))
    vi.stubGlobal('usePortalOpenRequestCount', () => ({
      count: computed(() => openRequests.value), status: ref('success'), refresh: refreshOpenRequests,
    }))
    vi.stubGlobal('usePortalNotifications', () => ({ unreadCount: unread }))
  })

  it('shows the debt block, attention items and shortcuts in that order', () => {
    const text = mountHome().text()
    expect(text.indexOf('Xem hóa đơn')).toBeGreaterThan(-1)
    expect(text.indexOf('Xem hóa đơn')).toBeLessThan(text.indexOf('Cần chú ý'))
    expect(text.indexOf('Cần chú ý')).toBeLessThan(text.indexOf('Báo sự cố'))
  })

  it('lists open requests and unread notifications in the attention block', () => {
    const wrapper = mountHome()
    expect(wrapper.get('a[href="/portal/requests"]').text()).toContain('2 yêu cầu đang xử lý')
    expect(wrapper.get('a[href="/portal/notifications"]').text()).toContain('3 thông báo chưa đọc')
  })

  it('hides the attention block when nothing needs attention', () => {
    openRequests.value = 0
    unread.value = 0
    expect(mountHome().text()).not.toContain('Cần chú ý')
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

  it('no longer renders the spending chart on Home', () => {
    const wrapper = mountHome()
    expect(wrapper.findComponent({ name: 'PortalSpendingChart' }).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Chi phí gần đây')
  })

  it('keeps the retry state when bootstrap fails', () => {
    bootstrapError.value = new Error('boom')
    const wrapper = mountHome()
    expect(wrapper.get('[data-empty]').attributes('data-action')).toBe('Thử lại')
    expect(wrapper.text()).not.toContain('Cần chú ý')
  })

  it('pull-to-refresh refreshes invoices and open requests together and resolves true on success', async () => {
    mountHome()
    await expect(pullToRefresh!()).resolves.toBe(true)
    expect(refreshInvoices).toHaveBeenCalledTimes(1)
    expect(refreshOpenRequests).toHaveBeenCalledTimes(1)
  })

  it('pull-to-refresh resolves false when the invoice refresh leaves a bootstrap error', async () => {
    refreshInvoices.mockImplementationOnce(async () => { bootstrapError.value = new Error('boom') })
    mountHome()
    await expect(pullToRefresh!()).resolves.toBe(false)
    expect(refreshOpenRequests).toHaveBeenCalledTimes(1)
  })
})
