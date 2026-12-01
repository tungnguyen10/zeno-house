import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref, toValue } from 'vue'
import { usePortalRequests } from '~/composables/tenant-portal/usePortalRequests'
import { usePortalSessionKey } from '~/composables/tenant-portal/usePortalSessionKey'
import { usePwaWorkStatus } from '~/composables/usePwaWorkGuard'
import type { TenantSupportRequest } from '~/types/tenant-portal'
import type { TenantSupportRequestPage } from '~/types/tenant-support-requests'

const upload = vi.hoisted(() => vi.fn())
vi.mock('~/utils/upload', () => ({ uploadWithProgress: upload }))
const fetchApi = vi.fn()
const refreshPage = vi.fn(async () => {})
const session = ref({ id: 'tenant-a' })
const request: TenantSupportRequest = {
  id: 'request-1', tenantId: 'tenant-a', buildingId: 'building-1', contractId: 'contract-1',
  invoiceId: null, invoiceCode: null,
  title: 'Help', description: 'Details', status: 'new', attachmentSignedUrl: null, attachmentUnavailable: false,
  publicResponse: null, respondedAt: null, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
}
const emptyPage = (): TenantSupportRequestPage => ({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
const firstPage = ref<TenantSupportRequestPage>(emptyPage())
const resolvedFirstPage = ref<TenantSupportRequestPage>(emptyPage())
const useFetchMock = vi.fn((_url: string, options: { key: unknown }) => ({
  data: String(toValue(options.key)).endsWith(':resolved') ? resolvedFirstPage : firstPage,
  status: ref('success'),
  error: ref(null),
  refresh: refreshPage,
}))
let wrapper: VueWrapper | undefined

function setup() {
  let result!: ReturnType<typeof usePortalRequests>
  wrapper = mount(defineComponent({ setup() { result = usePortalRequests(); return () => h('div') } }))
  return result
}

beforeEach(() => {
  vi.clearAllMocks()
  session.value = { id: 'tenant-a' }
  firstPage.value = { data: [request], meta: { total: 21, page: 1, limit: 20, totalPages: 2 } }
  resolvedFirstPage.value = emptyPage()
  vi.stubGlobal('useSupabaseUser', () => session)
  vi.stubGlobal('usePortalSessionKey', usePortalSessionKey)
  vi.stubGlobal('useFetch', useFetchMock)
  vi.stubGlobal('apiFetch', fetchApi)
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined })

describe('tenant request pagination and session isolation', () => {
  it('keys private history by account and appends the next exact-count page', async () => {
    fetchApi.mockResolvedValue({ data: [{ ...request, id: 'request-21' }], meta: { total: 21, page: 2, limit: 20, totalPages: 2 } })
    const state = setup()
    expect(state.sessionKey.value).toBe('portal-tenant-a-requests')
    const keys = useFetchMock.mock.calls.map(([, options]) => toValue(options.key))
    expect(keys).toEqual(['portal-tenant-a-requests:open', 'portal-tenant-a-requests:resolved'])
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/requests', expect.objectContaining({ query: { status: 'open', page: 1, limit: 20 } }))
    expect(useFetchMock).toHaveBeenCalledWith('/api/tenant/requests', expect.objectContaining({ query: { status: 'resolved', page: 1, limit: 20 } }))
    expect(state.open.hasMore.value).toBe(true)
    await state.open.loadMore()
    expect(fetchApi).toHaveBeenCalledWith('/api/tenant/requests', { query: { status: 'open', page: 2, limit: 20 } })
    expect(state.open.items.value.map(row => row.id)).toEqual(['request-1', 'request-21'])
    expect(state.open.hasMore.value).toBe(false)
    await state.refresh()
    expect(state.open.items.value.map(row => row.id)).toEqual(['request-1'])
    expect(state.open.hasMore.value).toBe(true)
  })

  it('pages the resolved group independently and refreshes both lists together', async () => {
    const resolvedRequest = { ...request, id: 'resolved-1', status: 'resolved' as const }
    resolvedFirstPage.value = { data: [resolvedRequest], meta: { total: 21, page: 1, limit: 20, totalPages: 2 } }
    fetchApi.mockResolvedValue({ data: [{ ...resolvedRequest, id: 'resolved-21' }], meta: { total: 21, page: 2, limit: 20, totalPages: 2 } })
    const state = setup()
    expect(state.resolved.items.value.map(row => row.id)).toEqual(['resolved-1'])
    expect(state.open.items.value.map(row => row.id)).toEqual(['request-1'])
    await state.resolved.loadMore()
    expect(fetchApi).toHaveBeenCalledWith('/api/tenant/requests', { query: { status: 'resolved', page: 2, limit: 20 } })
    expect(state.resolved.items.value.map(row => row.id)).toEqual(['resolved-1', 'resolved-21'])
    expect(state.open.items.value.map(row => row.id)).toEqual(['request-1'])
    await state.refresh()
    expect(refreshPage).toHaveBeenCalledTimes(2)
    expect(state.resolved.items.value.map(row => row.id)).toEqual(['resolved-1'])
  })

  it('keeps previous history and permits a retry when an older page fails', async () => {
    fetchApi.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: [{ ...request, id: 'request-21' }] })
    const state = setup()
    await state.open.loadMore()
    expect(state.open.items.value).toEqual([request])
    expect(state.open.loadMoreError.value).toContain('Không tải được yêu cầu cũ')
    expect(state.open.hasMore.value).toBe(true)
    await state.open.loadMore()
    expect(state.open.items.value).toHaveLength(2)
    expect(state.open.loadMoreError.value).toBeNull()
  })

  it('ignores a pending history page after refresh or a session change', async () => {
    let finish!: (value: unknown) => void
    fetchApi.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const state = setup()
    const pending = state.open.loadMore()
    await state.refresh()
    finish({ data: [{ ...request, id: 'late-old-page' }] })
    await pending
    expect(state.open.items.value.map(row => row.id)).toEqual(['request-1'])
    const previousSession = state.open.loadMore()
    session.value = { id: 'tenant-b' }
    firstPage.value = emptyPage()
    finish({ data: [{ ...request, id: 'private-old-account' }] })
    await previousSession
    expect(state.open.items.value).toEqual([])
    expect(state.open.loadingMore.value).toBe(false)
  })

  it('re-keys both lists when the account changes', () => {
    setup()
    const [openOptions, resolvedOptions] = useFetchMock.mock.calls.map(([, options]) => options)
    session.value = { id: 'tenant-b' }
    expect(toValue(openOptions!.key)).toBe('portal-tenant-b-requests:open')
    expect(toValue(resolvedOptions!.key)).toBe('portal-tenant-b-requests:resolved')
  })

  it('does not return an old account detail after identity changes', async () => {
    let finish!: (value: unknown) => void
    fetchApi.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const state = setup()
    const pending = state.loadDetail('request-1')
    session.value = { id: 'tenant-b' }
    finish({ data: request })
    await expect(pending).resolves.toBeNull()
  })
})

