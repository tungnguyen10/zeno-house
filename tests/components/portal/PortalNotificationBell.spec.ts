import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import PortalNotificationBell from '~/components/portal/PortalNotificationBell.vue'

const unreadCount = ref(0)
const route = reactive({ path: '/portal' })
vi.stubGlobal('usePortalNotifications', () => ({ unreadCount, revision: ref('r1'), stale: ref(false), invalidate: vi.fn() }))
vi.stubGlobal('useRoute', () => route)

const NuxtLink = { props: ['to'], template: '<a :href="to"><slot /></a>' }

function mountBell() {
  return mount(PortalNotificationBell, { global: { stubs: { NuxtLink, IconBell: true } } })
}

afterEach(() => {
  unreadCount.value = 0
  route.path = '/portal'
})

describe('PortalNotificationBell', () => {
  it('opens the inbox with a plain label and no badge when nothing is unread', () => {
    const wrapper = mountBell()
    const link = wrapper.get('a')
    expect(link.attributes('href')).toBe('/portal/notifications')
    expect(link.attributes('aria-label')).toBe('Thông báo')
    expect(wrapper.find('[data-notification-badge]').exists()).toBe(false)
    expect(link.classes()).toEqual(expect.arrayContaining(['min-h-[44px]', 'min-w-[44px]', 'focus-visible:ring-2']))
  })

  it('shows the server unread count and announces it', () => {
    unreadCount.value = 3
    const wrapper = mountBell()
    expect(wrapper.get('a').attributes('aria-label')).toBe('Thông báo, 3 chưa đọc')
    const badge = wrapper.get('[data-notification-badge]')
    expect(badge.text()).toBe('3')
    expect(badge.attributes('aria-hidden')).toBe('true')
  })

  it('caps the visible badge at 9+ while the label keeps the exact count', () => {
    unreadCount.value = 12
    const wrapper = mountBell()
    expect(wrapper.get('[data-notification-badge]').text()).toBe('9+')
    expect(wrapper.get('a').attributes('aria-label')).toBe('Thông báo, 12 chưa đọc')
  })

  it('marks itself current inside the inbox and its detail pages', () => {
    route.path = '/portal/notifications/n1'
    const wrapper = mountBell()
    expect(wrapper.get('a').attributes('aria-current')).toBe('page')
  })
})
