import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { TenantInvoiceListItem } from '~/types/tenant-portal'

function makeList() {
  const items = ref<TenantInvoiceListItem[]>([])
  return {
    items,
    total: computed(() => items.value.length),
    status: ref<'pending' | 'success' | 'error'>('success'),
    error: ref<unknown>(null),
    hasMore: ref(false),
    loadingMore: ref(false),
    loadMoreError: ref<string | null>(null),
    loadMore: vi.fn(),
    refresh: vi.fn(async () => {}),
  }
}

const outstanding = makeList()
const history = makeList()
const groupsState = {
  outstanding,
  history,
  loaded: computed(() => [...outstanding.items.value, ...history.items.value]),
  refresh: vi.fn(async () => {}),
}
const routeState: { query: Record<string, string> } = { query: {} }
const navigateToMock = vi.fn()

vi.stubGlobal('definePageMeta', vi.fn())
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useRoute', () => routeState)
vi.stubGlobal('usePortalChrome', () => ({ chrome: ref({ title: '', back: null }), setChrome: vi.fn() }))
vi.stubGlobal('usePortalInvoiceGroups', () => groupsState)

const InvoicesPage = (await import('../../app/pages/portal/invoices/index.vue')).default
const RealPullToRefresh = (await import('../../app/components/portal/PortalPullToRefresh.vue')).default

