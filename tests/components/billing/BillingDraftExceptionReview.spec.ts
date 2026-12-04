import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BillingDraftExceptionReview from '~/components/billing/BillingDraftExceptionReview.vue'
import type { DraftExceptionItem } from '~/utils/billing/draft-exceptions'

const stubs = {
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiButton: { template: '<button type="button"><slot /></button>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconAlertCircle: true,
}

const base = { message: 'Thiếu chỉ số nước kỳ này', roomNumber: '101', tenantName: 'Khách Giả Lập', meterType: 'water' as const }
const items: DraftExceptionItem[] = [
  { ...base, id: 'a', severity: 'blocker', code: 'missing_current_reading', label: 'Thiếu chỉ số kỳ này · Nước', rowKey: 'room-1', target: { kind: 'reading', meterType: 'water' }, actionLabel: 'Nhập chỉ số' },
  { ...base, id: 'b', severity: 'blocker', code: 'checkout_required', label: 'Cần quyết toán trả phòng', rowKey: 'room-2', roomNumber: '102', meterType: null, target: { kind: 'link', href: '/dashboard/contracts/hd-old#checkout' }, actionLabel: 'Quyết toán' },
  { ...base, id: 'c', severity: 'warning', code: 'handover_fallback_previous', label: 'Dùng số bàn giao làm chỉ số kỳ trước', rowKey: 'room-3', roomNumber: '103', target: { kind: 'detail' }, actionLabel: 'Xem chi tiết' },
]

describe('BillingDraftExceptionReview', () => {
  it('summarizes counts and lists every item with one action', () => {
    const wrapper = mount(BillingDraftExceptionReview, { props: { items }, global: { stubs } })
    expect(wrapper.text()).toContain('2 lỗi chặn')
    expect(wrapper.text()).toContain('1 cảnh báo')
    expect(wrapper.findAll('[data-test="exception-action"]')).toHaveLength(2)
    expect(wrapper.get('[data-test="exception-link"]').attributes('href')).toBe('/dashboard/contracts/hd-old#checkout')
  })

  it('emits focus with the item', async () => {
    const wrapper = mount(BillingDraftExceptionReview, { props: { items }, global: { stubs } })
    await wrapper.findAll('[data-test="exception-action"]')[0]!.trigger('click')
    expect(wrapper.emitted('focus')?.[0]?.[0]).toMatchObject({ id: 'a' })
  })

  it('starts collapsed when there are only warnings and renders nothing when empty', async () => {
    const warningsOnly = mount(BillingDraftExceptionReview, { props: { items: [items[2]!] }, global: { stubs } })
    expect(warningsOnly.findAll('[data-test="exception-action"]')).toHaveLength(0)
    await warningsOnly.get('[aria-expanded]').trigger('click')
    expect(warningsOnly.findAll('[data-test="exception-action"]')).toHaveLength(1)
    expect(mount(BillingDraftExceptionReview, { props: { items: [] }, global: { stubs } }).html()).toBe('<!--v-if-->')
  })
})
