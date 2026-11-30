import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import PortalPushOptIn from '~/components/portal/PortalPushOptIn.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import PortalCard from '~/components/portal/PortalCard.vue'
import { PORTAL_PUSH_OPT_IN_SNOOZE_KEY, PORTAL_PUSH_OPT_IN_SNOOZE_MS } from '~/composables/tenant-portal/usePortalPushSubscription'

const state = ref<string>('off')
const permission = ref<NotificationPermission | null>('default')
const busy = ref(false)
const enable = vi.fn(async () => 'on')
const refresh = vi.fn(async () => {})
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.stubGlobal('usePortalPushSubscription', () => ({ state, permission, busy, enable, refresh, disable: vi.fn() }))
vi.stubGlobal('usePortalToast', () => toast)

const installBannerVisible = (globalThis as unknown as { useState: <T>(k: string, i: () => T) => { value: T } })
  .useState('portal-install-banner-visible', () => false)
const iosSheetOpen = (globalThis as unknown as { useState: <T>(k: string, i: () => T) => { value: T } })
  .useState('portal-install-ios-sheet-open', () => false)

function mountOptIn() {
  return mount(PortalPushOptIn, {
    global: { components: { PortalButton, PortalCard }, stubs: { IconBell: true } },
  })
}

function button(wrapper: ReturnType<typeof mountOptIn>, label: string) {
  return wrapper.findAll('button').find(item => item.text() === label)!
}

beforeEach(() => {
  state.value = 'off'
  permission.value = 'default'
  busy.value = false
  installBannerVisible.value = false
  iosSheetOpen.value = false
  localStorage.clear()
})

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('PortalPushOptIn', () => {
  it('offers notifications without requesting permission until the tenant clicks', async () => {
    const wrapper = mountOptIn()
    await flushPromises()
    expect(wrapper.text()).toContain('Nhận thông báo hóa đơn và tin từ quản lý')
    expect(enable).not.toHaveBeenCalled()

    await button(wrapper, 'Bật thông báo').trigger('click')
    await flushPromises()

    expect(enable).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith('Đã bật thông báo trên thiết bị này.')
  })

  it('stays hidden while the install prompt is visible', async () => {
    installBannerVisible.value = true
    const wrapper = mountOptIn()
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)

    installBannerVisible.value = false
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(true)
  })

  it.each(['denied', 'unsupported', 'not-configured', 'on', 'checking'])('is hidden for state %s', async (value) => {
    state.value = value
    const wrapper = mountOptIn()
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
  })

  it('is hidden once the browser permission is denied', async () => {
    permission.value = 'denied'
    const denied = mountOptIn()
    await flushPromises()
    expect(denied.find('section').exists()).toBe(false)
  })

  it('comes back after logout → login, when permission stays granted but the device was unsubscribed', async () => {
    permission.value = 'granted'
    state.value = 'off'
    const wrapper = mountOptIn()
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(true)

    await button(wrapper, 'Bật thông báo').trigger('click')
    await flushPromises()
    expect(enable).toHaveBeenCalledOnce()

    installBannerVisible.value = true
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
  })

  it('points a denied result to account settings instead of asking again', async () => {
    enable.mockResolvedValueOnce('denied')
    const wrapper = mountOptIn()
    await flushPromises()
    await button(wrapper, 'Bật thông báo').trigger('click')
    await flushPromises()
    expect(toast.info).toHaveBeenCalledWith('Thông báo đang bị chặn. Xem cách bật lại trong Tài khoản.')
  })

  it('routes iPhone/iPad outside the installed app to the existing install guide', async () => {
    state.value = 'needs-install'
    permission.value = null
    const wrapper = mountOptIn()
    await flushPromises()
    expect(wrapper.text()).toContain('màn hình chính')

    await button(wrapper, 'Bật thông báo').trigger('click')
    expect(iosSheetOpen.value).toBe(true)
    expect(enable).not.toHaveBeenCalled()
  })

  it('hides for 14 days after "Để sau" and comes back afterwards', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const wrapper = mountOptIn()
    await flushPromises()
    await button(wrapper, 'Để sau').trigger('click')
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
    const stored = Number(localStorage.getItem(PORTAL_PUSH_OPT_IN_SNOOZE_KEY))
    expect(stored).toBe(Date.now() + PORTAL_PUSH_OPT_IN_SNOOZE_MS)
    expect(PORTAL_PUSH_OPT_IN_SNOOZE_MS).toBe(14 * 24 * 60 * 60 * 1000)

    const again = mountOptIn()
    await flushPromises()
    expect(again.find('section').exists()).toBe(false)

    vi.setSystemTime(new Date(stored + 1))
    const later = mountOptIn()
    await flushPromises()
    expect(later.find('section').exists()).toBe(true)
  })
})
