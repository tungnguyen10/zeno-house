import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PortalHomeActivity from '~/components/portal/PortalHomeActivity.vue'
import type { TenantNotificationListItem } from '~/types/tenant-notifications'

const stubs = {
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  PortalCard: { template: '<div><slot /></div>' },
  PortalSkeleton: true,
  PortalButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  IconBell: true,
  IconChevronRight: true,
  IconMessageCircle: true,
  IconReceipt: true,
}

const issued: TenantNotificationListItem = {
  id: 'n1', kind: 'invoice.issued', title: 'Hóa đơn tháng 11/2026 đã được phát hành',
  createdAt: '2026-12-01T02:20:00Z', readAt: null, isRead: false,
}
const announcement: TenantNotificationListItem = {
  id: 'n2', kind: 'announcement.published', title: 'Bảo trì thang máy',
  createdAt: '2026-11-30T07:30:00Z', readAt: '2026-11-30T08:00:00Z', isRead: true,
}

function render(props: Partial<InstanceType<typeof PortalHomeActivity>['$props']> = {}) {
  return mount(PortalHomeActivity, {
    props: { items: [issued, announcement], status: 'success', openRequests: 0, ...props },
    global: { stubs },
  })
}

describe('PortalHomeActivity', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('lists notifications newest first with a Vietnam-clock time and links to each one', () => {
    const rows = render().findAll('[data-activity-row="notification"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.attributes('href')).toBe('/portal/notifications/n1')
    expect(rows[0]!.text()).toContain('Hôm nay, 09:20')
    expect(rows[1]!.text()).toContain('Hôm qua, 14:30')
  })

  it('marks unread rows for sight and for screen readers', () => {
    const rows = render().findAll('[data-activity-row="notification"]')
    expect(rows[0]!.attributes('data-unread')).toBe('true')
    expect(rows[0]!.text()).toContain('Chưa đọc')
    expect(rows[1]!.attributes('data-unread')).toBe('false')
    expect(rows[1]!.text()).not.toContain('Chưa đọc')
  })

  it('leads with open support requests when there are any', () => {
    const wrapper = render({ openRequests: 2 })
    const first = wrapper.get('li [data-activity-row]')
    expect(first.attributes('data-activity-row')).toBe('requests')
    expect(first.attributes('href')).toBe('/portal/requests')
    expect(first.text()).toContain('2 yêu cầu đang được xử lý')
  })

  it('links the section to the full notification inbox', () => {
    expect(render().get('a[href="/portal/notifications"]').text()).toContain('Xem tất cả')
  })

  it('explains an empty history instead of rendering a blank card', () => {
    const wrapper = render({ items: [] })
    expect(wrapper.get('[data-activity-empty]').text()).toContain('Chưa có hoạt động nào')
    expect(wrapper.find('[data-activity-row]').exists()).toBe(false)
  })

  it('shows skeleton rows only while the first page loads', () => {
    expect(render({ items: [], status: 'pending' }).find('[role="status"]').exists()).toBe(true)
    expect(render({ status: 'pending' }).find('[role="status"]').exists()).toBe(false)
  })

  it('offers a retry when the first load fails but keeps rows from an earlier load', async () => {
    const failed = render({ items: [], status: 'error' })
    expect(failed.get('[data-activity-error]').text()).toContain('Chưa tải được hoạt động gần đây')
    await failed.get('button').trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
    expect(render({ status: 'error' }).findAll('[data-activity-row]')).toHaveLength(2)
  })
})
