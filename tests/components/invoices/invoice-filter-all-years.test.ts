import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import InvoiceFilterBar from '../../../app/components/invoices/InvoiceFilterBar.vue'
import UiSelect from '../../../app/components/ui/UiSelect.vue'
import UiToggle from '../../../app/components/ui/UiToggle.vue'
import { usePeriodOptions } from '../../../app/composables/usePeriodOptions'

const useFetch = vi.fn()
const replace = vi.fn()
let route: { query: Record<string, string | string[]> }

beforeEach(() => {
  vi.resetModules()
  useFetch.mockReset()
  replace.mockReset()
  useFetch.mockReturnValue({ data: ref(null), status: ref('idle'), error: ref(null), refresh: vi.fn() })
  route = reactive({ query: { status: 'overdue', period_year: 'all', building_id: 'b1' } })
  vi.stubGlobal('useFetch', useFetch)
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('useRouter', () => ({ replace }))
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('nextTick', nextTick)
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('usePeriodOptions', usePeriodOptions)
})

async function setup() {
  const { useInvoiceList } = await import('../../../app/composables/invoices/useInvoiceList')
  return useInvoiceList()
}

describe('invoice list all-years filter', () => {
  it('reads period_year=all and requests invoices without period_year or period_month', async () => {
    const list = await setup()
    expect(list.allYears.value).toBe(true)
    expect(list.status.value).toEqual(['overdue'])
    const query = useFetch.mock.calls[0]![1].query.value
    expect(query).not.toHaveProperty('period_year', expect.anything())
    expect(query.period_year).toBeUndefined()
    expect(query.period_month).toBeUndefined()
    expect(query.building_id).toBe('b1')
    expect(list.hasActiveFilters.value).toBe(true)
  })

  it('writes period_year=all back to the URL and resets to the current year', async () => {
    const list = await setup()
    list.resetFilters()
    expect(list.allYears.value).toBe(false)
    expect(list.periodYear.value).toBe(new Date().getFullYear())
    const query = useFetch.mock.calls[0]![1].query.value
    expect(query.period_year).toBe(list.periodYear.value)
    expect(replace).toHaveBeenLastCalledWith({ query: {} })
  })

  it('keeps period_year=all in the URL while the filter is on', async () => {
    const list = await setup()
    list.tenantSearchInput.value = 'an'
    await nextTick()
    expect(replace).toHaveBeenLastCalledWith({
      query: expect.objectContaining({ period_year: 'all', building_id: 'b1', status: ['overdue'] }),
    })
    const last = replace.mock.calls.at(-1)![0].query
    expect(last.period_month).toBeUndefined()
  })
})

describe('InvoiceFilterBar all years', () => {
  function mountBar(props: Record<string, unknown> = {}) {
    return mount(InvoiceFilterBar, {
      props: {
        buildings: [],
        buildingId: '',
        periodYear: new Date().getFullYear(),
        periodMonth: new Date().getMonth() + 1,
        allMonths: false,
        allYears: false,
        statuses: ['issued', 'partial', 'paid', 'overdue'],
        tenantSearch: '',
        ...props,
      },
      attachTo: document.body,
      global: {
        components: { UiSelect, UiToggle },
        stubs: {
          UiSearchInput: true,
          UiFilterChips: true,
          UiToolbar: { template: '<div><slot /><slot name="actions" /></div>' },
          UiFilterPopover: { template: '<div><slot /></div>' },
          UiFilterResetButton: true,
        },
      },
    })
  }

  it('disables the month select and the all-months toggle when all years is on', () => {
    const wrapper = mountBar({ allYears: true })
    const selects = wrapper.findAllComponents({ name: 'UiSelect' })
    // Order in the template: building, year, month.
    const [, year, month] = selects
    expect(month?.props('disabled')).toBe(true)
    expect(wrapper.findComponent({ name: 'UiToggle' }).props('disabled')).toBe(true)
    expect(year?.props('options')[0]).toEqual({ value: 'all', label: 'Tất cả năm' })
    expect(year?.props('modelValue')).toBe('all')
    wrapper.unmount()
  })

  it('counts all years as one active filter', () => {
    const wrapper = mountBar({ allYears: true, hasActiveFilters: true })
    const badge = wrapper.findComponent({ name: 'UiListToolbar' })
    expect(badge.props('filterCount')).toBe(1)
    wrapper.unmount()
  })
})
