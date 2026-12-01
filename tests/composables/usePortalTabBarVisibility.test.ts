import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { usePortalTabBarVisibility } from '~/composables/tenant-portal/usePortalTabBarVisibility'

const route = reactive<{ path: string, query: Record<string, string> }>({ path: '/portal', query: {} })
vi.stubGlobal('useRoute', () => route)

function stubPointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query === '(pointer: coarse)' ? coarse : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))
}

function mountHarness() {
  let state!: ReturnType<typeof usePortalTabBarVisibility>
  const wrapper = mount(defineComponent({
    setup() {
      state = usePortalTabBarVisibility()
      return () => h('div', [h('input', { 'type': 'text', 'data-text': '' }), h('input', { 'type': 'checkbox', 'data-check': '' })])
    },
  }), { attachTo: document.body })
  return { wrapper, hidden: () => state.hidden.value }
}

afterEach(() => {
  route.path = '/portal'
  route.query = {}
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.stubGlobal('useRoute', () => route)
})

describe('usePortalTabBarVisibility (D4)', () => {
  it('shows the tab bar on tab roots and hides it on routes with a back affordance', async () => {
    stubPointer(true)
    const { hidden } = mountHarness()
    expect(hidden()).toBe(false)

    route.path = '/portal/invoices/inv-1'
    await nextTick()
    expect(hidden()).toBe(true)

    route.path = '/portal/requests'
    route.query = { compose: '1' }
    await nextTick()
    expect(hidden()).toBe(true)
  })

  it('hides the tab bar while a text field is focused on a touch device', async () => {
    stubPointer(true)
    const { wrapper, hidden } = mountHarness()
    await nextTick()

    ;(wrapper.get('[data-text]').element as HTMLInputElement).focus()
    await nextTick()
    expect(hidden()).toBe(true)

    ;(wrapper.get('[data-check]').element as HTMLInputElement).focus()
    await nextTick()
    expect(hidden()).toBe(false)

    ;(wrapper.get('[data-text]').element as HTMLInputElement).focus()
    await nextTick()
    ;(wrapper.get('[data-text]').element as HTMLInputElement).blur()
    await nextTick()
    expect(hidden()).toBe(false)
    wrapper.unmount()
  })

  it('keeps the tab bar while typing with a fine pointer (no on-screen keyboard)', async () => {
    stubPointer(false)
    const { wrapper, hidden } = mountHarness()
    await nextTick()

    ;(wrapper.get('[data-text]').element as HTMLInputElement).focus()
    await nextTick()
    expect(hidden()).toBe(false)
    wrapper.unmount()
  })

  it('stops listening for focus after unmount', async () => {
    stubPointer(true)
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const { wrapper } = mountHarness()
    wrapper.unmount()
    expect(removeSpy).toHaveBeenCalledWith('focusin', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('focusout', expect.any(Function))
  })
})
