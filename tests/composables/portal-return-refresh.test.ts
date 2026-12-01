import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { usePortalRefreshOnReturn } from '~/composables/tenant-portal/usePortalRefreshOnReturn'

const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
afterEach(() => {
  vi.useRealTimers()
  if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility)
  else Reflect.deleteProperty(document, 'visibilityState')
})

function visibility(value: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('refresh after returning from a bank application', () => {
  it('refreshes the server on a real return and removes listeners when unmounted', async () => {
    const refresh = vi.fn(async () => {})
    const wrapper = mount(defineComponent({ setup() { usePortalRefreshOnReturn(refresh, ref('tenant-a')); return () => null } }))
    visibility('visible')
    expect(refresh).not.toHaveBeenCalled()
    visibility('hidden')
    visibility('visible')
    await flushPromises()
    expect(refresh).toHaveBeenCalledOnce()
    wrapper.unmount()
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('does not refresh a previous account on return after the identity changed', async () => {
    const refresh = vi.fn(async () => {})
    const key = ref('tenant-a')
    const wrapper = mount(defineComponent({ setup() { usePortalRefreshOnReturn(refresh, key); return () => null } }))
    visibility('hidden')
    key.value = 'tenant-b'
    visibility('visible')
    await flushPromises()
    expect(refresh).not.toHaveBeenCalled()
    visibility('hidden')
    visibility('visible')
    await flushPromises()
    expect(refresh).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('resets throttling on A→B→A and ignores settlement of the old generation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(10_000)
    const key = ref('tenant-a')
    const pending: Array<() => void> = []
    const refresh = vi.fn(() => new Promise<void>(resolve => { pending.push(resolve) }))
    const wrapper = mount(defineComponent({ setup() { usePortalRefreshOnReturn(refresh, key); return () => null } }))
    visibility('visible')
    window.dispatchEvent(new Event('online'))
    key.value = 'tenant-b'
    window.dispatchEvent(new Event('online'))
    key.value = 'tenant-a'
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(3)
    pending[0]!()
    pending[1]!()
    await flushPromises()
    vi.setSystemTime(14_000)
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(3) // Current A is still pending.
    pending[2]!()
    await flushPromises()
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(4)
    wrapper.unmount()
    pending[3]!()
    await flushPromises()
  })

  it('keeps reconnects throttled within a generation and retries after a failure', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(10_000)
    const refresh = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const wrapper = mount(defineComponent({ setup() { usePortalRefreshOnReturn(refresh, ref('tenant-a')); return () => null } }))
    visibility('visible')
    window.dispatchEvent(new Event('online'))
    await flushPromises()
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledOnce()
    vi.setSystemTime(13_001)
    window.dispatchEvent(new Event('online'))
    await flushPromises()
    expect(refresh).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
