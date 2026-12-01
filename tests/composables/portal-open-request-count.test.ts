import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { usePortalOpenRequestCount } from '~/composables/tenant-portal/usePortalOpenRequestCount'

const payload = ref<{ data: unknown[]; meta?: { total: number } } | null>(null)
const useFetchMock = vi.fn()
const scopes: ReturnType<typeof effectScope>[] = []

const refreshMock = vi.fn(async () => {})

beforeEach(() => {
  payload.value = { data: [{ id: 'r1' }], meta: { total: 7 } }
  useFetchMock.mockImplementation(() => ({ data: payload, status: ref('success'), refresh: refreshMock }))
  vi.stubGlobal('usePortalSessionKey', (resource: string) => ref(`portal-tenant-a-${resource}`))
  vi.stubGlobal('useFetch', useFetchMock)
})
afterEach(() => {
  scopes.forEach(scope => scope.stop())
  scopes.length = 0
  vi.clearAllMocks()
})

function setup() {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => usePortalOpenRequestCount())!
}

describe('usePortalOpenRequestCount', () => {
  it('reads meta.total from a one-row open-request query keyed by session', () => {
    const state = setup()
    expect(state.count.value).toBe(7)
    expect(state.status.value).toBe('success')
    const [url, options] = useFetchMock.mock.calls[0] as [string, { query: unknown; key: { value: string } }]
    expect(url).toBe('/api/tenant/requests')
    expect(options.query).toEqual({ status: 'open', limit: 1, page: 1 })
    expect(options.key.value).toContain('open-request-count')
  })

  it('exposes refresh so pull-to-refresh can reload the count', async () => {
    const state = setup()
    await state.refresh()
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to 0 when meta is absent', () => {
    payload.value = { data: [] }
    expect(setup().count.value).toBe(0)
    payload.value = null
    expect(setup().count.value).toBe(0)
  })
})
