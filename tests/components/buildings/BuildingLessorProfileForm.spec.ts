import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import BuildingLessorProfileForm from '~/components/buildings/BuildingLessorProfileForm.vue'

const FieldStub = defineComponent({
  props: ['modelValue', 'label', 'error', 'type'],
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('label', {}, [
      h('span', {}, String(props.label ?? '')),
      h('input', {
        value: props.modelValue,
        onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value),
      }),
    ])
  },
})

const SlotStub = defineComponent({ setup(_, { slots }) { return () => h('div', slots.default?.()) } })

const ScannerStub = defineComponent({
  props: ['purpose', 'currentValues', 'fields'],
  emits: ['apply'],
  setup(_, { emit }) {
    return () => h('button', {
      'data-test': 'scanner-stub',
      onClick: () => emit('apply', { full_name: 'Trần Thị B', id_number: '012345678901', gender: 'female', permanent_address: 'Phường Mẫu, Huế' }),
    })
  },
})

const stubs = {
  IdentityScanner: ScannerStub,
  UiInput: FieldStub,
  UiAlert: SlotStub,
  UiFormSection: defineComponent({
    props: ['title', 'description'],
    setup(props, { slots }) {
      return () => h('section', {}, [h('h3', {}, String(props.title ?? '')), slots.default?.()])
    },
  }),
  UiDefinitionList: SlotStub,
  UiDefinitionItem: defineComponent({
    props: ['label'],
    setup(props, { slots }) {
      return () => h('div', {}, [h('dt', {}, String(props.label ?? '')), h('dd', {}, slots.default?.())])
    },
  }),
  UiButton: defineComponent({
    props: ['loading', 'disabled'],
    emits: ['click'],
    setup(props, { slots, emit, attrs }) {
      return () => h('button', { ...attrs, disabled: props.disabled, onClick: () => emit('click') }, slots.default?.())
    },
  }),
}

const masked = {
  buildingId: 'b-1', lessorFullName: 'Nguyễn Văn A', lessorDateOfBirth: null, lessorPermanentAddress: null,
  lessorIdNumber: '*******8901', lessorIdIssuedDate: '2021-05-01', lessorIdIssuedPlace: 'Huế', lessorPhone: '0901234567',
  lessorEmail: null, lessorIdentityMasked: true, brandName: null, defaultTermMonths: 12, defaultDepositMonths: 1,
  noticeDays: 30, depositRefundDays: 7, renewalMonths: 0, extraOccupantFee: 0, drillingFee: 0, fingerprintResetFee: 0,
  signedCopies: 2, copiesPerParty: 1, updatedAt: '', updatedBy: null,
}

describe('BuildingLessorProfileForm', () => {
  it('locks editing and ignores a delayed scanner result while saving', async () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: null, canEdit: true, saving: false, error: null }, global: { stubs },
    })
    await w.find('[data-test="lessor-full-name"] input').setValue('Đang lưu')
    await w.setProps({ saving: true })
    expect(w.find('fieldset').attributes('disabled')).toBeDefined()
    w.findComponent(ScannerStub).vm.$emit('apply', { full_name: 'Kết quả đến muộn' })
    await w.vm.$nextTick()
    expect((w.find('[data-test="lessor-full-name"] input').element as HTMLInputElement).value).toBe('Đang lưu')
  })

  it('reports dirty state and preserves unsaved input during a background profile refresh', async () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: null, canEdit: true, saving: false, error: null }, global: { stubs },
    })
    await w.find('[data-test="lessor-full-name"] input').setValue('Tên đang nhập')
    expect(w.emitted('dirty-change')?.at(-1)).toEqual([true])
    await w.setProps({ profile: { ...masked, lessorIdentityMasked: false, lessorFullName: 'Tên trên server' } })
    expect((w.find('[data-test="lessor-full-name"] input').element as HTMLInputElement).value).toBe('Tên đang nhập')
  })

  it('renders read-only masked view without a save button', () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: masked, canEdit: false, saving: false, error: null },
      global: { stubs },
    })
    expect(w.text()).toContain('*******8901')
    expect(w.text()).toContain('Ẩn với vai trò quản lý')
    expect(w.find('[data-test="lessor-profile-save"]').exists()).toBe(false)
  })

  it('fills lessor fields from scanner suggestions and ignores gender', async () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: null, canEdit: true, saving: false, error: null },
      global: { stubs },
    })
    expect(w.findComponent(ScannerStub).props('purpose')).toBe('lessor')
    expect(w.findComponent(ScannerStub).props('fields')).not.toContain('gender')
    await w.find('[data-test="scanner-stub"]').trigger('click')
    await w.find('[data-test="lessor-profile-save"]').trigger('click')
    const patch = w.emitted('save')![0]![0] as Record<string, unknown>
    expect(patch).toMatchObject({ lessor_full_name: 'Trần Thị B', lessor_id_number: '012345678901', lessor_permanent_address: 'Phường Mẫu, Huế' })
    expect(patch).not.toHaveProperty('gender')
  })

  it('keeps the permanent address in the identity section next to the scanner', () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: null, canEdit: true, saving: false, error: null },
      global: { stubs },
    })
    const [identity, contact] = w.findAll('section')
    expect(identity!.find('h3').text()).toBe('Danh tính')
    expect(identity!.text()).toContain('Địa chỉ thường trú')
    expect(contact!.text()).not.toContain('Địa chỉ thường trú')
  })

  it('emits only lessor keys (snake_case) on save', async () => {
    const w = mount(BuildingLessorProfileForm, {
      props: { profile: null, canEdit: true, saving: false, error: null },
      global: { stubs },
    })
    await w.find('[data-test="lessor-full-name"] input').setValue('Nguyễn Văn A')
    await w.find('[data-test="lessor-profile-save"]').trigger('click')
    const patch = w.emitted('save')![0]![0] as Record<string, unknown>
    expect(patch).toMatchObject({ lessor_full_name: 'Nguyễn Văn A' })
    expect(patch).not.toHaveProperty('notice_days')
    expect(patch).not.toHaveProperty('signed_copies')
  })
})
