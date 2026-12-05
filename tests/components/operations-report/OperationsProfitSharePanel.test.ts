import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import OperationsProfitSharePanel from '~/components/operations-report/OperationsProfitSharePanel.vue'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const balance = { shareholderId: 'b', displayName: 'Cổ đông B', allocated: 3_600_000, distributed: 0, remaining: 3_600_000 }
const view = ref({ preview: { distributable: 9_000_001, lines: [] }, balances: [balance], allocation: { id: 'al-1' }, distributions: [] })
const api = {
  canRead: ref(true), canManage: ref(true), canLock: ref(true), canRecord: ref(true), view, isLoading: ref(false), errorMessage: ref(null), busy: ref(false),
  refresh: vi.fn(), savePlan: vi.fn(), lockAllocation: vi.fn(), recordDistribution: vi.fn(), voidDistribution: vi.fn(),
}
const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() }
const stubs = {
  OperationsProfitShareSection: { emits: ['record', 'lock', 'relock', 'void', 'edit-plan'], template: '<div data-test="section" />' },
  OperationsProfitSharePlanModal: { props: ['open'], template: '<div v-if="open" data-test="plan-modal" />' },
  OperationsProfitDistributionModal: { props: ['open', 'balance', 'error'], emits: ['submit', 'close'], template: '<div v-if="open" data-test="distribution-modal">{{ balance?.displayName }}|{{ error }}</div>' },
  UiConfirmModal: { props: ['open', 'loading', 'confirmVariant'], emits: ['confirm', 'cancel'], template: '<div v-if="open" data-test="confirm" :data-variant="confirmVariant"><slot /><button data-test="confirm-ok" @click="$emit(\'confirm\')" /></div>' },
  UiTextarea: { props: ['modelValue'], emits: ['update:modelValue'], template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}
const mountPanel = () => mount(OperationsProfitSharePanel, { props: { buildingId: B, periodYear: 2026, periodMonth: 11 }, global: { stubs } })

beforeEach(() => {
  vi.clearAllMocks()
  api.canRead.value = true
  vi.stubGlobal('useProfitSharing', () => api)
  vi.stubGlobal('useToast', () => toast)
  vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000001' })
})

describe('OperationsProfitSharePanel', () => {
  it('renders nothing without read access', () => {
    api.canRead.value = false
    expect(mountPanel().find('[data-test="section"]').exists()).toBe(false)
  })

  it('opens the payout modal for the chosen shareholder and keeps it open on a 409', async () => {
    api.recordDistribution.mockRejectedValue({ statusCode: 409, data: { error: { code: 'CONFLICT', message: 'Số tiền vượt phần còn lại của người nhận.' } } })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('record', 'b')
    await flushPromises()
    expect(wrapper.get('[data-test="distribution-modal"]').text()).toContain('Cổ đông B')
    wrapper.findComponent(stubs.OperationsProfitDistributionModal).vm.$emit('submit', { amount: 4_000_000 })
    await flushPromises()
    expect(wrapper.get('[data-test="distribution-modal"]').text()).toContain('Số tiền vượt phần còn lại của người nhận.')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('closes and toasts after a recorded payout', async () => {
    api.recordDistribution.mockResolvedValue({ id: 'd-1' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('record', 'b')
    await flushPromises()
    wrapper.findComponent(stubs.OperationsProfitDistributionModal).vm.$emit('submit', { amount: 1 })
    await flushPromises()
    expect(wrapper.find('[data-test="distribution-modal"]').exists()).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('Đã ghi nhận khoản chi')
  })

  it('locks with one operation id and relocks only with a reason', async () => {
    api.lockAllocation.mockResolvedValue({ id: 'al-2' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('lock')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.lockAllocation).toHaveBeenCalledWith({ building_id: B, period_year: 2026, period_month: 11, operation_id: '00000000-0000-4000-8000-000000000001' })
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('relock')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    expect(api.lockAllocation).toHaveBeenCalledTimes(1)
    expect(wrapper.get('textarea').attributes('error')).toBe('Nhập lý do')
    await wrapper.get('textarea').setValue('Sửa chi phí')
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.lockAllocation).toHaveBeenLastCalledWith(expect.objectContaining({ supersede_reason: 'Sửa chi phí' }))
  })

  it('uses a primary confirm for the lock and keeps the void confirm danger', async () => {
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('lock')
    await flushPromises()
    expect(wrapper.get('[data-test="confirm"]').attributes('data-variant')).toBe('primary')
    const voidWrapper = mountPanel()
    voidWrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('void', 'd-1')
    await flushPromises()
    expect(voidWrapper.get('[data-test="confirm"]').attributes('data-variant')).toBeUndefined()
  })

  it('voids only with a reason', async () => {
    api.voidDistribution.mockResolvedValue({ id: 'd-1' })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('void', 'd-1')
    await flushPromises()
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    expect(api.voidDistribution).not.toHaveBeenCalled()
    expect(wrapper.get('textarea').attributes('error')).toBe('Nhập lý do')
    await wrapper.get('textarea').setValue('Nhập nhầm')
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.voidDistribution).toHaveBeenCalledWith('d-1', { void_reason: 'Nhập nhầm' })
  })

  it('treats a repeated void as benign: refreshes and shows info, not an error', async () => {
    api.voidDistribution.mockRejectedValue({ statusCode: 409, data: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'PROFIT_SHARE_VOIDED' } } } })
    const wrapper = mountPanel()
    wrapper.findComponent(stubs.OperationsProfitShareSection).vm.$emit('void', 'd-1')
    await flushPromises()
    await wrapper.get('textarea').setValue('Nhập nhầm')
    await wrapper.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(api.refresh).toHaveBeenCalled()
    expect(toast.info).toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(wrapper.find('[data-test="confirm"]').exists()).toBe(false)
  })
})
