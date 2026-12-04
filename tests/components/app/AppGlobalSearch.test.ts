import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import AppGlobalSearch from '~/components/app/AppGlobalSearch.vue'

const navigate = vi.fn()
const items = [
  { type: 'room', id: 'r-1', title: 'Phòng 101', subtitle: 'Tòa A', href: '/dashboard/rooms/toa-a101' },
  { type: 'tenant', id: 't-1', title: 'Khách Giả Lập', subtitle: 'kgl-2026-0001', href: '/dashboard/tenants/kgl-2026-0001' },
]
const groups = [
  { type: 'room', label: 'Phòng', hasMore: false, moreHref: null, items: [items[0]] },
  { type: 'tenant', label: 'Khách thuê', hasMore: true, moreHref: '/dashboard/tenants?q=kh', items: [items[1]] },
]
const state = {
  term: ref('khách'),
  status: ref<'idle' | 'loading' | 'ready' | 'error'>('ready'),
  result: ref<{ query: string, partial: boolean, groups: typeof groups } | null>(null),
  flatItems: computed(() => state.result.value?.groups.flatMap(group => group.items) ?? []),
  reset: vi.fn(),
}

const stubs = {
  UiModal: { props: ['open', 'title'], emits: ['close'], template: '<div v-if="open" role="dialog"><h2>{{ title }}</h2><slot /></div>' },
  UiButton: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconSearch: true, IconBuilding: true, IconDoor: true, IconUser: true, IconDocumentText: true, IconReceipt: true,
}

const mountSearch = () => mount(AppGlobalSearch, { global: { stubs }, attachTo: document.body })

beforeEach(() => {
  navigate.mockReset()
  state.reset.mockReset()
  state.term.value = 'khách'
  state.status.value = 'ready'
  state.result.value = { query: 'kh', partial: false, groups }
  vi.stubGlobal('navigateTo', navigate)
  vi.stubGlobal('useGlobalSearch', () => state)
})

describe('AppGlobalSearch', () => {
  it('opens with Ctrl+K and lists grouped options in a combobox', async () => {
    const wrapper = mountSearch()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    await nextTick()
    const input = wrapper.get('input[role="combobox"]')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Khách thuê')
    const more = wrapper.get('a[href="/dashboard/tenants?q=kh"]')
    expect(more.text()).toContain('Xem tất cả')
    expect(more.element.closest('[role="listbox"]')).toBeNull()
    expect(wrapper.get('[aria-live]').element.contains(wrapper.get('[role="listbox"]').element)).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['nguyen', false],
    ['  phong  ', false],
    ['Nguyễn', true],
    ['HD-2026-001', true],
    ['101', true],
  ])('shows "Xem tất cả" for %j: %s', async (term, shown) => {
    state.term.value = term
    const wrapper = mountSearch()
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    expect(wrapper.text().includes('Xem tất cả')).toBe(shown)
    wrapper.unmount()
  })

  it('moves the active option with arrows and navigates on Enter', async () => {
    const wrapper = mountSearch()
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    const input = wrapper.get('input[role="combobox"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe('global-search-option-1')
    await input.trigger('keydown', { key: 'Enter' })
    expect(navigate).toHaveBeenCalledWith('/dashboard/tenants/kgl-2026-0001')
    expect(state.reset).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    ['loading', null, 'Đang tìm…'],
    ['error', null, 'Không tìm được. Thử lại sau.'],
    ['ready', { query: 'kh', partial: false, groups: [] }, 'Không có kết quả. Thử từ khóa khác hoặc mã đầy đủ.'],
    ['ready', { query: 'kh', partial: true, groups }, 'Một số nhóm chưa tải được.'],
  ] as const)('renders the %s state', async (status, result, copy) => {
    state.status.value = status
    state.result.value = result as never
    const wrapper = mountSearch()
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    expect(wrapper.text()).toContain(copy)
    if (status !== 'ready') expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    wrapper.unmount()
  })

  it('gives the dialog a real title and ignores keys during IME composition', async () => {
    const wrapper = mountSearch()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, isComposing: true }))
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    await wrapper.get('[data-test="global-search-trigger"]').trigger('click')
    expect(wrapper.get('h2').text()).toBe('Tìm kiếm')
    const input = wrapper.get('input[role="combobox"]')
    await input.trigger('keydown', { key: 'ArrowDown', isComposing: true })
    expect(input.attributes('aria-activedescendant')).toBeUndefined()
    wrapper.unmount()
  })
})
