import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ContractCheckoutSection from '../../../app/components/contracts/ContractCheckoutSection.vue'
import type { CheckoutBundle, CheckoutPreview } from '../../../app/types/checkout'
import type { WaterPricingType } from '../../../app/types/buildings'

const panel = defineComponent({ setup(_, { slots }) { return () => h('div', slots.default?.()) } })
const button = defineComponent({ props: ['disabled', 'loading'], setup(p, { slots }) { return () => h('button', { disabled: p.disabled || p.loading }, slots.default?.()) } })
const modal = defineComponent({ props: ['open', 'loading'], emits: ['confirm', 'cancel'], setup(p, { slots, emit }) { return () => p.open ? h('div', { 'data-modal': true }, [slots.default?.(), h('button', { 'data-confirm': true, disabled: p.loading, onClick: () => emit('confirm') }, 'ok')]) : null } })
const stubs = { UiSection: panel, UiSurfacePanel: panel, UiAlert: panel, UiSkeleton: panel, UiButton: button, UiInput: true, UiDatePicker: true, UiTextarea: true, UiSelect: true, UiCheckbox: true, UiConfirmModal: modal, NuxtLink: panel }
const bundle: CheckoutBundle = { enabled: true, settlementEnabled: true, checkout: { id: 'x', contractId: 'c', buildingId: 'b', actualReturnDate: '2026-10-01', reason: 'Trả phòng', status: 'returned', financialMode: 'settlement', electricity: null, water: null, updatedAt: 'now' }, depositHeld: 3000000, creditHeld: 0, statement: null, refunds: [], sources: [] }
const preview: CheckoutPreview = { snapshotHash: 'hash', depositHeld: 3000000, creditHeld: 0, existingDebt: 500000, finalChargesTotal: 100000, totalDue: 600000, refundDue: 2400000, additionalDue: 0, depositApplied: 600000, creditApplied: 0, charges: [], invoices: [], blockers: [] }
const actions = () => ({ loadCorrectionInvoice: vi.fn(), correct: vi.fn(), addCharge: vi.fn(), save: vi.fn(), confirmReturn: vi.fn(), preview: vi.fn(async () => preview), confirm: vi.fn(), refund: vi.fn(), approveCredit: vi.fn(), saveChargeModes: vi.fn(), issueFinal: vi.fn(), ackDepositShortfall: vi.fn(async () => {}) })
function render(overrides = {}) {
  return mount(ContractCheckoutSection, { props: { bundle, loading: false, error: null, contractCode: 'HD-1', canManage: true, canSettle: true, canIssue: true, canRefund: true, actions: actions(), ...overrides }, global: { stubs } })
}

