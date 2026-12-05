import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ContractMoveInChecklist from '~/components/contracts/ContractMoveInChecklist.vue'
import type { ContractMoveInStatus } from '~/types/contract-move-in'

const stubs = {
  UiSurfacePanel: { template: '<div><slot /></div>' },
  UiAlert: { template: '<div role="alert"><slot /></div>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  UiBadge: { props: ['variant'], template: '<span :data-variant="variant"><slot /></span>' },
  UiSkeleton: { template: '<div data-test="skeleton" />' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconCheckCircle: true, IconAlertCircle: true, IconInfoCircle: true, IconArrowRight: true,
}

const done: ContractMoveInStatus = {
  contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
  deposit: { state: 'done', agreed: 5_000_000, received: 5_000_000, outstanding: 0 },
  document: { state: 'done', status: 'issued', documentId: 'd-1', missing: [] },
  portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
  handover: { state: 'done', missingMeters: [], inventoryCount: 0 },
  checkedAt: '2026-12-04T00:00:00Z',
}

const mountWith = (props: Record<string, unknown>) => mount(ContractMoveInChecklist, { props, global: { stubs } })

describe('ContractMoveInChecklist', () => {
  it('renders the four items, one pending action and the summary', async () => {
    const wrapper = mountWith({ status: done, loading: false, error: null })
    expect(wrapper.findAll('[data-test="move-in-item"]')).toHaveLength(4)
    expect(wrapper.text()).toContain('Còn 1 việc cần làm')
    expect(wrapper.get('a[href="/dashboard/settings/tenant-accounts?provision=nva-2026-0001"]').text()).toContain('Cấp tài khoản')
    await wrapper.get('[data-test="move-in-download"]').trigger('click')
    expect(wrapper.emitted('download')?.[0]).toEqual(['d-1'])
  })

  it('shows the skeleton while neither a status nor an error exists yet', () => {
    const wrapper = mountWith({ status: null, loading: false, error: null })
    expect(wrapper.findAll('[data-test="skeleton"]').length).toBeGreaterThan(0)
    expect(wrapper.find('[data-test="move-in-item"]').exists()).toBe(false)
  })

  it('shows no item as done while loading', () => {
    const wrapper = mountWith({ status: null, loading: true, error: null })
    expect(wrapper.findAll('[data-test="skeleton"]').length).toBeGreaterThan(0)
    expect(wrapper.find('[data-variant="success"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="move-in-item"]')).toHaveLength(0)
  })

  it('shows an error with retry and no done items when the status cannot load', async () => {
    const wrapper = mountWith({ status: null, loading: false, error: 'Không tải được trạng thái' })
    expect(wrapper.get('[role="alert"]').text()).toContain('Không tải được')
    expect(wrapper.find('[data-variant="success"]').exists()).toBe(false)
    await wrapper.get('[data-test="move-in-retry"]').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('says everything is done only when the server says so', () => {
    const allDone = { ...done, portalAccount: { state: 'done', accountStatus: 'active', hasAccount: true } } as ContractMoveInStatus
    expect(mountWith({ status: allDone, loading: false, error: null }).text()).toContain('Đã hoàn tất các việc sau khi tạo hợp đồng')
  })
})
