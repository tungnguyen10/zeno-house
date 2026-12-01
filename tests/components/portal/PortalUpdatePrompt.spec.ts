import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import PortalUpdatePrompt from '~/components/portal/PortalUpdatePrompt.vue'

const ready = ref(true)
const work = ref({ sequence: 0, editors: { form: { dirty: false, busy: false } }, operations: {} })
const online = ref(true)
const route = reactive({ path: '/portal' })
const navigate = vi.fn()
const updating = ref(false)
const sequence = ref(1)
const apply = vi.fn()
const states: Record<string, unknown> = {
  'pwa-update-ready': ready,
  'pwa-work': work,
  'pwa-updating': updating,
  'pwa-update-error': ref(null),
  'pwa-update-sequence': sequence,
  'pwa-update-seen-sequence': ref(0),
}
vi.mock('@vueuse/core', () => ({ useOnline: () => online }))
const stubs = {
  ClientOnly: { template: '<div><slot /></div>' },
  Teleport: true,
  PortalButton: { props: ['disabled', 'loading'], template: '<button :disabled="disabled || loading"><slot /></button>' },
}
beforeEach(() => {
  vi.clearAllMocks()
  ready.value = true
  work.value = { sequence: 0, editors: { form: { dirty: false, busy: false } }, operations: {} }
  online.value = true
  route.path = '/portal'
  updating.value = false
  sequence.value = 1
  ;(states['pwa-update-seen-sequence'] as { value: number }).value = 0
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('navigateTo', navigate)
  vi.stubGlobal('useNuxtApp', () => ({ $pwaUpdate: { apply } }))
  vi.stubGlobal('useState', (key: string) => states[key])
  vi.stubGlobal('usePortalTheme', () => ({ resolvedTheme: ref('light') }))
})

describe('PWA update prompt', () => {
  it('uses the compact overlay host and waits for explicit confirmation', async () => {
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    expect(wrapper.get('aside').classes()).toContain('portal-install-host')
    expect(apply).not.toHaveBeenCalled()
    await wrapper.get('button').trigger('click')
    expect(apply).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('disables update while a form is dirty and allows dismissal without reload', async () => {
    work.value.editors.form.dirty = true
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Lưu hoặc bỏ thay đổi đang nhập')
    await wrapper.findAll('button')[1]!.trigger('click')
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(apply).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('defers unaudited editors and offers ordinary guarded navigation only on explicit click', async () => {
    route.path = '/dashboard/contracts/example/edit'
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('lưu hoặc đóng công việc')
    expect(navigate).not.toHaveBeenCalled()
    const overview = wrapper.findAll('button').find(button => button.text() === 'Về Tổng quan')!
    await overview.trigger('click')
    expect(navigate).toHaveBeenCalledWith('/dashboard')
    expect(apply).not.toHaveBeenCalled()
    work.value.editors.form.dirty = true
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('button').find(button => button.text() === 'Về Tổng quan')!.attributes('disabled'), wrapper.html()).toBeDefined()
    wrapper.unmount()
  })

  it('explains pending work and offline recovery without offering activation', async () => {
    work.value.editors.form.busy = true
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    expect(wrapper.text()).toContain('Chờ thao tác đang xử lý')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    work.value.editors.form.busy = false
    online.value = false
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Kết nối mạng')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('offers a later release even if the previous update was dismissed on this route', async () => {
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    await wrapper.findAll('button')[1]!.trigger('click')
    expect(wrapper.find('aside').exists()).toBe(false)
    sequence.value += 1
    await wrapper.vm.$nextTick()
    expect(wrapper.find('aside').exists()).toBe(true)
    expect(apply).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('collapses to a compact pill on deferred routes once the full card has been seen', async () => {
    route.path = '/dashboard/contracts/example/edit'
    const first = mount(PortalUpdatePrompt, { global: { stubs } })
    expect(first.text()).toContain('lưu hoặc đóng công việc')
    first.unmount()

    route.path = '/dashboard/contracts/other/edit'
    const wrapper = mount(PortalUpdatePrompt, { global: { stubs } })
    const pill = wrapper.get('[data-update-pill]')
    expect(pill.text()).toContain('Có phiên bản Zeno mới')
    expect(wrapper.text()).not.toContain('lưu hoặc đóng công việc')
    await pill.trigger('click')
    expect(wrapper.text()).toContain('lưu hoặc đóng công việc')
    wrapper.unmount()
  })
})