describe('ContractCheckoutSection', () => {
  it('hides checkout when rollout is disabled', () => {
    expect(render({ bundle: { ...bundle, enabled: false } }).text()).toBe('')
  })
  it('keeps legacy terminated contracts outside the pilot return workflow', () => {
    const wrapper = render({ bundle: { ...bundle, checkout: null }, contractStatus: 'terminated' })
    expect(wrapper.text()).toContain('không tự chuyển thành quyết toán pilot')
    expect(wrapper.text()).not.toContain('Lưu bàn giao')
  })
  it('shows an old returned checkout as history without offering new financial actions', () => {
    const wrapper = render({ bundle: { ...bundle, checkout: { ...bundle.checkout!, financialMode: 'legacy' }, statement: null } })
    expect(wrapper.text()).toContain('Hồ sơ đã trả phòng theo phiên bản trước')
    expect(wrapper.text()).toContain('Chờ đối soát lịch sử')
    expect(wrapper.text()).not.toContain('Xem bảng tính cuối')
    expect(wrapper.text()).not.toContain('Phát hành khoản cuối')
  })
  it('requires preview and shows allocation and refund before confirmation', async () => {
    const wrapper = render()
    expect(wrapper.text()).not.toContain('Xác nhận quyết toán')
    await wrapper.findAll('button').find(b => b.text() === 'Xem bảng tính cuối')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Cọc đang giữ')
    expect(wrapper.text()).toContain('Cọc bù trừ')
    expect(wrapper.text()).toContain('Cần hoàn')
    expect(wrapper.text()).toContain('Phát hành và quyết toán')
    expect(wrapper.text()).not.toContain('Ghi nhận hoàn tiền')
  })
  it('blocks confirmation when preview has blockers', async () => {
    const wrapper = render({ actions: { loadCorrectionInvoice: vi.fn(), correct: vi.fn(), addCharge: vi.fn(), save: vi.fn(), confirmReturn: vi.fn(), preview: vi.fn(async () => ({ ...preview, blockers: ['Thiếu chỉ số nước'] })), confirm: vi.fn(), refund: vi.fn(), approveCredit: vi.fn() } })
    await wrapper.findAll('button').find(b => b.text() === 'Xem bảng tính cuối')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Thiếu chỉ số nước')
    expect(wrapper.findAll('button').find(b => b.text() === 'Phát hành và quyết toán')!.attributes('disabled')).toBeDefined()
  })
  it('keeps standard final billing separate from deposit settlement', async () => {
    const standard = { ...bundle, checkout: { ...bundle.checkout!, financialMode: 'standard' as const, pricingSnapshot: { monthlyRent: 3_000_000, building: { electricityPricingType: 'per_kwh', waterPricingType: 'per_m3', electricityRate: 3000, waterRate: 2000 }, services: [] } } }
    const wrapper = render({ bundle: standard, actions: { loadCorrectionInvoice: vi.fn(), correct: vi.fn(), addCharge: vi.fn(), save: vi.fn(), confirmReturn: vi.fn(), preview: vi.fn(async () => ({ ...preview, billedCharges: [{ key: 'rent', label: 'Tiền phòng', amount: 3000000, invoiceId: 'i' }] })), confirm: vi.fn(), refund: vi.fn(), approveCredit: vi.fn(), saveChargeModes: vi.fn(), issueFinal: vi.fn() } })
    await wrapper.findAll('button').find(b => b.text() === 'Xem bảng tính cuối')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Tiền phòng')
    expect(wrapper.text()).toContain('Đã lập hóa đơn, không tính lại')
    expect(wrapper.text()).toContain('Phát hành khoản cuối')
    expect(wrapper.text()).not.toContain('Cọc bù trừ')
  })
  it('keeps handover confirmation disabled until edited readings are saved', async () => {
    const wrapper = render({ bundle: { ...bundle, checkout: { ...bundle.checkout!, status: 'draft' } } })
    const confirmation = () => wrapper.findAll('button').find(b => b.text() === 'Xác nhận trả phòng')!
    expect(confirmation().attributes('disabled')).toBeUndefined()
    wrapper.findAllComponents({ name: 'UiInput' })[0]!.vm.$emit('update:modelValue', '150')
    await flushPromises()
    expect(confirmation().attributes('disabled')).toBeDefined()
  })
  it('shows refund entry only after settlement and never refunds automatically', async () => {
    const refund = vi.fn()
    const wrapper = render({ bundle: { ...bundle, statement: { id: 's', code: 'QT-1', confirmedAt: '2026-10-01T00:00:00Z', confirmedBy: 'u', preview, refundedAmount: 0, remainingRefund: 2400000, outstandingDebt: 0, financialStatus: 'awaiting_refund' } }, actions: { loadCorrectionInvoice: vi.fn(), correct: vi.fn(), addCharge: vi.fn(), save: vi.fn(), confirmReturn: vi.fn(), preview: vi.fn(), confirm: vi.fn(), refund, approveCredit: vi.fn() } })
    await flushPromises()
    expect(wrapper.text()).toContain('Ghi nhận hoàn tiền')
    expect(wrapper.text()).toContain('Hệ thống không thực hiện chuyển tiền')
    expect(refund).not.toHaveBeenCalled()
  })
  it('blocks further refunds while an adjustment has outstanding debt', () => {
    const wrapper = render({ bundle: { ...bundle, statement: { id: 's', code: 'QT-1', confirmedAt: '2026-10-01T00:00:00Z', confirmedBy: 'u', preview, refundedAmount: 0, remainingRefund: 2400000, outstandingDebt: 100000, financialStatus: 'awaiting_payment' } } })
    expect(wrapper.text()).not.toContain('Ghi nhận hoàn tiền')
    expect(wrapper.text()).toContain('Cần thu hết nợ điều chỉnh')
  })
  it('does not offer financial mutations to a handover-only user', () => {
    const wrapper = render({ canSettle: false, canIssue: false, canRefund: false })
    expect(wrapper.text()).not.toContain('Xem bảng tính cuối')
    expect(wrapper.text()).not.toContain('Duyệt tiền bù trừ')
  })
})

