import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { TenantNotificationDetail, TenantNotificationFilter, TenantNotificationListItem } from '~/types/tenant-notifications'

const inbox = {
  filter: ref<TenantNotificationFilter>('all'),
  items: ref<TenantNotificationListItem[]>([]),
  status: ref<'pending' | 'success' | 'error'>('success'),
  error: ref<string | null>(null),
  hasMore: ref(false),
  loadingMore: ref(false),
  loadMoreError: ref<string | null>(null),
  markingAll: ref(false),
  refresh: vi.fn(async () => {}),
  loadMore: vi.fn(async () => {}),
  setFilter: vi.fn(async (next: TenantNotificationFilter) => { inbox.filter.value = next }),
  markAllRead: vi.fn(async () => true),
}
const unreadCount = ref(0)
const invalidate = vi.fn()
const online = ref(true)
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
const navigateToMock = vi.fn()
const setChrome = vi.fn()

const detailState = {
  notification: ref<TenantNotificationDetail | null>(null),
  status: ref<'pending' | 'success' | 'error'>('success'),
  error: ref<unknown>(null),
  refresh: vi.fn(async () => {}),
}

vi.stubGlobal('definePageMeta', vi.fn())
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useRoute', () => ({ params: { id: 'n1' }, path: '/portal/notifications/n1' }))
vi.stubGlobal('usePortalChrome', () => ({ chrome: ref({ title: '', back: null }), setChrome }))
vi.stubGlobal('usePortalNotificationInbox', () => inbox)
vi.stubGlobal('usePortalNotificationDetail', () => detailState)
vi.stubGlobal('usePortalContract', () => ({ contract: ref(null) }))
vi.stubGlobal('usePortalNotifications', () => ({ unreadCount, revision: ref('r1'), stale: ref(false), invalidate }))
vi.stubGlobal('usePortalConnection', () => ({ online, reconnected: ref(false) }))
vi.stubGlobal('usePortalToast', () => toast)

const InboxPage = (await import('../../app/pages/portal/notifications/index.vue')).default
const DetailPage = (await import('../../app/pages/portal/notifications/[id].vue')).default

