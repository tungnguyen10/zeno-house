import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalManagementContact from '~/components/portal/PortalManagementContact.vue'

const stubs = { IconPhone: true, IconZalo: true }

describe('PortalManagementContact (D7)', () => {
  it('renders tap-to-call and Zalo links for the stored numbers', () => {
    const wrapper = mount(PortalManagementContact, {
      props: { contact: { phone: '0901234567', zalo: '0912345678' } },
      global: { stubs },
    })

    const call = wrapper.get('a[href="tel:0901234567"]')
    expect(call.text()).toContain('Gọi ban quản lý')
    expect(call.text()).toContain('0901 234 567')
    const zalo = wrapper.get('a[href="https://zalo.me/0912345678"]')
    expect(zalo.text()).toContain('Nhắn Zalo')
    expect(zalo.attributes('target')).toBe('_blank')
    expect(zalo.attributes('rel')).toBe('noopener noreferrer')
    for (const link of [call, zalo]) expect(link.classes()).toContain('min-h-11')
  })

  it('shows only the channels that exist', () => {
    const wrapper = mount(PortalManagementContact, {
      props: { contact: { phone: null, zalo: '0912345678' } },
      global: { stubs },
    })
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(false)
    expect(wrapper.find('a[href^="https://zalo.me/"]').exists()).toBe(true)
  })

  it('renders nothing when management has not published a contact', () => {
    expect(mount(PortalManagementContact, { props: { contact: null }, global: { stubs } }).html()).toBe('<!--v-if-->')
    expect(mount(PortalManagementContact, { props: { contact: { phone: null, zalo: null } }, global: { stubs } }).html()).toBe('<!--v-if-->')
  })
})
