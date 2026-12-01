import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PortalTabBar from '~/components/portal/PortalTabBar.vue'

vi.stubGlobal('useRoute', () => ({ path: '/portal/invoices' }))

const NuxtLinkStub = {
  props: ['to'],
  template: '<a :href="to" :class="$attrs.class" :aria-current="$attrs[\'aria-current\']"><slot /></a>',
}

function mountTabBar() {
  return mount(PortalTabBar, {
    global: {
      stubs: {
        NuxtLink: NuxtLinkStub,
        IconPortalTabHomeDark: true,
        IconPortalTabInvoicesDark: true,
        IconPortalTabRoomDark: true,
        IconPortalTabRequestsDark: true,
        IconPortalTabAccountDark: true,
      },
    },
  })
}

describe('PortalTabBar', () => {
  it('renders the five primary tabs with their labels', () => {
    const wrapper = mountTabBar()
    const links = wrapper.findAll('a')
    expect(links).toHaveLength(5)
    expect(wrapper.text()).toContain('Trang chủ')
    expect(wrapper.text()).toContain('Hóa đơn')
    expect(wrapper.text()).toContain('Nơi ở')
    expect(wrapper.text()).toContain('Hỗ trợ')
    expect(wrapper.text()).not.toContain('Phòng')
    expect(wrapper.text()).not.toContain('Yêu cầu')
    expect(wrapper.text()).toContain('Tài khoản')
  })

  it('renders the five line icons as dedicated SVG components', () => {
    const wrapper = mountTabBar()

    expect(wrapper.findAll('icon-portal-tab-home-dark-stub')).toHaveLength(1)
    expect(wrapper.findAll('icon-portal-tab-invoices-dark-stub')).toHaveLength(1)
    expect(wrapper.findAll('icon-portal-tab-room-dark-stub')).toHaveLength(1)
    expect(wrapper.findAll('icon-portal-tab-requests-dark-stub')).toHaveLength(1)
    expect(wrapper.findAll('icon-portal-tab-account-dark-stub')).toHaveLength(1)
  })

  it('keeps ≥44px touch targets on every tab', () => {
    const wrapper = mountTabBar()
    for (const link of wrapper.findAll('a')) {
      expect(link.classes()).toContain('min-h-[52px]')
      expect(link.classes()).toContain('max-w-[72px]')
    }
  })

  it('marks the active tab with accent colour and slides one shared indicator to it', () => {
    const wrapper = mountTabBar()
    const links = wrapper.findAll('a')
    // /portal/invoices → the "Hóa đơn" tab (index 1) is active.
    const active = links[1]!
    expect(active.classes()).toContain('text-portal-accent')
    expect(active.classes()).not.toContain('bg-portal-accent-soft')
    expect(active.attributes('aria-current')).toBe('page')
    const indicators = wrapper.findAll('[data-tab-indicator]')
    expect(indicators).toHaveLength(1)
    expect(indicators[0]!.attributes('aria-hidden')).toBe('true')
    expect(indicators[0]!.attributes('style')).toContain('translateX(100%)')
    expect(indicators[0]!.classes()).toContain('opacity-100')
    expect(indicators[0]!.classes()).toContain('motion-reduce:transition-none')
    expect(wrapper.get('icon-portal-tab-invoices-dark-stub').classes()).toEqual(expect.arrayContaining(['text-portal-accent', 'portal-tab-pop']))
    // Home tab is exact-match only, so it must NOT be active here.
    const home = links[0]!
    expect(home.classes()).toContain('text-portal-muted')
    expect(home.classes()).toContain('[@media(hover:hover)]:hover:bg-portal-accent-soft')
    expect(home.classes()).toContain('active:bg-portal-accent-soft')
    expect(home.classes()).not.toContain('active:scale-[0.98]')
    expect(home.attributes('aria-current')).toBeUndefined()
    expect(wrapper.get('icon-portal-tab-home-dark-stub').classes()).not.toContain('portal-tab-pop')
  })

  it('uses a flat hairline rail with safe-area padding and keyboard focus affordances', () => {
    const wrapper = mountTabBar()
    expect(wrapper.get('nav').classes()).toEqual(expect.arrayContaining([
      'portal-safe-bottom',
      'portal-safe-x',
      'border-t',
      'bg-portal-surface',
      'border-portal-border',
    ]))
    expect(wrapper.get('nav').classes()).not.toContain('rounded-t-[20px]')
    for (const link of wrapper.findAll('a')) {
      expect(link.classes()).toContain('focus-visible:ring-2')
    }
  })
})
