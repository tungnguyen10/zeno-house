import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { usePortalPagedList } from '~/composables/tenant-portal/usePortalPagedList'

type Row = { id: string }
type Page = { data: Row[]; meta: { total: number; page: number; limit: number; totalPages: number } }

const key = ref('portal-a-list')
const firstPage = ref<Page>()
const refresh = vi.fn(async () => {})
const useFetchMock = vi.fn()
const apiFetchMock = vi.fn()
const scopes: ReturnType<typeof effectScope>[] = []

function page(ids: string[], pageNumber: number, total: number, totalPages: number): Page {
  return { data: ids.map(id => ({ id })), meta: { total, page: pageNumber, limit: 2, totalPages } }
}

function setup(extra: { pageSizeParam?: 'page_size' | 'limit' } = {}) {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => usePortalPagedList<Row>({
    key: () => key.value,
    url: '/api/tenant/invoices',
    query: { scope: 'history' },
    pageSize: 2,
    errorMessage: 'Cannot load more.',
    ...extra,
  }))!
}

beforeEach(() => {
  key.value = 'portal-a-list'
  firstPage.value = page(['a', 'b'], 1, 5, 3)
  useFetchMock.mockImplementation(() => ({ data: firstPage, status: ref('success'), error: ref(null), refresh }))
  vi.stubGlobal('useFetch', useFetchMock)
  vi.stubGlobal('apiFetch', apiFetchMock)
})
afterEach(() => {
  scopes.forEach(scope => scope.stop())
  scopes.length = 0
  vi.clearAllMocks()
})

describe('usePortalPagedList', () => {
  it('populates items and total from page one with the page-size param', () => {
    const list = setup()
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b'])
    expect(list.total.value).toBe(5)
    expect(list.hasMore.value).toBe(true)
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', expect.objectContaining({
      query: { scope: 'history', page: 1, page_size: 2 },
    }))
  })

  it('uses the configured page-size param name', async () => {
    const list = setup({ pageSizeParam: 'limit' })
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', expect.objectContaining({
      query: { scope: 'history', page: 1, limit: 2 },
    }))
    apiFetchMock.mockResolvedValue(page(['c'], 2, 5, 3))
    await list.loadMore()
    expect(apiFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', { query: { scope: 'history', page: 2, limit: 2 } })
  })

  it('appends page two, de-duplicates by id and clears hasMore on the last page', async () => {
    const list = setup()
    apiFetchMock.mockResolvedValueOnce(page(['b', 'c'], 2, 5, 3))
    await list.loadMore()
    expect(apiFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', { query: { scope: 'history', page: 2, page_size: 2 } })
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b', 'c'])
    expect(list.hasMore.value).toBe(true)
    apiFetchMock.mockResolvedValueOnce(page(['d', 'e'], 3, 5, 3))
    await list.loadMore()
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(list.hasMore.value).toBe(false)
    await list.loadMore()
    expect(apiFetchMock).toHaveBeenCalledTimes(2)
  })

  it('resets appended pages on refresh', async () => {
    const list = setup()
    apiFetchMock.mockResolvedValueOnce(page(['c', 'd'], 2, 5, 3))
    await list.loadMore()
    expect(list.items.value).toHaveLength(4)
    await list.refresh()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b'])
    expect(list.hasMore.value).toBe(true)
  })

  it('discards a response that resolves after refresh', async () => {
    let resolvePage!: (value: Page) => void
    apiFetchMock.mockReturnValueOnce(new Promise<Page>(done => { resolvePage = done }))
    const list = setup()
    const pending = list.loadMore()
    expect(list.loadingMore.value).toBe(true)
    await list.refresh()
    resolvePage(page(['late'], 2, 5, 3))
    await pending
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b'])
    expect(list.loadingMore.value).toBe(false)
    expect(list.hasMore.value).toBe(true)
  })

  it('discards a response that resolves after the session key changed', async () => {
    let resolvePage!: (value: Page) => void
    apiFetchMock.mockReturnValueOnce(new Promise<Page>(done => { resolvePage = done }))
    const list = setup()
    const pending = list.loadMore()
    key.value = 'portal-b-list'
    firstPage.value = page(['b-first'], 1, 1, 1)
    resolvePage(page(['a-private'], 2, 5, 3))
    await pending
    expect(list.items.value.map(row => row.id)).toEqual(['b-first'])
    expect(list.loadMoreError.value).toBeNull()
  })

  it('sets loadMoreError to the supplied message when a later page fails and allows retry', async () => {
    const list = setup()
    apiFetchMock.mockRejectedValueOnce(new Error('offline'))
    await list.loadMore()
    expect(list.loadMoreError.value).toBe('Cannot load more.')
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b'])
    expect(list.loadingMore.value).toBe(false)
    apiFetchMock.mockResolvedValueOnce(page(['c', 'd'], 2, 5, 3))
    await list.loadMore()
    expect(list.loadMoreError.value).toBeNull()
    expect(list.items.value.map(row => row.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
