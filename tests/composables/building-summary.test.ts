import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useBuildingSummary } from '~/composables/buildings/useBuildingSummary'

const useFetchMock = vi.fn()
const fetchMock = vi.fn()
const innerRefresh = vi.fn(async () => {})

beforeEach(() => {
  vi.clearAllMocks()
  useFetchMock.mockReturnValue({ data: ref(null), status: ref('idle'), error: ref(null), refresh: innerRefresh })
  vi.stubGlobal('useFetch', useFetchMock)
  vi.stubGlobal('$fetch', fetchMock)
})

describe('useBuildingSummary', () => {
  it('makes no request when disabled, even on refresh', async () => {
    const { summary, isLoading, refresh } = useBuildingSummary('b-1', false)
    for (const [, options] of useFetchMock.mock.calls) {
      expect(options.immediate).toBe(false)
      expect(options.watch).toBe(false)
    }
    await refresh()
    expect(innerRefresh).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(summary.value).toBeNull()
    expect(isLoading.value).toBe(false)
  })

  it('fetches the summary endpoint when enabled and exposes the DTO', async () => {
    const data = ref<unknown>(null)
    const status = ref('pending')
    useFetchMock.mockReturnValue({ data, status, error: ref(null), refresh: innerRefresh })
    const { summary, isLoading, refresh } = useBuildingSummary('b-1', true)
    const [url, options] = useFetchMock.mock.calls[0]!
    expect(toValue(url)).toBe('/api/buildings/b-1/summary')
    expect(options.immediate).toBe(true)
    expect(isLoading.value).toBe(true)

    data.value = { data: { buildingId: 'b-1', occupancy: null, dataWarnings: [] } }
    status.value = 'success'
    expect(isLoading.value).toBe(false)
    expect(summary.value?.buildingId).toBe('b-1')

    await refresh()
    expect(innerRefresh).toHaveBeenCalledTimes(1)
  })

  it('asks for the rooms only when the screen draws the floor map', () => {
    useBuildingSummary('b-1', true, true)
    expect(toValue(useFetchMock.mock.calls[0]![0])).toBe('/api/buildings/b-1/summary?include=rooms')
  })

  it('occupancyState: legacy when disabled', () => {
    expect(useBuildingSummary('b-1', false).occupancyState.value).toBe('legacy')
  })

  it('occupancyState: loading only on the initial load, a refresh keeps the previous value', () => {
    const data = ref<unknown>(null)
    const status = ref('pending')
    const error = ref<unknown>(null)
    useFetchMock.mockReturnValue({ data, status, error, refresh: innerRefresh })
    const { occupancyState } = useBuildingSummary('b-1', true)
    expect(occupancyState.value).toBe('loading')

    data.value = { data: { buildingId: 'b-1', occupancy: null, dataWarnings: [] } }
    status.value = 'success'
    expect(occupancyState.value).toBe('ready')

    status.value = 'pending'
    expect(occupancyState.value).toBe('ready')
  })

  it('occupancyState: error when the request failed', () => {
    useFetchMock.mockReturnValue({ data: ref(null), status: ref('error'), error: ref(new Error('x')), refresh: innerRefresh })
    expect(useBuildingSummary('b-1', true).occupancyState.value).toBe('error')
  })
})