describe('tenant request evidence submission', () => {
  it.each([false, true])('sends a stable invoice ID with JSON or evidence (attachment=%s)', async (withAttachment) => {
    const invoiceId = '10000000-0000-4000-8000-000000000001'
    fetchApi.mockResolvedValue({ data: request })
    upload.mockResolvedValue({ data: request })
    const state = setup()
    await expect(state.submit({ title: 'Check payment', description: 'Details', invoiceId,
      ...(withAttachment ? { attachment: new File(['proof'], 'proof.pdf', { type: 'application/pdf' }) } : {}),
    })).resolves.toBe(true)
    if (withAttachment) expect((upload.mock.calls[0]![1] as FormData).get('invoiceId')).toBe(invoiceId)
    else expect(fetchApi).toHaveBeenCalledWith('/api/tenant/requests', expect.objectContaining({ body: { title: 'Check payment', description: 'Details', invoiceId } }))
  })

  it('loads invoice context through the authenticated API and discards an old account result', async () => {
    let finish!: (value: unknown) => void
    fetchApi.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const state = setup()
    const pending = state.loadInvoiceContext('10000000-0000-4000-8000-000000000001')
    expect(fetchApi).toHaveBeenCalledWith('/api/tenant/requests/invoice-context', { query: { invoiceId: '10000000-0000-4000-8000-000000000001' } })
    session.value = { id: 'tenant-b' }
    finish({ data: { invoiceId: '10000000-0000-4000-8000-000000000001', invoiceCode: 'INV-A', buildingName: 'A', roomNumber: 'A101' } })
    await expect(pending).resolves.toBeNull()
  })

  it('uses measured progress, disables retries and prevents concurrent duplicate creates', async () => {
    let finish!: (value: unknown) => void
    upload.mockImplementation((_url, _form, options) => {
      options.onProgress(43)
      return new Promise(resolve => { finish = resolve })
    })
    const state = setup()
    const input = { title: 'Check evidence', description: 'Details', attachment: new File(['proof'], 'proof.pdf', { type: 'application/pdf' }) }
    const pending = state.submit(input)
    expect(state.progress.value).toBe(43)
    expect(state.submitting.value).toBe(true)
    await expect(state.submit(input)).resolves.toBe(false)
    expect(upload).toHaveBeenCalledTimes(1)
    expect(upload.mock.calls[0]![2]).toMatchObject({ retries: 0, signal: expect.any(AbortSignal), onProgress: expect.any(Function) })
    finish({ data: request })
    await expect(pending).resolves.toBe(true)
    expect(refreshPage).toHaveBeenCalledTimes(2)
    expect(state.submitting.value).toBe(false)
  })

  it('aborts the upload and suppresses old-session feedback and refresh', async () => {
    let finish!: (value: unknown) => void
    upload.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const state = setup()
    const pending = state.submit({ title: 'Private request', description: 'Details', attachment: new File(['proof'], 'proof.pdf', { type: 'application/pdf' }) })
    const signal = upload.mock.calls[0]![2].signal as AbortSignal
    session.value = { id: 'tenant-b' }
    expect(signal.aborted).toBe(true)
    expect(state.submitting.value).toBe(false)
    finish({ data: request })
    await expect(pending).resolves.toBe(false)
    expect(state.apiError.value).toBeNull()
    expect(refreshPage).not.toHaveBeenCalled()
  })

  it('cancels an in-flight evidence upload when leaving the page', async () => {
    let finish!: (value: unknown) => void
    upload.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const state = setup()
    const pending = state.submit({ title: 'Private request', description: 'Details', attachment: new File(['proof'], 'proof.pdf', { type: 'application/pdf' }) })
    const work = usePwaWorkStatus()
    expect(work.busy.value).toBe(true)
    const signal = upload.mock.calls[0]![2].signal as AbortSignal
    wrapper!.unmount()
    wrapper = undefined
    expect(signal.aborted).toBe(true)
    expect(work.busy.value).toBe(true)
    finish({ data: request })
    await expect(pending).resolves.toBe(false)
    expect(work.busy.value).toBe(false)
    await nextTick()
    expect(refreshPage).not.toHaveBeenCalled()
  })
})
