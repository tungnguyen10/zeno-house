import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OperationsProfitSharePlanModal from '~/components/operations-report/OperationsProfitSharePlanModal.vue'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const stubs = {
  UiModal: { props: ['open', 'title'], template: '<div v-if="open"><slot /><slot name="footer" /></div>' },
  UiButton: { props: ['disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  UiInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">' },
  UiSelect: { props: ['modelValue', 'options'], emits: ['update:modelValue'], template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>' },
  UiTextarea: true,
  UiAlert: { template: '<div role="alert"><slot /></div>' },
}
const props = { open: true, buildingId: B, periodYear: 2026, periodMonth: 12, plan: null, shareholders: [], busy: false, error: null }

beforeEach(() => {
  let n = 0
  vi.stubGlobal('crypto', { randomUUID: () => `00000000-0000-4000-8000-00000000000${++n}` })
})

describe('OperationsProfitSharePlanModal', () => {
  it('starts a new ratio after the latest allocated month, rolling over the year', () => {
    const selects = (p: Record<string, unknown>) => mount(OperationsProfitSharePlanModal, { props: { ...props, ...p }, global: { stubs } }).findAll('select').slice(0, 2).map(select => select.element.value)
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 11 }, periodMonth: 11 })).toEqual(['12', '2026'])
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 12 }, periodMonth: 12 })).toEqual(['1', '2027'])
    expect(selects({ latestAllocatedPeriod: { year: 2026, month: 11 }, periodMonth: 10 })).toEqual(['12', '2026'])
    expect(selects({ latestAllocatedPeriod: null, periodMonth: 12 })).toEqual(['12', '2026'])
  })

  it('explains why the start month moved', () => {
    const wrapper = mount(OperationsProfitSharePlanModal, { props: { ...props, periodMonth: 10, latestAllocatedPeriod: { year: 2026, month: 11 } }, global: { stubs } })
    expect(wrapper.text()).toContain('Đã chốt số chia đến tháng 11/2026 nên tỷ lệ mới bắt đầu từ tháng 12/2026.')
  })

  it('blocks saving until ratios total 100 % and shows the running total', async () => {
    const wrapper = mount(OperationsProfitSharePlanModal, { props, global: { stubs } })
    const inputs = () => wrapper.findAll('input')
    await inputs()[0]!.setValue('Cổ đông A')
    await inputs()[1]!.setValue('60')
    expect(wrapper.text()).toContain('Tổng: 60 %')
    expect(wrapper.get('[data-test="plan-save"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="plan-add-line"]').trigger('click')
    await inputs()[2]!.setValue('Cổ đông B')
    await inputs()[3]!.setValue('40')
    expect(wrapper.text()).toContain('Tổng: 100 %')
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      building_id: B, effective_year: 2026, effective_month: 12, operation_id: '00000000-0000-4000-8000-000000000001',
      note: undefined,
      lines: [
        { display_name: 'Cổ đông A', ratio_bp: 6000, is_remainder_recipient: true },
        { display_name: 'Cổ đông B', ratio_bp: 4000, is_remainder_recipient: false },
      ],
    })
  })

  it('shows a Vietnamese message for a new line without a name', async () => {
    const wrapper = mount(OperationsProfitSharePlanModal, { props, global: { stubs } })
    await wrapper.findAll('input')[1]!.setValue('100')
    expect(wrapper.text()).toContain('Nhập tên người nhận')
    expect(wrapper.text()).not.toContain('Too small')
  })

  it('keeps one operation id per open modal across retries', async () => {
    const A = '11111111-1111-4111-8111-111111111111'
    const plan = { id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '', lines: [
      { shareholderId: A, displayName: 'Cổ đông A', ratioBp: 10000, isRemainderRecipient: true, position: 1 },
    ] }
    const wrapper = mount(OperationsProfitSharePlanModal, {
      props: { ...props, plan, shareholders: [{ id: A, displayName: 'Cổ đông A', archived: false }] }, global: { stubs },
    })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    await wrapper.setProps({ error: 'Mất kết nối' })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    const ids = wrapper.emitted('save')!.map(([payload]) => (payload as { operation_id: string }).operation_id)
    expect(new Set(ids).size).toBe(1)
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await wrapper.get('[data-test="plan-save"]').trigger('click')
    expect((wrapper.emitted('save')!.at(-1)![0] as { operation_id: string }).operation_id).not.toBe(ids[0])
  })
})
