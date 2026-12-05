import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const refresh = vi.fn()
const useFetch = vi.fn()

beforeEach(() => {
  vi.resetModules()
  refresh.mockReset()
  useFetch.mockReset()
  useFetch.mockReturnValue({ data: ref(null), status: ref('idle'), error: ref(null), refresh })
  vi.stubGlobal('reactive', reactive)
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useFetch', useFetch)
})

async function setup(buildingId: string, ids: string[], ready: boolean) {
  const { useBillingPeriodList } = await import('../../app/composables/billing/useBillingPeriodList')
  const buildingIds = ref(ids)
  const isReady = ref(ready)
  const list = useBillingPeriodList({ building_id: buildingId, period_year: 2026 }, { buildingIds, ready: isReady })
  return { list, buildingIds, isReady }
}

describe('useBillingPeriodList linked building', () => {
  it('drops a foreign building before the first request when buildings are loaded', async () => {
    const { list } = await setup('foreign', ['b-1'], true)
    expect(list.filters.building_id).toBeUndefined()
    expect(useFetch.mock.calls[0]![1].immediate).toBe(true)
    expect(useFetch.mock.calls[0]![1].query.value).toEqual({ period_year: 2026 })
  })

  it('holds the first request until buildings load, then keeps an in-scope building', async () => {
    const { list, buildingIds, isReady } = await setup('b-2', [], false)
    expect(useFetch.mock.calls[0]![1].immediate).toBe(false)
    buildingIds.value = ['b-1', 'b-2']
    isReady.value = true
    await nextTick()
    expect(list.filters.building_id).toBe('b-2')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('resets a foreign building once buildings load and leaves the fetch to the query watch', async () => {
    const { list, buildingIds, isReady } = await setup('foreign', [], false)
    buildingIds.value = ['b-1']
    isReady.value = true
    await nextTick()
    expect(list.filters.building_id).toBeUndefined()
    expect(refresh).not.toHaveBeenCalled()
  })
})
