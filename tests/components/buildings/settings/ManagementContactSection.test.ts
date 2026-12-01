import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  can: vi.fn(),
}))

const building = ref({ id: 'b-1', slug: 'toa-a', name: 'Tòa A', managementContactPhone: '0901234567' as string | null, managementContactZalo: null as string | null })

vi.mock('~/composables/buildings/useBuildingSettingsSource', () => ({
  useBuildingSettingsSource: () => ({ id: 'toa-a', building, refresh: mocks.refresh }),
}))

const Passthrough = { template: '<div><slot /><slot name="footer" /></div>' }
const InputStub = {
  props: ['modelValue', 'label', 'error', 'hint', 'type', 'inputmode', 'disabled'],
  emits: ['update:modelValue'],
  template: '<label>{{ label }}<input :data-test="label" :type="type" :inputmode="inputmode" :disabled="disabled" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"><span v-if="error" data-test="field-error">{{ error }}</span></label>',
}
const ButtonStub = { props: ['loading', 'disabled', 'type'], template: '<button :type="type" :disabled="disabled || loading"><slot /></button>' }

async function mountSection() {
  const { default: Section } = await import('~/components/buildings/settings/advanced/ManagementContactSection.vue')
  return mount(Section, {
    global: { stubs: { UiSection: { props: ['title', 'description'], template: '<section><h3>{{ title }}</h3><p>{{ description }}</p><slot /></section>' }, UiSurfacePanel: Passthrough, UiInput: InputStub, UiButton: ButtonStub, UiAlert: Passthrough } },
  })
}

describe('ManagementContactSection (D7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    building.value = { ...building.value, managementContactPhone: '0901234567', managementContactZalo: null }
    vi.stubGlobal('apiFetch', mocks.apiFetch)
    vi.stubGlobal('useToast', () => ({ success: mocks.success, error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useAuthStore', () => ({ can: mocks.can }))
    mocks.can.mockReturnValue(true)
    mocks.apiFetch.mockResolvedValue({ data: { buildingId: 'b-1', phone: '0901234567', zalo: '0912345678' } })
  })

  it('prefills the stored numbers in phone fields and explains where tenants see them', async () => {
    const w = await mountSection()
    const phone = w.get('[data-test="Số điện thoại"]')
    expect((phone.element as HTMLInputElement).value).toBe('0901234567')
    expect(phone.attributes('type')).toBe('tel')
    expect(phone.attributes('inputmode')).toBe('tel')
    expect(w.text()).toContain('Người thuê thấy')
  })

  it('validates on the client and saves normalised numbers through the building API', async () => {
    const w = await mountSection()
    await w.get('[data-test="Zalo"]').setValue('091 234 5678')
    await w.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.apiFetch).toHaveBeenCalledWith('/api/buildings/toa-a/management-contact', {
      method: 'PUT',
      body: { management_contact_phone: '0901234567', management_contact_zalo: '0912345678' },
    })
    expect(mocks.refresh).toHaveBeenCalled()
    expect(mocks.success).toHaveBeenCalledWith('Đã lưu liên hệ ban quản lý.')
  })

  it('keeps an invalid number on the form with a field error', async () => {
    const w = await mountSection()
    await w.get('[data-test="Số điện thoại"]').setValue('12345')
    await w.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.apiFetch).not.toHaveBeenCalled()
    expect(w.get('[data-test="field-error"]').text()).toContain('10 chữ số')
  })

  it('is read-only for roles that cannot edit the contact', async () => {
    mocks.can.mockReturnValue(false)
    const w = await mountSection()
    expect(w.find('form button[type="submit"]').exists()).toBe(false)
    expect(w.get('[data-test="Số điện thoại"]').attributes('disabled')).toBeDefined()
  })
})
