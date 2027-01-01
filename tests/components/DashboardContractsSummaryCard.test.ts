import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DashboardContractsSummaryCard from '../../app/components/dashboard/DashboardContractsSummaryCard.vue'

function mountCard(props: Partial<{ expired: number, expiringSoon: number, expiringUrgent: number }> = {}) {
  return mount(DashboardContractsSummaryCard, {
    props: { active: 43, expired: 0, expiringSoon: 0, expiringUrgent: 0, tenantCount: 64, ...props },
    global: { stubs: { IconAlertCircle: true, IconCheckCircle: true } },
  })
}

describe('DashboardContractsSummaryCard', () => {
  it('never reports all clear while expired contracts wait for action', () => {
    const wrapper = mountCard({ expired: 30 })
    expect(wrapper.get('[data-contracts-status]').text()).toBe('30 hợp đồng quá hạn chưa xử lý')
    expect(wrapper.text()).not.toContain('Không có hợp đồng sắp hết hạn')
    expect(wrapper.get('[data-contracts-stats]').text()).toContain('Đã quá hạn')
    expect(wrapper.get('[data-contracts-mobile]').text()).toMatch(/Đã quá hạn\s*30/)
  })

  it('puts expired contracts ahead of the seven-day warning', () => {
    expect(mountCard({ expired: 1, expiringSoon: 4, expiringUrgent: 2 }).get('[data-contracts-status]').text())
      .toContain('1 hợp đồng quá hạn')
  })

  it('keeps the current wording when nothing has expired', () => {
    const clear = mountCard()
    expect(clear.get('[data-contracts-status]').text()).toBe('Không có hợp đồng sắp hết hạn')
    expect(clear.text()).not.toContain('Đã quá hạn')
    expect(mountCard({ expiringSoon: 3 }).get('[data-contracts-mobile]').text()).toMatch(/Sắp hết hạn\s*3/)
  })
})
