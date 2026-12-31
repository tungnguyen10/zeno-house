import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useReceivables } from '~/composables/useReceivables'

const useFetchMock = vi.fn()
const refetch = vi.fn(async () => {})

function respond(data: unknown, status: string, error: unknown = null) {
  useFetchMock.mockReturnValue({ data: ref(data), status: ref(status), error: ref(error), refresh: refetch })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('useFetch', useFetchMock)
})

describe('useReceivables', () => {
  it('makes no request when disabled', async () => {
    respond(null, 'idle')
    const { state, refresh } = useReceivables('/x', false)
    expect(useFetchMock.mock.calls[0]![1]).toMatchObject({ immediate: false, watch: false })
    await refresh()
    expect(refetch).not.toHaveBeenCalled()
    expect(state.value).toBe('off')
  })

  it.each([
    ['idle', null, 'idle', null, 'loading'],
    ['pending', null, 'pending', null, 'loading'],
    ['server flag off', { data: null }, 'success', null, 'off'],
    ['refresh with the server flag off', { data: null }, 'pending', null, 'off'],
    ['failed', null, 'error', new Error('x'), 'error'],
    ['retry after a failure', null, 'pending', null, 'loading'],
    ['ready', { data: { buildings: [], items: [] } }, 'success', null, 'ready'],
    ['refresh keeps the previous figures', { data: { buildings: [], items: [] } }, 'pending', null, 'ready'],
  ])('%s', (_, data, status, error, expected) => {
    respond(data, status, error)
    expect(useReceivables('/x', true).state.value).toBe(expected)
  })

  it('keys the request by URL so figures never cross scopes', () => {
    respond(null, 'idle')
    const url = ref('/r?data_scope=real')
    useReceivables(url, true)
    const { key } = useFetchMock.mock.calls[0]![1]
    expect(key.value).toBe('receivables:/r?data_scope=real')
    url.value = '/r?data_scope=qa'
    expect(key.value).toBe('receivables:/r?data_scope=qa')
  })
})