const stubs = {
  PortalPullToRefresh: { props: ['onRefresh'], template: '<div><slot /></div>' },
  PortalSkeleton: { props: ['variant'], template: '<div class="skeleton" />' },
  PortalCard: { props: ['padded'], template: '<div class="card"><slot /></div>' },
  PortalEmptyState: {
    props: ['title', 'description', 'tone', 'actionLabel'],
    emits: ['action'],
    template: '<div class="empty" :data-tone="tone"><p>{{ title }}</p><p>{{ description }}</p><button v-if="actionLabel" class="empty-action" @click="$emit(\'action\')">{{ actionLabel }}</button></div>',
  },
  PortalButton: {
    props: ['loading', 'disabled', 'variant', 'size', 'block'],
    template: '<button class="portal-button" :disabled="disabled || loading" :data-loading="loading"><slot /></button>',
  },
  PortalChip: {
    props: ['selected', 'interactive', 'tone'],
    emits: ['select'],
    template: '<button class="chip" :aria-pressed="selected" @click="$emit(\'select\')"><slot /></button>',
  },
  PortalStatusBadge: { props: ['status'], template: '<span class="badge">{{ status }}</span>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconBell: true,
  IconReceipt: true,
  IconChevronRight: true,
  IconRefresh: true,
  IconCheckCircle: true,
}

function item(id: string, isRead = false): TenantNotificationListItem {
  return { id, kind: 'invoice.issued', title: 'Hóa đơn mới', createdAt: '2026-11-30T01:00:00Z', readAt: isRead ? '2026-11-30T02:00:00Z' : null, isRead }
}

function detail(overrides: Partial<TenantNotificationDetail> = {}): TenantNotificationDetail {
  return { ...item('n1'), invoiceAvailable: false, invoice: null, announcement: null, ...overrides }
}

beforeEach(() => {
  inbox.filter.value = 'all'
  inbox.items.value = []
  inbox.status.value = 'success'
  inbox.error.value = null
  inbox.hasMore.value = false
  inbox.loadingMore.value = false
  inbox.loadMoreError.value = null
  inbox.markingAll.value = false
  unreadCount.value = 0
  online.value = true
  detailState.notification.value = null
  detailState.status.value = 'success'
  detailState.error.value = null
  vi.clearAllMocks()
})

describe('portal notifications inbox page', () => {
  it('sets the header chrome and shows skeletons on first load', () => {
    inbox.status.value = 'pending'
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(setChrome).toHaveBeenCalledWith({ title: 'Thông báo', back: null })
    expect(wrapper.findAll('.skeleton').length).toBeGreaterThan(0)
  })

  it('shows an empty state for each filter and lets the unread filter return to all', async () => {
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(wrapper.get('.empty').text()).toContain('Chưa có thông báo')

    inbox.filter.value = 'unread'
    await flushPromises()
    expect(wrapper.get('.empty').text()).toContain('Không có thông báo chưa đọc')
    await wrapper.get('.empty-action').trigger('click')
    expect(inbox.setFilter).toHaveBeenCalledWith('all')
  })

  it('switches filters with pressed chips', async () => {
    const wrapper = mount(InboxPage, { global: { stubs } })
    const chips = wrapper.findAll('.chip')
    expect(chips.map(chip => chip.text())).toEqual(['Tất cả', 'Chưa đọc'])
    expect(chips[0]!.attributes('aria-pressed')).toBe('true')
    await chips[1]!.trigger('click')
    expect(inbox.setFilter).toHaveBeenCalledWith('unread')
  })

  it('reports a pull-to-refresh failure from the inbox status instead of success', async () => {
    inbox.items.value = [item('n1')]
    inbox.refresh.mockImplementationOnce(async () => { inbox.status.value = 'error' })
    const wrapper = mount(InboxPage, { global: { stubs } })
    const onRefresh = wrapper.findComponent(stubs.PortalPullToRefresh).props('onRefresh') as () => Promise<boolean>
    await expect(onRefresh()).resolves.toBe(false)
    inbox.status.value = 'success'
    await expect(onRefresh()).resolves.toBe(true)
  })

  it('shows an error with retry, and an offline explanation when the device is offline', async () => {
    inbox.status.value = 'error'
    inbox.error.value = 'Không tải được thông báo.'
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(wrapper.get('.empty').attributes('data-tone')).toBe('error')
    await wrapper.get('.empty-action').trigger('click')
    expect(inbox.refresh).toHaveBeenCalledOnce()
    expect(invalidate).toHaveBeenCalledOnce()

    online.value = false
    await flushPromises()
    expect(wrapper.get('.empty').text()).toContain('Đang ngoại tuyến')
  })

  it('lists newest first with unread markers, links rows to detail, and loads more', async () => {
    inbox.items.value = [item('n2'), item('n1', true)]
    inbox.hasMore.value = true
    const wrapper = mount(InboxPage, { global: { stubs } })
    const rows = wrapper.findAll('[data-notification-row]')
    expect(rows.map(row => row.attributes('href'))).toEqual(['/portal/notifications/n2', '/portal/notifications/n1'])
    expect(rows[0]!.attributes('data-unread')).toBe('true')
    expect(rows[0]!.text()).toContain('Chưa đọc')
    expect(rows[1]!.attributes('data-unread')).toBe('false')

    const more = wrapper.findAll('.portal-button').find(button => button.text() === 'Tải thêm thông báo')!
    await more.trigger('click')
    expect(inbox.loadMore).toHaveBeenCalledOnce()
  })

  it('shows a load-more error inline and the end-of-list note when complete', async () => {
    inbox.items.value = [item('n1')]
    inbox.loadMoreError.value = 'Không tải thêm được thông báo.'
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(wrapper.get('[role="alert"]').text()).toContain('Không tải thêm được thông báo.')
    expect(wrapper.text()).toContain('Đã hiển thị toàn bộ thông báo.')
  })

  it('marks all read through the composable and confirms with a toast', async () => {
    inbox.items.value = [item('n1')]
    unreadCount.value = 1
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(wrapper.text()).toContain('1 thông báo chưa đọc')
    const action = wrapper.findAll('.portal-button').find(button => button.text() === 'Đánh dấu tất cả đã đọc')!
    expect(action.attributes('disabled')).toBeUndefined()
    await action.trigger('click')
    await flushPromises()
    expect(inbox.markAllRead).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith('Đã đánh dấu tất cả thông báo là đã đọc.')

    inbox.markAllRead.mockResolvedValueOnce(false)
    await action.trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledOnce()
  })

  it('disables mark-all when nothing is unread', () => {
    inbox.items.value = [item('n1', true)]
    const wrapper = mount(InboxPage, { global: { stubs } })
    const action = wrapper.findAll('.portal-button').find(button => button.text() === 'Đánh dấu tất cả đã đọc')!
    expect(action.attributes('disabled')).toBeDefined()
  })

  it('states there is nothing unread and shows no unread markers when the count is zero', () => {
    inbox.items.value = [item('n1', true)]
    const wrapper = mount(InboxPage, { global: { stubs } })
    expect(wrapper.get('h2').text()).toBe('Không có thông báo chưa đọc')
    expect(wrapper.find('[data-unread="true"]').exists()).toBe(false)
  })
})

describe('portal notification detail page', () => {
  it('summarises an available invoice and links to it', async () => {
    detailState.notification.value = detail({
      invoiceAvailable: true,
      invoice: { invoiceId: 'inv-9', invoiceCode: 'HD-009', periodLabel: '11/2026', periodMonth: 11, periodYear: 2026, totalAmount: 3_500_000, status: 'issued' },
    })
    const wrapper = mount(DetailPage, { global: { stubs } })
    expect(setChrome).toHaveBeenCalledWith({ title: 'Thông báo', back: '/portal/notifications' })
    expect(wrapper.text()).toContain('HD-009')
    expect(wrapper.text()).toContain('11/2026')
    expect(wrapper.get('.badge').text()).toBe('issued')
    const open = wrapper.findAll('.portal-button').find(button => button.text() === 'Xem và thanh toán')!
    await open.trigger('click')
    expect(navigateToMock).toHaveBeenCalledWith('/portal/invoices/inv-9')
  })

  it('keeps a neutral invoice link once the invoice is settled', () => {
    detailState.notification.value = detail({
      invoiceAvailable: true,
      invoice: { invoiceId: 'inv-9', invoiceCode: 'HD-009', periodLabel: '11/2026', periodMonth: 11, periodYear: 2026, totalAmount: 3_500_000, status: 'paid' },
    })
    const wrapper = mount(DetailPage, { global: { stubs } })
    expect(wrapper.findAll('.portal-button').some(button => button.text() === 'Xem hóa đơn')).toBe(true)
    expect(wrapper.findAll('.portal-button').some(button => button.text() === 'Xem và thanh toán')).toBe(false)
  })

  it('shows a manager announcement body without any invoice link or invoice fallback', () => {
    detailState.notification.value = detail({
      kind: 'announcement.published',
      title: 'Cúp nước sáng thứ Bảy',
      announcement: { title: 'Cúp nước sáng thứ Bảy', body: 'Dòng 1\nDòng 2' },
    })
    const wrapper = mount(DetailPage, { global: { stubs } })
    expect(wrapper.get('h2').text()).toBe('Cúp nước sáng thứ Bảy')
    expect(wrapper.text()).toContain('Quản lý tòa nhà')
    expect(wrapper.find('.whitespace-pre-line').text()).toBe('Dòng 1\nDòng 2')
    expect(wrapper.text()).not.toContain('Hóa đơn không còn khả dụng')
    expect(wrapper.findAll('.portal-button').some(button => button.text() === 'Xem hóa đơn')).toBe(false)
  })

  it('explains when the invoice is no longer available', () => {
    detailState.notification.value = detail()
    const wrapper = mount(DetailPage, { global: { stubs } })
    expect(wrapper.text()).toContain('Hóa đơn không còn khả dụng')
    expect(wrapper.findAll('.portal-button').some(button => button.text() === 'Xem hóa đơn')).toBe(false)
  })

  it('shows loading and a retryable error', async () => {
    detailState.status.value = 'pending'
    const loading = mount(DetailPage, { global: { stubs } })
    expect(loading.findAll('.skeleton').length).toBeGreaterThan(0)

    detailState.status.value = 'error'
    detailState.error.value = new Error('network')
    const failed = mount(DetailPage, { global: { stubs } })
    expect(failed.get('.empty').attributes('data-tone')).toBe('error')
    await failed.get('.empty-action').trigger('click')
    expect(detailState.refresh).toHaveBeenCalledOnce()
  })
})
