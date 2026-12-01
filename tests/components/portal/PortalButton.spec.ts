import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PortalButton from '~/components/portal/PortalButton.vue'

const stubs = { IconSpinner: true }

describe('PortalButton', () => {
  it('uses the refreshed primary and visible focus treatment', () => {
    const wrapper = mount(PortalButton, { global: { stubs } })
    expect(wrapper.classes()).toEqual(expect.arrayContaining([
      'bg-portal-accent',
      'active:scale-[0.98]',
      'focus-visible:ring-2',
      'focus-visible:ring-portal-accent',
      'motion-reduce:transition-none',
    ]))
  })

  it('outlines the secondary variant with the control border token', () => {
    const wrapper = mount(PortalButton, { props: { variant: 'secondary' }, global: { stubs } })
    expect(wrapper.classes()).toContain('border-portal-border-control')
    expect(wrapper.classes()).not.toContain('border-portal-border')
  })

  it('requires an accessible label for an icon-only button', () => {
    expect(() => mount(PortalButton, {
      props: { iconOnly: true },
      global: { stubs },
    })).toThrow('ariaLabel is required when iconOnly is true')
  })

  it('forwards the accessible label for an icon-only button', () => {
    const wrapper = mount(PortalButton, {
      props: { iconOnly: true, ariaLabel: 'Đóng' },
      global: { stubs },
    })
    expect(wrapper.attributes('aria-label')).toBe('Đóng')
  })

  it('disables the button and exposes busy state while loading', () => {
    const wrapper = mount(PortalButton, {
      props: { loading: true },
      global: { stubs },
    })
    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.attributes('aria-busy')).toBe('true')
  })
})
