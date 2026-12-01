import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import Home from '~/pages/portal/index.vue'
import InvoiceDetail from '~/pages/portal/invoices/[id].vue'
import PortalDebtSummary from '~/components/portal/PortalDebtSummary.vue'
import PortalHomeHero from '~/components/portal/PortalHomeHero.vue'
import PortalHomeRoomCard from '~/components/portal/PortalHomeRoomCard.vue'
import PortalStatusBadge from '~/components/portal/PortalStatusBadge.vue'
import type { TenantFinancialSummary, TenantInvoiceDetail } from '~/types/tenant-portal'

function fixture(patch: Partial<TenantInvoiceDetail> = {}): TenantInvoiceDetail {
  return {
    id: 'invoice-a', invoiceCode: 'HD-202611-A', billingPeriodId: 'period-a',
    periodYear: 2026, periodMonth: 11, buildingId: 'building-a', buildingName: 'Tòa A',
    buildingSlug: 'a', roomId: 'room-a', roomNumber: '101', contractId: 'contract-a',
    contractCode: 'HD-A', status: 'partial', totalAmount: 1_000_000, paidAmount: 400_000,
    balanceAmount: 600_000, dueDate: '2026-11-01', gracePeriodDays: 3,
    overdueDate: '2026-11-04', issuedAt: null, voidedAt: null, voidReason: null,
    notes: null, invoiceProfile: null, payments: [], charges: [], ...patch,
  }
}

const invoice = ref<TenantInvoiceDetail>(fixture())
const latest = ref<TenantInvoiceDetail | null>(null)
const summary = ref<TenantFinancialSummary>({
  outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null,
})
const stubs = {
  PortalCard: { template: '<section><slot /></section>' },
  PortalButton: { template: '<button><slot /></button>' },
  PortalPullToRefresh: { template: '<div><slot /></div>' },
  PortalDebtSummary: { template: '<section>Toàn bộ công nợ</section>' },
  PortalInvoicePaymentInstructions: true,
  PortalSkeleton: true,
  PortalEmptyState: true,
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconDoor: true,
  IconChevronRight: true,
  IconRefresh: true,
  IconAlertCircle: true,
}
// Home sections outside the debt card are covered by their own specs.
const homeStubs = {
  ...stubs,
  PortalHomeHero: true,
  PortalHomeRoomCard: true,
  PortalHomeShortcuts: true,
  PortalHomeActivity: true,
  IconCalendar: true,
  IconReceipt: true,
  IconCheckSmall: true,
  IconUser: true,
  IconBuilding: true,
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-06T03:00:00Z'))
  invoice.value = fixture()
  latest.value = fixture()
  summary.value = {
    outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null,
  }
  vi.stubGlobal('definePageMeta', vi.fn())
  vi.stubGlobal('useRoute', () => ({ params: { id: 'invoice-a' } }))
  vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
  vi.stubGlobal('usePortalToast', () => ({ error: vi.fn(), success: vi.fn() }))
  vi.stubGlobal('usePortalSessionKey', () => ref('tenant-a'))
  vi.stubGlobal('usePortalInvoiceDetail', () => ({
    invoice, status: ref('success'), error: ref(null), refresh: vi.fn(),
  }))
  vi.stubGlobal('usePortalProfile', () => ({ profile: ref({ fullName: 'Khách giả lập' }), status: ref('success') }))
  vi.stubGlobal('usePortalContract', () => ({ contract: ref(null), status: ref('success') }))
  vi.stubGlobal('usePortalOpenRequestCount', () => ({
    count: computed(() => 0), status: ref('success'), refresh: vi.fn(),
  }))
  vi.stubGlobal('usePortalNotifications', () => ({ unreadCount: ref(0) }))
  vi.stubGlobal('usePortalRecentActivity', () => ({ items: ref([]), status: ref('success'), refresh: vi.fn() }))
  vi.stubGlobal('usePortalInvoices', () => ({
    invoices: computed(() => latest.value ? [latest.value] : []), latest, financialSummary: summary,
    status: ref('success'), error: ref(null), refresh: vi.fn(),
  }))
})

afterEach(() => { vi.useRealTimers() })

