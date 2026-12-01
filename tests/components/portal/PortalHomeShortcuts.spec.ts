import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalHomeShortcuts from '~/components/portal/PortalHomeShortcuts.vue'
import type { TenantManagementContact } from '~/types/tenant-portal'

function render(contact: TenantManagementContact | null, openRequests = 0) {
  return mount(PortalHomeShortcuts, {
    props: { contact, openRequests },
    global: {
      stubs: {
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        IconAlertCircle: true,
        IconMessageCircle: true,
        IconPhone: true,
        IconZalo: true,
      },
    },
  })
}

describe('PortalHomeShortcuts', () => {
  it('titles the grid as quick support', () => {
    expect(render(null).get('h2').text()).toBe('Hỗ trợ nhanh')
  })

  it('always links the report shortcut to the compose route', () => {
    const wrapper = render(null)
    expect(wrapper.get('a[href="/portal/requests?compose=1"]').text()).toContain('Báo sự cố')
  })

  it('links my requests and badges the open count only when there is one', () => {
    const idle = render(null)
    expect(idle.get('[data-shortcut-requests]').attributes('href')).toBe('/portal/requests')
    expect(idle.find('[data-open-requests]').exists()).toBe(false)
    expect(render(null, 3).get('[data-open-requests]').text()).toBe('3 đang xử lý')
  })

  it('renders call and Zalo links when both numbers are published', () => {
    const wrapper = render({ phone: '0901234567', zalo: '0907654321' })
    expect(wrapper.get('a[href="tel:0901234567"]').text()).toContain('Gọi ban quản lý')
    const zalo = wrapper.get('a[href="https://zalo.me/0907654321"]')
    expect(zalo.text()).toContain('Nhắn Zalo')
    expect(zalo.attributes('target')).toBe('_blank')
    expect(zalo.attributes('rel')).toContain('noopener')
  })

  it('renders only the contact channel that has a number', () => {
    const wrapper = render({ phone: '0901234567', zalo: null })
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(true)
    expect(wrapper.find('a[href^="https://zalo.me/"]').exists()).toBe(false)
  })

  it('omits contact shortcuts without a placeholder when there is no number', () => {
    const wrapper = render({ phone: null, zalo: null })
    expect(wrapper.findAll('a')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Gọi ban quản lý')
    expect(wrapper.text()).not.toContain('Nhắn Zalo')
  })

  it('keeps every shortcut above the 44px touch minimum in both layouts', () => {
    for (const link of render({ phone: '0901234567', zalo: '0907654321' }).findAll('a')) {
      expect(link.classes()).toEqual(expect.arrayContaining(['min-h-16', 'flex-col']))
    }
    for (const link of render(null).findAll('a')) {
      expect(link.classes()).toContain('min-h-12')
      expect(link.classes()).not.toContain('flex-col')
    }
  })
})