describe('ContractCheckoutSection closing readings', () => {
  const draft = { ...bundle, checkout: { ...bundle.checkout!, status: 'draft' as const, updatedAt: '2026-10-01T00:00:00Z' } }
  const withPricing = (waterPricingType: WaterPricingType) => ({
    ...draft,
    buildingPricing: { electricityPricingType: 'per_kwh' as const, waterPricingType, electricityRate: 3000, waterRate: 40000 },
  })

  it('asks for both readings when every utility is metered', () => {
    const wrapper = render({ bundle: withPricing('per_m3') })
    expect(wrapper.text()).toContain('Điện cuối kỳ (kWh)')
    expect(wrapper.text()).toContain('Nước cuối kỳ (m³)')
    expect(wrapper.text()).not.toContain('không cần chỉ số cuối kỳ')
  })

  it('drops the water reading when the building bills water per head', () => {
    const wrapper = render({ bundle: withPricing('per_person') })
    expect(wrapper.text()).toContain('Điện cuối kỳ (kWh)')
    expect(wrapper.text()).not.toContain('Nước cuối kỳ (m³)')
    expect(wrapper.text()).toContain('Tòa nhà tính tiền nước theo đầu người nên không cần chỉ số cuối kỳ.')
  })

  it('never submits a reading for a utility it does not bill by usage', async () => {
    const save = vi.fn()
    const wrapper = render({ bundle: withPricing('per_person'), actions: { ...actions(), save } })
    wrapper.findAllComponents({ name: 'UiInput' })[0]!.vm.$emit('update:modelValue', '150')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ electricity: expect.objectContaining({ reading: 150 }), water: null }))
  })

  it('keeps both readings visible while the building pricing is unknown', () => {
    const wrapper = render({ bundle: { ...draft, checkout: { ...draft.checkout, pricingSnapshot: null } } })
    expect(wrapper.text()).toContain('Điện cuối kỳ (kWh)')
    expect(wrapper.text()).toContain('Nước cuối kỳ (m³)')
  })
})

