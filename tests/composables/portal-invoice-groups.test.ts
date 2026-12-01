import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { usePortalInvoiceGroups } from '~/composables/tenant-portal/usePortalInvoiceGroups'

type Row = { id: string }
type Page = { data: Row[]; meta: { total: number; page: number; limit: number; totalPages: number } }

const pages = new Map<string, ReturnType<typeof ref<Page>>>()
const refreshMock = vi.fn(async () => {})
const useFetchMock = vi.fn((_url: string, options: { query: { scope: string } }) => ({
  data: pages.get(options.query.scope)!,
  status: ref('success'),
  error: ref(null),
  refresh: refreshMock,
}))
const scopes: ReturnType<typeof effectScope>[] = []

function page(ids: string[], total = ids.length): Page {
  return { data: ids.map(id => ({ id })), meta: { total, page: 1, limit: 100, totalPages: 1 } }
}

beforeEach(() => {
  pages.set('outstanding', ref(page(['inv-old', 'inv-new'])))
  pages.set('history', ref(page(['inv-new', 'inv-paid'], 30)))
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
  return scope.run(() => usePortalInvoiceGroups())!
}

describe('usePortalInvoiceGroups', () => {
  it('requests each scope with its own page size and session-scoped key', () => {
    setup()
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', expect.objectContaining({
      key: expect.anything(),
      query: { scope: 'outstanding', page: 1, page_size: 100 },
    }))
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/invoices', expect.objectContaining({
      query: { scope: 'history', page: 1, page_size: 20 },
    }))
    const keys = useFetchMock.mock.calls.map(call => (call[1] as unknown as { key: { value: string } }).key.value)
    expect(keys.some(value => value.includes('invoice-outstanding'))).toBe(true)
    expect(keys.some(value => value.includes('invoice-history'))).toBe(true)
  })

  it('exposes both groups and a de-duplicated loaded list with outstanding first', () => {
    const groups = setup()
    expect(groups.outstanding.items.value.map(row => row.id)).toEqual(['inv-old', 'inv-new'])
    expect(groups.history.items.value.map(row => row.id)).toEqual(['inv-new', 'inv-paid'])
    expect(groups.history.total.value).toBe(30)
    expect(groups.loaded.value.map(row => row.id)).toEqual(['inv-old', 'inv-new', 'inv-paid'])
  })

  it('refreshes both lists', async () => {
    const groups = setup()
    await groups.refresh()
    expect(refreshMock).toHaveBeenCalledTimes(2)
  })
})