const stubs = {
  PortalPullToRefresh: { props: ['onRefresh'], template: '<div><slot /></div>' },
  PortalSkeleton: { props: ['variant'], template: '<div class="skeleton" :data-variant="variant" />' },
  PortalCard: { props: ['padded'], template: '<div class="card"><slot /></div>' },
  PortalEmptyState: {
    props: ['title', 'description', 'tone', 'actionLabel'],
    template: '<div class="empty" :data-tone="tone">{{ title }}</div>',
  },
  PortalStatusBadge: { props: ['status'], template: '<span class="badge">{{ status }}</span>' },
  PortalSpendingChart: { props: ['invoices'], template: '<div data-spending-chart :data-count="invoices.length" />' },
  PortalButton: { template: '<button v-bind="$attrs"><slot /></button>' },
  IconChevronRight: { template: '<span class="chevron" />' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}

function invoice(overrides: Partial<TenantInvoiceListItem> = {}): TenantInvoiceListItem {
  return {
    id: 'inv-1',
    invoiceCode: 'HD-001',
    billingPeriodId: 'p1',
    periodYear: 2026,
    periodMonth: 7,
    buildingId: 'b1',
    buildingName: 'Toa A',
    buildingSlug: 'toa-a',
    roomId: 'r1',
    roomNumber: '101',
    contractId: 'c1',
    contractCode: 'HĐ-1',
    totalAmount: 1_000_000,
    paidAmount: 0,
    balanceAmount: 1_000_000,
    dueDate: '2026-07-15',
    status: 'issued',
    issuedAt: null,
    voidedAt: null,
    voidReason: null,
    notes: null,
    ...overrides,
  }
}

function setInvoices(groups: { outstanding?: TenantInvoiceListItem[], history?: TenantInvoiceListItem[] }) {
  outstanding.items.value = groups.outstanding ?? []
  history.items.value = groups.history ?? []
}

function mountPage() {
  return mount(InvoicesPage, { global: { stubs } })
}

describe('portal invoices page — states', () => {
  beforeEach(() => {
    for (const list of [outstanding, history]) {
      list.items.value = []
      list.status.value = 'success'
      list.error.value = null
      list.hasMore.value = false
      list.loadingMore.value = false
      list.loadMoreError.value = null
      list.loadMore.mockClear()
    }
    groupsState.refresh.mockClear()
    routeState.query = {}
    navigateToMock.mockClear()
  })

  it('shows skeletons while pending', () => {
    outstanding.status.value = 'pending'
    history.status.value = 'pending'
    const wrapper = mountPage()
    expect(wrapper.findAll('.skeleton').length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-ledger-skeleton]')).toHaveLength(6)
    expect(wrapper.find('.empty').exists()).toBe(false)
  })

  it('shows an error state on failure', () => {
    history.error.value = new Error('boom')
    const wrapper = mountPage()
    const empty = wrapper.find('.empty')
    expect(empty.exists()).toBe(true)
    expect(empty.attributes('data-tone')).toBe('error')
  })

  it('keeps the loaded ledger visible while refreshing it', () => {
    setInvoices({ outstanding: [invoice()] })
    outstanding.status.value = 'pending'
    const wrapper = mountPage()
    expect(wrapper.find('[data-invoice-row="inv-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-ledger-skeleton]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows an empty state when there are no invoices', () => {
    const wrapper = mountPage()
    expect(wrapper.find('.empty').text()).toContain('Chưa có hóa đơn')
  })

  it('shows a history loading placeholder instead of its empty copy while history is pending', () => {
    setInvoices({ outstanding: [invoice({ id: 'a' })] })
    history.status.value = 'pending'
    const wrapper = mountPage()
    const group = wrapper.get('[data-invoice-group="history"]')

    expect(group.find('[data-group-loading]').attributes('aria-busy')).toBe('true')
    const status = group.get('[data-group-loading] [role="status"]')
    expect(status.text()).toBe('Đang tải hóa đơn…')
    expect(status.classes()).toContain('sr-only')
    expect(group.text()).not.toContain('Chưa có hóa đơn đã thanh toán hoặc đã hủy.')
  })

  it('shows the outstanding empty copy once both groups settle with history rows', () => {
    setInvoices({ history: [invoice({ id: 'b', status: 'paid' })] })
    const wrapper = mountPage()
    const group = wrapper.get('[data-invoice-group="outstanding"]')

    expect(group.text()).toContain('Không có hóa đơn cần thanh toán.')
    expect(group.find('[data-group-loading]').exists()).toBe(false)
  })

  it('shows the outstanding loading placeholder instead of its empty copy while outstanding is pending', () => {
    setInvoices({ history: [invoice({ id: 'b', status: 'paid' })] })
    outstanding.status.value = 'pending'
    const wrapper = mountPage()
    const group = wrapper.get('[data-invoice-group="outstanding"]')

    expect(group.find('[data-group-loading]').attributes('aria-busy')).toBe('true')
    expect(group.text()).not.toContain('Không có hóa đơn cần thanh toán.')
  })

  it('renders Cần thanh toán above Lịch sử and keeps an old unpaid invoice in the first group', () => {
    setInvoices({
      outstanding: [invoice({ id: 'old-unpaid', invoiceCode: 'INV-OLD-UNPAID', periodYear: 2024, periodMonth: 3 })],
      history: [invoice({ id: 'paid-1', invoiceCode: 'INV-PAID', periodYear: 2026, status: 'paid', paidAmount: 1_000_000, balanceAmount: 0 })],
    })
    const wrapper = mountPage()
    const text = wrapper.text()

    expect(text.indexOf('Cần thanh toán')).toBeLessThan(text.indexOf('Lịch sử'))
    expect(wrapper.get('[data-invoice-group="outstanding"]').text()).toContain('INV-OLD-UNPAID')
    expect(wrapper.get('[data-invoice-group="history"]').text()).not.toContain('INV-OLD-UNPAID')
    expect(wrapper.get('[data-invoice-group="history"]').text()).toContain('INV-PAID')
  })

  it('lists outstanding invoices in one card without year headings', () => {
    setInvoices({
      outstanding: [
        invoice({ id: 'a', periodYear: 2024 }),
        invoice({ id: 'b', periodYear: 2026 }),
      ],
    })
    const wrapper = mountPage()
    const group = wrapper.get('[data-invoice-group="outstanding"]')

    expect(group.findAll('[data-invoice-year]')).toHaveLength(0)
    expect(group.findAll('.card')).toHaveLength(1)
    expect(group.findAll('[data-invoice-row]').map(row => row.attributes('data-invoice-row'))).toEqual(['a', 'b'])
  })

  it('says nothing is due when only history exists', () => {
    setInvoices({ history: [invoice({ status: 'paid', paidAmount: 1_000_000, balanceAmount: 0 })] })
    const wrapper = mountPage()

    expect(wrapper.get('[data-invoice-group="outstanding"]').text()).toContain('Không có hóa đơn cần thanh toán.')
    expect(wrapper.find('.empty').exists()).toBe(false)
  })

  it('groups history by year with the latest billing period first', () => {
    setInvoices({
      history: [
        invoice({ id: 'feb-2025', periodYear: 2025, periodMonth: 2, status: 'paid' }),
        invoice({ id: 'jan-2026', periodMonth: 1, status: 'paid' }),
        invoice({ id: 'dec-2025', periodYear: 2025, periodMonth: 12, status: 'paid' }),
      ],
    })
    const wrapper = mountPage()
    const group = wrapper.get('[data-invoice-group="history"]')

    expect(group.findAll('[data-invoice-year]').map(year => year.attributes('data-invoice-year'))).toEqual(['2026', '2025'])
    expect(group.findAll('[data-invoice-row]').map(row => row.attributes('data-invoice-row'))).toEqual([
      'jan-2026',
      'dec-2025',
      'feb-2025',
    ])
    expect(group.findAll('.card')).toHaveLength(2)
  })

  it('renders a polished statement row with formatted due date and payment context', () => {
    setInvoices({
      outstanding: [invoice({ id: 'a', paidAmount: 250_000, balanceAmount: 750_000 })],
      history: [invoice({ id: 'b', status: 'paid', paidAmount: 1_000_000, balanceAmount: 0 })],
    })
    const wrapper = mountPage()

    expect(wrapper.text()).not.toContain('Sao kê')
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.text()).toContain('2 hóa đơn')
    // D11: the month numeral uses the shared title role, not ad-hoc sizes.
    expect(wrapper.findAll('[data-invoice-row] .portal-type-title')).toHaveLength(2)
    expect(wrapper.html()).not.toContain('text-xl')
    expect(wrapper.html()).not.toContain('opacity-')
    expect(wrapper.text()).toContain('Hạn thanh toán 15/7/2026')
    expect(wrapper.findAll('.badge')).toHaveLength(2)
    expect(wrapper.findAll('.portal-money')).toHaveLength(2)
    expect(wrapper.findAll('.portal-money-unit').every(unit => unit.text() === '₫')).toBe(true)
    expect(wrapper.text()).toContain('Đã trả 250.000 ₫')
  })

  it('makes the whole ledger row a single link to the invoice', async () => {
    setInvoices({ outstanding: [invoice()] })
    const wrapper = mountPage()
    const row = wrapper.get('[data-invoice-row="inv-1"]')

    expect(row.element.tagName).toBe('A')
    expect(row.attributes('href')).toBe('/portal/invoices/inv-1')
    expect(row.findAll('button, a')).toHaveLength(0)
  })

  it('never asks to pay a void invoice that retains a historical balance', () => {
    setInvoices({ history: [invoice({ status: 'void', balanceAmount: 750_000, dueDate: null })] })
    const wrapper = mountPage()
    expect(wrapper.text()).not.toContain('Còn phải thanh toán')
    expect(wrapper.text()).toContain('Giá trị trước khi hủy')
    expect(wrapper.text()).toContain('Chưa có hạn thanh toán')
    expect(wrapper.get('.portal-money').text()).toBe('1.000.000₫')
  })

  it('keeps long statuses in normal flow on narrow screens', () => {
    setInvoices({ outstanding: [invoice({ status: 'partial' })] })
    const wrapper = mountPage()
    const status = wrapper.get('[data-invoice-status]')

    expect(status.classes()).toContain('col-start-2')
    expect(status.classes()).not.toContain('absolute')
    expect(wrapper.get('[data-invoice-row]').classes()).toContain('active:bg-portal-surface-muted')
  })

  it('loads more history without touching the outstanding group', async () => {
    setInvoices({
      outstanding: [invoice({ id: 'a' })],
      history: [invoice({ id: 'b', status: 'paid' })],
    })
    history.hasMore.value = true
    const wrapper = mountPage()

    expect(wrapper.get('[data-invoice-group="outstanding"]').text()).not.toContain('Tải thêm hóa đơn')
    await wrapper.get('[data-invoice-group="history"] button').trigger('click')
    expect(history.loadMore).toHaveBeenCalledTimes(1)
    expect(outstanding.loadMore).not.toHaveBeenCalled()
  })

  it('announces a failed load more and the end of the history', () => {
    setInvoices({ history: [invoice({ status: 'paid' })] })
    history.loadMoreError.value = 'Không thể tải thêm hóa đơn.'
    const wrapper = mountPage()

    expect(wrapper.get('[data-invoice-group="history"] [role="alert"]').text()).toContain('Không thể tải thêm hóa đơn.')
    expect(wrapper.get('[data-invoice-group="history"]').text()).toContain('Đã hiển thị toàn bộ hóa đơn.')
  })

  it('labels the chart scope and sits it after the history group', () => {
    setInvoices({
      outstanding: [invoice({ id: 'a', periodMonth: 7 })],
      history: [invoice({ id: 'b', periodMonth: 6, status: 'paid' }), invoice({ id: 'c', periodMonth: 5, status: 'paid' })],
    })
    const wrapper = mountPage()
    const text = wrapper.text()

    expect(text).toMatch(/Theo \d+ hóa đơn đã tải, tối đa 6 tháng/)
    expect(text).toContain('Theo 3 hóa đơn đã tải, tối đa 6 tháng')
    expect(text.indexOf('Lịch sử')).toBeLessThan(text.indexOf('Theo 3 hóa đơn'))
    expect(text).toContain('Bình quân mỗi tháng')
    expect(text).toContain('Tỷ lệ đã thanh toán')
    expect(wrapper.get('[data-spending-chart]').attributes('data-count')).toBe('3')
  })

  it('hides the chart until two distinct months are loaded', () => {
    setInvoices({ outstanding: [invoice({ id: 'a' }), invoice({ id: 'b', invoiceCode: 'HD-002' })] })
    const wrapper = mountPage()

    expect(wrapper.find('[data-spending-chart]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('hóa đơn đã tải')
  })

  it('scrolls the outstanding group into view for ?view=outstanding', async () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    routeState.query = { view: 'outstanding' }
    setInvoices({ outstanding: [invoice()] })
    const wrapper = mount(InvoicesPage, { global: { stubs }, attachTo: document.body })
    await flushPromises()

    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(wrapper.get('[data-invoice-group="outstanding"]').element)
    wrapper.unmount()
  })

  it('does not scroll without the outstanding view hint', async () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    setInvoices({ outstanding: [invoice()] })
    const wrapper = mount(InvoicesPage, { global: { stubs }, attachTo: document.body })
    await flushPromises()

    expect(scrollIntoView).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('announces a failed pull-to-refresh even though the Nuxt refresh resolves', async () => {
    setInvoices({ outstanding: [invoice()] })
    // useFetch/useAsyncData refresh never rejects: it resolves and records the error.
    groupsState.refresh.mockImplementationOnce(async () => { outstanding.error.value = new Error('offline') })
    const wrapper = mount(InvoicesPage, {
      global: { stubs: { ...stubs, PortalPullToRefresh: RealPullToRefresh, IconRefresh: true, PortalButton: true } },
    })
    const root = wrapper.findComponent(RealPullToRefresh)
    await root.trigger('touchstart', { touches: [{ clientY: 0 }] })
    await root.trigger('touchmove', { touches: [{ clientY: 220 }] })
    await root.trigger('touchend')
    await flushPromises()
    expect(wrapper.get('[data-refresh-status]').text()).toBe('Chưa cập nhật được. Kéo xuống để thử lại.')
    wrapper.unmount()
  })

  it('confirms a pull-to-refresh only after the ledger actually reloaded', async () => {
    setInvoices({ outstanding: [invoice()] })
    const wrapper = mount(InvoicesPage, { global: { stubs } })
    const onRefresh = wrapper.findComponent(stubs.PortalPullToRefresh).props('onRefresh') as () => Promise<boolean>
    await expect(onRefresh()).resolves.toBe(true)
    expect(groupsState.refresh).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
