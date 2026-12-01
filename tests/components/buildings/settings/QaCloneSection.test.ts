import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  navigateTo: vi.fn(),
  success: vi.fn(),
}))

vi.mock('~/composables/buildings/useBuildingSettingsSource', () => ({
  useBuildingSettingsSource: () => ({
    id: 'toa-a',
    building: ref({ id: 'b-1', slug: 'toa-a', name: 'Tòa A', isQa: false }),
  }),
}))

const Passthrough = { template: '<div><slot /><slot name="footer" /></div>' }
const ModalStub = {
  props: ['open', 'title'],
  emits: ['close'],
  template: '<div v-if="open" data-test="modal"><h2>{{ title }}</h2><slot /><slot name="footer" /></div>',
}
const InputStub = {
  props: ['modelValue', 'label', 'error', 'hint'],
  emits: ['update:modelValue'],
  template: '<label>{{ label }}<input data-test="qa-name" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"><span v-if="error" data-test="qa-name-error">{{ error }}</span></label>',
}
const AlertStub = { props: ['severity', 'title'], template: '<div :data-severity="severity"><strong>{{ title }}</strong><slot /></div>' }

async function mountSection() {
  const { default: QaCloneSection } = await import('~/components/buildings/settings/advanced/QaCloneSection.vue')
  return mount(QaCloneSection, {
    attachTo: document.body,
    global: {
      stubs: {
        UiSection: Passthrough,
        UiSurfacePanel: Passthrough,
        UiModal: ModalStub,
        UiInput: InputStub,
        UiAlert: AlertStub,
      },
    },
  })
}

describe('QaCloneSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('apiFetch', mocks.apiFetch)
    vi.stubGlobal('navigateTo', mocks.navigateTo)
    vi.stubGlobal('useToast', () => ({ success: mocks.success, error: vi.fn(), info: vi.fn() }))
  })

  it('explains the copy and opens a dialog with the prefilled QA name', async () => {
    const w = await mountSection()
    expect(w.text()).toContain('người thuê giả')
    expect(w.find('[data-test="modal"]').exists()).toBe(false)

    await w.get('[data-test="qa-clone-open"]').trigger('click')

    expect(w.get('[data-test="modal"]').text()).toContain('Tạo bản sao QA')
    expect((w.get('[data-test="qa-name"]').element as HTMLInputElement).value).toBe('QA - Tòa A')
    expect(w.text()).toContain('QA Người thuê')
  })

  it('creates the copy, confirms it and opens the new QA building', async () => {
    mocks.apiFetch.mockResolvedValue({
      data: { building: { id: 'qa-1', slug: 'qa-toa-a-1a2b3c4d', name: 'QA - Tòa A' }, replayed: false, counts: {} },
    })
    const w = await mountSection()
    await w.get('[data-test="qa-clone-open"]').trigger('click')
    await w.get('[data-test="qa-clone-submit"]').trigger('click')
    await flushPromises()

    expect(mocks.apiFetch).toHaveBeenCalledWith('/api/buildings/toa-a/qa-clone', expect.objectContaining({ method: 'POST' }))
    expect(mocks.success).toHaveBeenCalledWith('Đã tạo bản sao QA “QA - Tòa A”.')
    expect(mocks.navigateTo).toHaveBeenCalledWith('/dashboard/buildings/qa-toa-a-1a2b3c4d')
  })

  it('keeps the dialog open with the server message when creation fails', async () => {
    mocks.apiFetch.mockRejectedValue({ data: { error: { message: 'Dữ liệu tòa gốc vừa thay đổi trong lúc sao chép. Vui lòng thử lại.' } } })
    const w = await mountSection()
    await w.get('[data-test="qa-clone-open"]').trigger('click')
    await w.get('[data-test="qa-clone-submit"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-test="modal"]').exists()).toBe(true)
    expect(w.get('[data-severity="danger"]').text()).toContain('Dữ liệu tòa gốc vừa thay đổi')
    expect(mocks.navigateTo).not.toHaveBeenCalled()
  })

  it('shows the name rule without calling the API', async () => {
    const w = await mountSection()
    await w.get('[data-test="qa-clone-open"]').trigger('click')
    await w.get('[data-test="qa-name"]').setValue('Tòa A bản sao')
    await w.get('[data-test="qa-clone-submit"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-test="qa-name-error"]').text()).toBe('Tên tòa QA phải có chữ "QA"')
    expect(mocks.apiFetch).not.toHaveBeenCalled()
  })
})
