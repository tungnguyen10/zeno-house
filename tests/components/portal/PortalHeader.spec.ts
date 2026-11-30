import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import PortalHeader from '~/components/portal/PortalHeader.vue'

vi.stubGlobal('usePortalChrome', () => ({
  chrome: ref({ title: 'Chi tiết hóa đơn', back: '/portal/invoices' }),
}))
const routerBack = vi.fn()
const navigate = vi.fn()
vi.stubGlobal('useRouter', () => ({ back: routerBack }))
vi.stubGlobal('navigateTo', navigate)

const resolvedTheme = ref<'light' | 'dark'>('dark')
const toggleTheme = vi.fn()
vi.stubGlobal('usePortalTheme', () => ({ resolvedTheme, toggleTheme }))

describe('PortalHeader', () => {
  it('keeps safe-area padding and gives the back control an accessible focus state', () => {
    const wrapper = mount(PortalHeader, {
      global: { stubs: { IconArrowLeft: true } },
    })
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['portal-safe-top', 'portal-safe-x']))
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Quay lại')
    expect(button.classes()).toEqual(expect.arrayContaining([
      'focus-visible:ring-2',
      'focus-visible:ring-portal-chrome-ink',
    ]))
  })

  it('uses the portal heading type role for the current page title', () => {
    const wrapper = mount(PortalHeader, {
      global: { stubs: { IconArrowLeft: true } },
    })
    expect(wrapper.get('h1').classes()).toContain('portal-type-heading')
  })

  it('provides a labelled theme control that requests the opposite appearance', async () => {
    const wrapper = mount(PortalHeader, {
      global: { stubs: { IconArrowLeft: true, IconSun: true, IconMoon: true } },
    })

    const control = wrapper.get('[aria-label="Chuyển sang giao diện sáng"]')
    await control.trigger('click')

    expect(toggleTheme).toHaveBeenCalledOnce()
    expect(control.classes()).toEqual(expect.arrayContaining([
      'min-h-[44px]',
      'min-w-[44px]',
      'focus-visible:ring-2',
    ]))
    expect(wrapper.find('icon-sun-stub').exists()).toBe(true)
  })

  it('places the notification bell in the header chrome on every width', () => {
    const wrapper = mount(PortalHeader, {
      global: { stubs: { IconArrowLeft: true, IconSun: true, IconMoon: true, PortalNotificationBell: true } },
    })

    const bell = wrapper.find('portal-notification-bell-stub')
    expect(bell.exists()).toBe(true)
    expect(bell.classes().some(name => name.includes('hidden'))).toBe(false)
  })

  it('pops history when the previous screen is the back target', async () => {
    window.history.replaceState({ back: '/portal/invoices' }, '')
    const wrapper = mount(PortalHeader, { global: { stubs: { IconArrowLeft: true } } })
    await wrapper.get('[aria-label="Quay lại"]').trigger('click')
    expect(routerBack).toHaveBeenCalledOnce()
    expect(navigate).not.toHaveBeenCalled()
    window.history.replaceState(null, '')
  })

  it('replaces the current entry when the screen was opened from elsewhere', async () => {
    routerBack.mockClear()
    navigate.mockClear()
    window.history.replaceState({ back: '/portal' }, '')
    const wrapper = mount(PortalHeader, { global: { stubs: { IconArrowLeft: true } } })
    await wrapper.get('[aria-label="Quay lại"]').trigger('click')
    expect(navigate).toHaveBeenCalledWith('/portal/invoices', { replace: true })
    expect(routerBack).not.toHaveBeenCalled()
    window.history.replaceState(null, '')
  })
})