describe('ContractCheckoutSection deposit reconciliation', () => {
  const deposit = { depositAgreed: 5000000, depositReceived: 4000000, depositShortfall: 1000000, depositShortfallAck: null }
  const returnedBundle = (extra = {}) => ({ ...bundle, ...deposit, ...extra })
  const calloutText = 'Mới nhận 4.000.000 ₫ / 5.000.000 ₫ tiền cọc'
  const norm = (t: string) => t.replace(/\u00a0/g, ' ')

  it('shows agreed, received and held rows only when the keys are present', async () => {
    for (const [extra, expected] of [[{ ...preview, depositAgreed: 5000000, depositReceived: 4000000 }, true], [preview, false]] as const) {
      const wrapper = render({ actions: { ...actions(), preview: vi.fn(async () => extra) } })
      await wrapper.findAll('button').find(b => b.text() === 'Xem bảng tính cuối')!.trigger('click')
      await flushPromises()
      expect(wrapper.text().includes('Cọc theo hợp đồng')).toBe(expected)
      expect(wrapper.text().includes('Cọc đã nhận')).toBe(expected)
      expect(wrapper.text()).toContain('Cọc đang giữ')
    }
  })
  it('lists the reconciliation blocker with a readable label', async () => {
    const wrapper = render({ actions: { ...actions(), preview: vi.fn(async () => ({ ...preview, blockers: ['CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED'] })) } })
    await wrapper.findAll('button').find(b => b.text() === 'Xem bảng tính cuối')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Cần đối soát tiền cọc thực nhận')
  })
  it('shows the callout for an unacknowledged shortfall', () => {
    const wrapper = render({ bundle: returnedBundle() })
    expect(norm(wrapper.text())).toContain(calloutText)
    expect(wrapper.text()).toContain('Xác nhận số cọc thực nhận')
  })
  it('hides the callout in standard mode, where the shortfall does not block', () => {
    const standard = returnedBundle({ checkout: { ...bundle.checkout!, financialMode: 'standard' } })
    expect(render({ bundle: standard }).find('[data-testid="deposit-shortfall-callout"]').exists()).toBe(false)
  })
  it('offers the acknowledgement by the refund permission, not the settle permission', () => {
    const labels = (w: ReturnType<typeof render>) => w.findAll('button').map(b => b.text())
    expect(labels(render({ bundle: returnedBundle(), canSettle: true, canRefund: false }))).not.toContain('Xác nhận số cọc thực nhận')
    expect(labels(render({ bundle: returnedBundle(), canSettle: false, canRefund: true }))).toContain('Xác nhận số cọc thực nhận')
  })
  it('shows the callout again when the acknowledgement is stale', () => {
    const wrapper = render({ bundle: returnedBundle({ depositShortfallAck: { amount: 500000, reason: 'cũ', acknowledgedBy: 'u', createdAt: 'now' } }) })
    expect(wrapper.find('[data-testid="deposit-shortfall-callout"]').exists()).toBe(true)
  })
  it('hides the callout without a shortfall or legacy keys', () => {
    expect(render({ bundle: returnedBundle({ depositShortfall: 0, depositReceived: 5000000 }) }).find('[data-testid="deposit-shortfall-callout"]').exists()).toBe(false)
    expect(render().find('[data-testid="deposit-shortfall-callout"]').exists()).toBe(false)
  })
  it('replaces the callout with a muted line once acknowledged', () => {
    const wrapper = render({ bundle: returnedBundle({ depositShortfallAck: { amount: 1000000, reason: 'Khách xin trả sau', acknowledgedBy: 'u', createdAt: 'now' } }) })
    expect(wrapper.find('[data-testid="deposit-shortfall-callout"]').exists()).toBe(false)
    expect(norm(wrapper.text())).toContain('Đã xác nhận thiếu cọc 1.000.000 ₫: Khách xin trả sau')
  })
  it('submits the typed reason and keeps it with the server error on failure', async () => {
    const ack = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined)
    const wrapper = render({ bundle: returnedBundle(), actions: { ...actions(), ackDepositShortfall: ack } })
    await wrapper.findAll('button').find(b => b.text() === 'Xác nhận số cọc thực nhận')!.trigger('click')
    expect(norm(wrapper.text())).toContain('Thiếu 1.000.000 ₫ so với hợp đồng')
    await wrapper.find('[data-confirm]').trigger('click')
    expect(ack).not.toHaveBeenCalled()
    wrapper.findAllComponents({ name: 'UiTextarea' }).at(-1)!.vm.$emit('update:modelValue', 'Khách xin trả sau')
    await flushPromises()
    await wrapper.find('[data-confirm]').trigger('click')
    await flushPromises()
    expect(ack).toHaveBeenCalledWith('Khách xin trả sau')
    expect(wrapper.find('[data-modal]').exists()).toBe(true)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await wrapper.find('[data-confirm]').trigger('click')
    await flushPromises()
    expect(ack).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-modal]').exists()).toBe(false)
  })
})
