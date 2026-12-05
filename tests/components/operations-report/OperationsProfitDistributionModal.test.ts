import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OperationsProfitDistributionModal from '~/components/operations-report/OperationsProfitDistributionModal.vue'
import { profitDistributionCreateSchema } from '~/utils/validators/profit-sharing'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const S = '11111111-1111-4111-8111-111111111111'
const stubs = {
  UiModal: { props: ['open'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  UiInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">' },
  UiDatePicker: { props: ['modelValue'], template: '<span data-test="date">{{ modelValue }}</span>' },
  UiTextarea: true,
  UiAlert: { template: '<div role="alert"><slot /></div>' },
}
const props = {
  open: true, buildingId: B, periodYear: 2026, periodMonth: 11, busy: false, error: null,
  balance: { shareholderId: S, displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 600_000, remaining: 3_000_000 },
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z'))
  vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000009' })
})

describe('OperationsProfitDistributionModal', () => {
  it('prefills the remaining amount and today in Vietnam, and emits a valid payload', async () => {
    const wrapper = mount(OperationsProfitDistributionModal, { props, global: { stubs } })
    expect(wrapper.findAll('input')[0]!.element.value).toBe('3000000')
    expect(wrapper.get('[data-test="date"]').text()).toBe('2026-12-05')
    await wrapper.get('[data-test="distribution-submit"]').trigger('click')
    const payload = wrapper.emitted('submit')![0]![0]
    expect(profitDistributionCreateSchema.parse(payload)).toMatchObject({
      building_id: B, shareholder_id: S, amount: 3_000_000, paid_date: '2026-12-05', operation_id: '00000000-0000-4000-8000-000000000009',
    })
    vi.useRealTimers()
  })

  it('refuses more than the remaining share and shows server errors', async () => {
    const wrapper = mount(OperationsProfitDistributionModal, { props, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('3000001')
    expect(wrapper.text()).toContain('Số tiền vượt phần còn lại')
    expect(wrapper.get('[data-test="distribution-submit"]').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ error: 'Số tiền vượt phần còn lại của người nhận.' })
    expect(wrapper.get('[role="alert"]').text()).toContain('Số tiền vượt phần còn lại của người nhận.')
    vi.useRealTimers()
  })
})
