import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Page from '../../app/pages/dashboard/contracts/deposit-reconciliation.vue'

const fetchMock = vi.fn()
const toastSuccess = vi.fn()
const rows = [1, 2].map(n => ({
  contractId: `00000000-0000-4000-8000-00000000000${n}`, contractCode: `HD-${n}`, buildingId: 'b1', buildingName: 'Tòa A',
  roomLabel: `A10${n}`, tenantName: `Khách ${n}`, startDate: '2025-01-01', status: 'active', agreed: 5_000_000, received: 2_000_000, shortfall: 3_000_000,
}))

const passthrough = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
const stubs = {
  UiPageHeader: defineComponent({ props: ['title', 'description'], setup: p => () => h('header', [h('h1', p.title), h('p', p.description)]) }),
  UiSelect: true, UiTable: true, UiInput: true, UiDatePicker: true, NuxtLink: passthrough,
  UiSkeleton: defineComponent({ template: '<i data-skeleton />' }),
  UiAlert: passthrough,
  UiEmptyState: defineComponent({ props: ['title'], template: '<p data-test="empty">{{ title }}</p>' }),
  UiConfirmModal: defineComponent({ props: ['open', 'message'], template: '<div v-if="open" data-test="confirm">{{ message }}</div>' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('apiFetch', fetchMock)
  vi.stubGlobal('definePageMeta', vi.fn())
  vi.stubGlobal('useRoute', () => ({ query: { building_id: 'b1' } }))
  vi.stubGlobal('useRouter', () => ({ replace: vi.fn() }))
  vi.stubGlobal('useAuthStore', () => ({ can: () => true }))
  vi.stubGlobal('useToast', () => ({ success: toastSuccess }))
  vi.stubGlobal('useLazyFetch', () => ({ data: ref(null) }))
})

describe('deposit reconciliation page', () => {
  it('renders the header, summary, and an enabled primary button by default', async () => {
    fetchMock.mockResolvedValueOnce({ data: rows })
    const wrapper = mount(Page, { global: { stubs } })
    expect(wrapper.findAll('[data-skeleton]').length).toBeGreaterThan(0)
    await flushPromises()
    expect(wrapper.text()).toContain('Đối soát tiền cọc')
    expect(wrapper.find('[data-test="summary"]').text().replace(/\u00a0/g, ' ')).toBe('Đã chọn 2 hợp đồng · Tổng 6.000.000 ₫')
    const button = wrapper.findAll('button').find(b => b.text() === 'Xác nhận đã thu')!
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    expect(wrapper.find('[data-test="confirm"]').text().replace(/\u00a0/g, ' ')).toBe(
      'Tạo 2 phiếu thu cọc, tổng 6.000.000 ₫. Thao tác được ghi lịch sử và không tự hoàn tác. Ngày thu mặc định là ngày bắt đầu hợp đồng nếu bạn không đổi.',
    )
  })

  it('shows the empty copy and a retryable load error', async () => {
    fetchMock.mockResolvedValueOnce({ data: [] })
    const empty = mount(Page, { global: { stubs } })
    await flushPromises()
    expect(empty.find('[data-test="empty"]').text()).toBe('Không còn hợp đồng nào cần đối soát cọc.')
    fetchMock.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ data: rows })
    const failed = mount(Page, { global: { stubs } })
    await flushPromises()
    await failed.findAll('button').find(b => b.text() === 'Thử lại')!.trigger('click')
    await flushPromises()
    expect(failed.find('[data-test="summary"]').exists()).toBe(true)
  })
})

describe('entry points', () => {
  it('shows the list notice only for a positive count and links the hero hint to the building', () => {
    const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
    const list = read('app/pages/dashboard/contracts/index.vue')
    expect(list).toContain('v-if="unreconciledDepositCount > 0')
    expect(list).toContain('hợp đồng chưa đối soát tiền cọc')
    expect(read('app/components/contracts/ContractDetailHero.vue')).toContain('/dashboard/contracts/deposit-reconciliation?building_id=${contract.buildingId}')
  })
})
