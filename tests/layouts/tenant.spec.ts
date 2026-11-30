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

  it('applies the resolved appearance only to the portal shell after mount', async () => {
    const wrapper = mountTenantLayout()
    await nextTick()

    expect(wrapper.get('.portal-shell').attributes('data-theme')).toBe('dark')
    expect(initialize).toHaveBeenCalledOnce()
  })

  it('keeps the portal splash mounted while shared bootstrap is pending', async () => {
    vi.useFakeTimers()
    bootstrapStatus.value = 'pending'
    const wrapper = mountTenantLayout()

    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(true)
  })

  it('keeps the splash for the full 300 ms brand interval when bootstrap resolves during launch', async () => {
    vi.useFakeTimers()
    bootstrapStatus.value = 'pending'
    const wrapper = mountTenantLayout()
    bootstrapStatus.value = 'success'

    await vi.advanceTimersByTimeAsync(299)
    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(true)

    // 1 ms completes the brand interval; the rest lets the 150 ms fade-out finish.
    await vi.advanceTimersByTimeAsync(1)
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    await nextTick()
    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('never covers content that is already loaded when the layout mounts', () => {
    const wrapper = mountTenantLayout()

    expect(wrapper.find('[data-test="portal-splash"]').exists()).toBe(false)
  })

  it('uses PortalSplash only as the tenant layout\'s conditional portal mount', () => {
    const layoutsDirectory = resolve('app/layouts')
    const tenantLayout = readFileSync(resolve(layoutsDirectory, 'tenant.vue'), 'utf8')

    expect(tenantLayout).toContain('<PortalSplash v-if="showSplash" />')
    expect(tenantLayout).toContain('leave-to-class="opacity-0"')
    expect(tenantLayout).toContain('!initialResolved.value || !minDelayElapsed.value')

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
