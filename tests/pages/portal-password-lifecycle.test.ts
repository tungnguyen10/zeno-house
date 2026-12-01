import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import Page from '~/pages/portal/profile/password.vue'
import { usePortalPassword } from '~/composables/tenant-portal/usePortalPassword'
import { usePortalUnsavedChanges } from '~/composables/tenant-portal/usePortalUnsavedChanges'

const session = ref('tenant-a')
const toast = { success: vi.fn(), info: vi.fn() }
const navigate = vi.fn()
const request = vi.fn()
let leave!: () => boolean | Promise<boolean>

const stubs = {
  PortalCard: { template: '<section><slot /></section>' },
  PortalInput: defineComponent({
    props: ['modelValue', 'label', 'disabled'], emits: ['update:modelValue'],
    setup: (props, { emit }) => () => h('input', { 'aria-label': props.label, value: props.modelValue, disabled: props.disabled,
      onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) }),
  }),
  PortalButton: defineComponent({ props: ['type', 'disabled', 'loading'], setup: (props, { slots }) => () => h('button', { type: props.type ?? 'button', disabled: props.disabled || props.loading }, slots.default?.()) }),
  PortalBottomSheet: { props: ['modelValue'], template: '<aside v-if="modelValue"><slot /></aside>' },
  IconLock: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  session.value = 'tenant-a'
  useState('pwa-work').value = { sequence: 0, editors: {}, operations: {} }
  vi.stubGlobal('definePageMeta', vi.fn())
  vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
  vi.stubGlobal('usePortalSessionKey', () => session)
  vi.stubGlobal('usePortalToast', () => toast)
  vi.stubGlobal('usePortalPassword', usePortalPassword)
  vi.stubGlobal('usePortalUnsavedChanges', usePortalUnsavedChanges)
  vi.stubGlobal('onBeforeRouteLeave', (guard: typeof leave) => { leave = guard })
  vi.stubGlobal('navigateTo', navigate)
  vi.stubGlobal('$fetch', request)
  vi.stubGlobal('useSupabaseUser', () => ref({ email: 'tenant@example.com' }))
})

describe('password manager support', () => {
  it('pairs the new password with the signed-in account for password managers', () => {
    const wrapper = mount(Page, { global: { stubs } })
    const username = wrapper.get('input[autocomplete="username"]')
    expect(username.attributes('value')).toBe('tenant@example.com')
    expect(username.attributes('tabindex')).toBe('-1')
    expect(username.attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })
})

describe('password mutation page lifecycle', () => {
  it('asks the user to wait for a submitted change, and never redirects/toasts from a disposed page', async () => {
    let resolve!: (value: unknown) => void
    request.mockReturnValue(new Promise(done => { resolve = done }))
    const wrapper = mount(Page, { global: { stubs } })
    const inputs = wrapper.findAll('input[aria-label]')
    await inputs[0]!.setValue('mat-khau-cu')
    await inputs[1]!.setValue('mat-khau-moi')
    await inputs[2]!.setValue('mat-khau-moi')
    await wrapper.get('form').trigger('submit')
    expect(leave()).toBe(false)
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('đang được cập nhật'))
    expect(wrapper.find('aside').exists()).toBe(false)
    const signal = request.mock.calls[0]![1].signal as AbortSignal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    resolve({ data: null })
    await flushPromises()
    expect(toast.success).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })
})
