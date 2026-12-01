import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import PortalPushDeviceSetting from '~/components/portal/PortalPushDeviceSetting.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import PortalCard from '~/components/portal/PortalCard.vue'

const state = ref<string>('off')
const permission = ref<NotificationPermission | null>('default')
const busy = ref(false)
const enable = vi.fn(async () => 'on')
const disable = vi.fn(async () => 'off')
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.stubGlobal('usePortalPushSubscription', () => ({ state, permission, busy, enable, disable, refresh: vi.fn() }))
vi.stubGlobal('usePortalToast', () => toast)
const iosSheetOpen = (globalThis as unknown as { useState: <T>(k: string, i: () => T) => { value: T } })
  .useState('portal-install-ios-sheet-open', () => false)

const NuxtLink = { props: ['to'], template: '<a :href="to"><slot /></a>' }

function mountSetting() {
  return mount(PortalPushDeviceSetting, {
    global: { components: { PortalButton, PortalCard }, stubs: { NuxtLink, IconBell: true, IconSpinner: true } },
  })
}

beforeEach(() => {
  state.value = 'off'
  permission.value = 'default'
  busy.value = false
  iosSheetOpen.value = false
})
afterEach(() => vi.clearAllMocks())

describe('PortalPushDeviceSetting', () => {
  it('labels the device switch and turns it on only from the click', async () => {
    const wrapper = mountSetting()
    expect(wrapper.text()).toContain('Thông báo trên thiết bị này')
    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('false')
    expect(enable).not.toHaveBeenCalled()

    await toggle.trigger('click')
    await flushPromises()
    expect(enable).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith('Đã bật thông báo trên thiết bị này.')
  })

  it('draws the off track with the control border token and the on track with the accent', async () => {
    const off = mountSetting().get('[role="switch"] > span')
    expect(off.classes()).toContain('bg-portal-border-control')
    expect(off.classes()).not.toContain('bg-portal-border-strong')

    state.value = 'on'
    permission.value = 'granted'
    const on = mountSetting().get('[role="switch"] > span')
    expect(on.classes()).toContain('bg-portal-accent')
  })

  it('turns an enabled device off', async () => {
    state.value = 'on'
    permission.value = 'granted'
    const wrapper = mountSetting()
    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('true')
    await toggle.trigger('click')
    await flushPromises()
    expect(disable).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith('Đã tắt thông báo trên thiết bị này.')
  })

  it('disables the switch while a change is in flight', () => {
    busy.value = true
    const toggle = mountSetting().get('[role="switch"]')
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(toggle.attributes('aria-busy')).toBe('true')
  })

  it('explains how to re-enable a denied permission without offering a prompt', () => {
    state.value = 'denied'
    permission.value = 'denied'
    const wrapper = mountSetting()
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Thông báo đang bị chặn')
    expect(wrapper.text()).toContain('Cho phép')
  })

  it.each([
    ['unsupported', 'không hỗ trợ'],
    ['not-configured', 'chưa sẵn sàng'],
  ])('keeps the inbox reachable when push is %s', (value, copy) => {
    state.value = value
    const wrapper = mountSetting()
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(copy)
    expect(wrapper.get('a').attributes('href')).toBe('/portal/notifications')
  })

  it('sends iPhone/iPad outside the installed app to the install guide', async () => {
    state.value = 'needs-install'
    permission.value = null
    const wrapper = mountSetting()
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    const guide = wrapper.findAll('button').find(item => item.text() === 'Xem cách cài')!
    await guide.trigger('click')
    expect(iosSheetOpen.value).toBe(true)
  })
})