describe('invoice obligations rendered across portal surfaces', () => {
  it('shows partial debt after grace as overdue without changing payment data', () => {
    const wrapper = mount(InvoiceDetail, { global: { stubs, components: { PortalStatusBadge } } })
    expect(wrapper.getComponent(PortalStatusBadge).text()).toBe('Quá hạn')
    expect(wrapper.get('.portal-money.portal-type-display').classes()).toContain('portal-money--overdue')
    expect(wrapper.get('[role="progressbar"] > div').classes()).toContain('bg-portal-danger')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('40')
    expect(wrapper.text()).toContain('Đã thanh toán')
    expect(wrapper.text()).toContain('400.000')
    expect(wrapper.text()).toContain('600.000')
    expect(invoice.value.status).toBe('partial')
    expect(invoice.value.balanceAmount).toBe(600_000)
    wrapper.unmount()
  })

  it('keeps partial debt in grace and explains the stored end date', () => {
    vi.setSystemTime(new Date('2026-11-03T03:00:00Z'))
    const wrapper = mount(InvoiceDetail, { global: { stubs, components: { PortalStatusBadge } } })
    expect(wrapper.getComponent(PortalStatusBadge).text()).toBe('Thanh toán một phần')
    expect(wrapper.get('.portal-money.portal-type-display').classes()).toContain('portal-money--due')
    expect(wrapper.text()).toContain('Đang trong thời gian gia hạn đến')
    expect(wrapper.get('[role="progressbar"] > div').classes()).not.toContain('bg-portal-danger')
    wrapper.unmount()
  })

  it.each([
    { status: 'paid' as const, label: 'Đã thanh toán' },
    { status: 'void' as const, label: 'Đã hủy' },
  ])('keeps $status invoices out of overdue payment actions', ({ status, label }) => {
    invoice.value = fixture({ status, balanceAmount: status === 'paid' ? 0 : 600_000 })
    const wrapper = mount(InvoiceDetail, { global: { stubs, components: { PortalStatusBadge } } })
    expect(wrapper.getComponent(PortalStatusBadge).text()).toBe(label)
    expect(wrapper.text()).not.toContain('Bạn đã chuyển khoản?')
    if (status === 'void') expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not invent overdue treatment for a partial invoice with no deadline', () => {
    invoice.value = fixture({ dueDate: null, overdueDate: null })
    const wrapper = mount(InvoiceDetail, { global: { stubs, components: { PortalStatusBadge } } })
    expect(wrapper.getComponent(PortalStatusBadge).text()).toBe('Thanh toán một phần')
    expect(wrapper.text()).toContain('Chưa có hạn thanh toán')
    expect(wrapper.text()).not.toContain('Đang trong thời gian gia hạn')
    wrapper.unmount()
  })

  it('counts overdue days on the home debt card once grace has ended', () => {
    summary.value = {
      outstandingAmount: 600_000, outstandingCount: 1, overdueAmount: 600_000,
      overdueCount: 1, nextInvoice: fixture(),
    }
    const wrapper = mount(Home, { global: { stubs: { ...homeStubs, PortalDebtSummary: false }, components: { PortalDebtSummary } } })
    expect(wrapper.get('[data-debt-figure]').classes()).toContain('portal-money--overdue')
    const due = wrapper.get('[data-debt-due]')
    expect(due.text()).toBe('Hạn thanh toán: 1/11/2026 (quá hạn 5 ngày)')
    expect(due.classes()).toContain('text-portal-danger-ink')
    wrapper.unmount()
  })

  it('keeps a partial debt inside grace as a warning, not overdue, on home', () => {
    vi.setSystemTime(new Date('2026-11-03T03:00:00Z'))
    summary.value = {
      outstandingAmount: 600_000, outstandingCount: 1, overdueAmount: 0,
      overdueCount: 0, nextInvoice: fixture(),
    }
    const wrapper = mount(Home, { global: { stubs: { ...homeStubs, PortalDebtSummary: false }, components: { PortalDebtSummary } } })
    expect(wrapper.get('[data-debt-figure]').classes()).toContain('portal-money--due')
    expect(wrapper.get('[data-debt-due]').text()).toBe('Hạn thanh toán: 1/11/2026 (đã qua hạn 2 ngày)')
    expect(wrapper.text()).toContain('Đang trong thời gian gia hạn đến 4/11/2026')
    wrapper.unmount()
  })

  it('puts the debt card between the greeting and the room card, before opt-in (D3)', () => {
    vi.stubGlobal('usePortalContract', () => ({
      contract: ref({ roomNumber: '101', buildingName: 'Tòa A', assignmentRole: 'primary', contractCode: 'HĐ-A', endDate: '2027-01-01', status: 'active' }),
      status: ref('success'),
    }))
    const wrapper = mount(Home, {
      global: {
        stubs: { ...homeStubs, PortalHomeHero: false, PortalHomeRoomCard: false, IconDocumentText: true, ClientOnly: { template: '<div><slot /></div>' }, PortalPushOptIn: { template: '<aside>Bật thông báo</aside>' } },
        components: { PortalHomeHero, PortalHomeRoomCard },
      },
    })
    expect(wrapper.get('[data-hero-name]').text()).toBe('Khách giả lập')
    expect(wrapper.get('[data-room-code]').text()).toBe('101')
    expect(wrapper.get('[data-portal-identity]').attributes('href')).toBe('/portal/room')
    const text = wrapper.text()
    expect(text.indexOf('Khách giả lập')).toBeLessThan(text.indexOf('Toàn bộ công nợ'))
    expect(text.indexOf('Toàn bộ công nợ')).toBeLessThan(text.indexOf('Tòa A'))
    expect(text.indexOf('Tòa A')).toBeLessThan(text.indexOf('Bật thông báo'))
    wrapper.unmount()
  })
})

