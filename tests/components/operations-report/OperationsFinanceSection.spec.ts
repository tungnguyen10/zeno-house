import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OperationsFinanceSection from '~/components/operations-report/OperationsFinanceSection.vue'
import UiMetric from '~/components/ui/UiMetric.vue'
import UiMetricGrid from '~/components/ui/UiMetricGrid.vue'
import UiSection from '~/components/ui/UiSection.vue'
import type { OperationsFinanceMetrics } from '~/types/operations-report'

const finance: OperationsFinanceMetrics = {
  revenue: { issued: 3_000_000, otherIncomeProfit: 300_000, total: 3_300_000 },
  collection: { cash: 1_000_000, depositOffset: 1_500_000, creditOffset: 0, outstanding: 500_000, reconciles: true },
  cashFlow: { invoiceCash: 1_800_000, depositReceipts: 5_000_000, otherContractReceipts: 0, otherIncome: 500_000, cashIn: 7_300_000, refunds: 2_000_000, net: 5_300_000 },
  deposit: { received: 5_000_000, appliedToCharges: 1_500_000, refunded: 2_000_000, heldNow: 1_500_000, heldAsOf: '2099-02-01T03:00:00.000Z' },
}

function section(value: OperationsFinanceMetrics | null) {
  return mount(OperationsFinanceSection, {
    props: { finance: value },
    global: {
      components: { UiMetric, UiMetricGrid, UiSection },
      stubs: { UiAlert: { template: '<div role="alert"><slot/></div>' }, UiSkeleton: true },
    },
  })
}

describe('OperationsFinanceSection', () => {
  it('renders the three D-07 groups with every metric', () => {
    const text = section(finance).text()
    for (const label of ['Thu theo kỳ hóa đơn', 'Dòng tiền trong tháng', 'Tiền cọc', 'Đã thu tiền', 'Cấn trừ từ cọc',
      'Còn nợ', 'Thu tiền cọc', 'Đã hoàn tiền', 'Dòng tiền ròng', 'Cọc đang giữ']) expect(text).toContain(label)
    expect(text).toContain('5.300.000')
    expect(section(finance).find('[role="alert"]').exists()).toBe(false)
  })

  it('warns when invoice totals do not reconcile', () => {
    const wrapper = section({ ...finance, collection: { ...finance.collection, reconciles: false } })
    expect(wrapper.find('[role="alert"]').text()).toContain('chưa khớp doanh thu phát hành')
  })

  it('explains a missing finance snapshot instead of showing zeros', () => {
    const wrapper = section(null)
    expect(wrapper.text()).toContain('Chỉ số dòng tiền đang được cập nhật')
    expect(wrapper.text()).not.toContain('Dòng tiền ròng')
  })
})
