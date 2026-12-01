import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalHomeShortcuts from '~/components/portal/PortalHomeShortcuts.vue'
import type { TenantManagementContact } from '~/types/tenant-portal'

function render(contact: TenantManagementContact | null) {
  return mount(PortalHomeShortcuts, {
    props: { contact },
    global: {
      stubs: {
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        IconAlertCircle: true,
        IconPhone: true,
        IconZalo: true,
      },
    },
  })
}

describe('PortalHomeShortcuts', () => {
  it('always links the report shortcut to the compose route', () => {
    const wrapper = render(null)
    expect(wrapper.get('a[href="/portal/requests?compose=1"]').text()).toContain('Báo sự cố')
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
    expect(wrapper.findAll('a')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Gọi ban quản lý')
    expect(wrapper.text()).not.toContain('Nhắn Zalo')
  })

  it('keeps every shortcut at the 44px touch minimum', () => {
    for (const link of render({ phone: '0901234567', zalo: '0907654321' }).findAll('a')) {
      expect(link.classes()).toContain('min-h-11')
    }
  })
})
