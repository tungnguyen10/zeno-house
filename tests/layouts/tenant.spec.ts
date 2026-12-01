import { mount } from '@vue/test-utils'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import TenantLayout from '~/layouts/tenant.vue'

const initialize = vi.fn()
const bootstrapStatus = ref<'pending' | 'success'>('success')
vi.stubGlobal('usePortalTheme', () => ({ resolvedTheme: ref('dark'), initialize }))
vi.stubGlobal('usePortalBootstrap', () => ({ status: bootstrapStatus, refresh: vi.fn() }))
const shellOnline = ref(true)
vi.stubGlobal('usePortalConnection', () => ({ online: shellOnline, reconnected: ref(false) }))
const providePortalNotifications = vi.fn()
vi.stubGlobal('providePortalNotifications', providePortalNotifications)
vi.stubGlobal('usePortalViewport', () => ({ height: ref(null), bottom: ref(0) }))
vi.stubGlobal('usePortalRefreshOnReturn', vi.fn())
vi.stubGlobal('usePortalSessionKey', () => ref('portal-tenant-fixture-shell'))
vi.stubGlobal('useRoute', () => ({ path: '/portal' }))
const tabBarHidden = ref(false)
vi.stubGlobal('usePortalTabBarVisibility', () => ({ hidden: tabBarHidden }))
const portalThemeColor = vi.fn()
vi.stubGlobal('usePortalThemeColor', portalThemeColor)
const nuxtApp = { isHydrating: true }
vi.stubGlobal('useNuxtApp', () => nuxtApp)
const standalone = { value: true }
vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
  matches: query === '(display-mode: standalone)' ? standalone.value : false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})))

function mountTenantLayout() {
  return mount(TenantLayout, {
    slots: { default: '<p>Portal content</p>' },
    global: {
      stubs: {
        PortalSidebar: true,
        PortalHeader: true,
        PortalTabBar: { template: '<nav data-test="tab-bar" />' },
        PortalToastHost: true,
        PortalSplash: { template: '<div data-test="portal-splash" />' },
        Transition: false,
      },
    },
  })
}

afterEach(() => {
  tabBarHidden.value = false
  nuxtApp.isHydrating = true
  standalone.value = true
  bootstrapStatus.value = 'success'
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('tenant layout', () => {
  it('provides exactly one notification coordinator driven by the shell connection state', () => {
    mountTenantLayout()

    expect(providePortalNotifications).toHaveBeenCalledOnce()
    expect(providePortalNotifications).toHaveBeenCalledWith(shellOnline)
  })

  it('swaps the tab bar for a safe-area spacer when the visibility rule hides it (D4)', async () => {
    const wrapper = mountTenantLayout()
    expect(wrapper.find('[data-test="tab-bar"]').exists()).toBe(true)
    expect(wrapper.find('[data-portal-safe-spacer]').exists()).toBe(false)

    tabBarHidden.value = true
    await nextTick()
    expect(wrapper.find('[data-test="tab-bar"]').exists()).toBe(false)
    expect(wrapper.get('[data-portal-safe-spacer]').classes()).toEqual(expect.arrayContaining(['portal-safe-bottom', 'lg:hidden']))
  })

  it('remembers that this device opens the tenant portal for the sign-in screen (D8)', async () => {
    window.localStorage.removeItem('zeno-portal-device')
    mountTenantLayout()
    await nextTick()
    expect(window.localStorage.getItem('zeno-portal-device')).toBe('1')
  })

  it('applies the resolved appearance only to the portal shell after mount', async () => {
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.get('.portal-shell').attributes('data-theme')).toBe('dark')
    expect(initialize).toHaveBeenCalledOnce()
  })

  it('shows the splash on a cold launch of the installed app while bootstrap is pending (D5)', async () => {
    vi.useFakeTimers()
    bootstrapStatus.value = 'pending'
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(true)

    // No minimum brand interval: it leaves as soon as data arrives, with a 150 ms fade.
    bootstrapStatus.value = 'success'
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    await nextTick()
    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('never shows the splash in a browser tab (D5)', async () => {
    standalone.value = false
    bootstrapStatus.value = 'pending'
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('never shows the splash after an in-app navigation such as sign-in (D5)', async () => {
    nuxtApp.isHydrating = false
    bootstrapStatus.value = 'pending'
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('never covers content that is already loaded when the layout mounts', async () => {
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('keeps the installed status bar on the portal chrome colour of the active theme (D8)', () => {
    mountTenantLayout()
    expect(portalThemeColor).toHaveBeenCalledOnce()
  })

  it('uses PortalSplash only as the tenant layout\'s conditional portal mount', () => {
    const layoutsDirectory = resolve('app/layouts')
    const tenantLayout = readFileSync(resolve(layoutsDirectory, 'tenant.vue'), 'utf8')

    expect(tenantLayout).toContain('<PortalSplash v-if="showSplash" />')
    expect(tenantLayout).toContain('leave-to-class="opacity-0"')
    expect(tenantLayout).toContain('leave-active-class="transition-opacity duration-150')
    expect(tenantLayout).not.toContain('minDelayElapsed')

    for (const layoutFile of readdirSync(layoutsDirectory)) {
      if (!layoutFile.endsWith('.vue') || layoutFile === 'tenant.vue') continue

      const layout = readFileSync(resolve(layoutsDirectory, layoutFile), 'utf8')
      expect(layout, `${layoutFile} must not mount the tenant portal splash`).not.toContain('<PortalSplash')
    }
  })

  it('mounts the single PWA install host at app scope instead of inside a role layout', () => {
    const app = readFileSync(resolve('app/app.vue'), 'utf8')
    const layoutsDirectory = resolve('app/layouts')

    expect(app).toContain('<PortalInstallPrompt />')

    for (const layoutFile of readdirSync(layoutsDirectory)) {
      if (!layoutFile.endsWith('.vue')) continue

      const layout = readFileSync(resolve(layoutsDirectory, layoutFile), 'utf8')
      expect(layout, `${layoutFile} must not own the app-wide install host`).not.toContain('<PortalInstallPrompt')
    }
  })
})
