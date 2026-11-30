import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { usePortalNotificationDetail } from '~/composables/tenant-portal/usePortalNotificationDetail'
import type { TenantNotificationDetail } from '~/types/tenant-notifications'

const sessionKey = ref('portal-a-notification-n1')
const data = ref<{ data: TenantNotificationDetail } | null>(null)
const status = ref<'pending' | 'success' | 'error'>('pending')
const invalidate = vi.fn()
const fetchMock = vi.fn()
vi.stubGlobal('usePortalSessionKey', () => sessionKey)
vi.stubGlobal('useFetch', () => ({ data, status, error: ref(null), refresh: vi.fn() }))
vi.stubGlobal('usePortalRefreshOnReturn', vi.fn())
vi.stubGlobal('usePortalNotifications', () => ({ invalidate }))
vi.stubGlobal('$fetch', fetchMock)

function detail(overrides: Partial<TenantNotificationDetail> = {}): TenantNotificationDetail {
  return {
    id: 'n1',
    kind: 'invoice.issued',
    title: 'Hóa đơn mới',
    createdAt: '2026-11-30T01:00:00Z',
    readAt: null,
    isRead: false,
    invoiceAvailable: false,
    invoice: null,
    ...overrides,
  }
}

const wrappers: ReturnType<typeof mount>[] = []
afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount())
  wrappers.length = 0
  data.value = null
  status.value = 'pending'
  sessionKey.value = 'portal-a-notification-n1'
  vi.clearAllMocks()
})

function setup() {
  let result!: ReturnType<typeof usePortalNotificationDetail>
  wrappers.push(mount(defineComponent({ setup() { result = usePortalNotificationDetail('n1'); return () => null } })))
  return result
}

describe('portal notification detail', () => {
  it('marks read only after the detail loaded, once, then invalidates the shell summary', async () => {
    fetchMock.mockResolvedValue({ data: { ...detail(), isRead: true, readAt: '2026-11-30T03:00:00Z' } })
    const detailState = setup()
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()

    data.value = { data: detail() }
    status.value = 'success'
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/tenant/notifications/n1/read', expect.objectContaining({ method: 'POST' }))
    expect(detailState.notification.value?.isRead).toBe(true)
    expect(invalidate).toHaveBeenCalledOnce()

    data.value = { data: detail() }
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('does not call mark-read for an already read notification', async () => {
    setup()
    data.value = { data: detail({ isRead: true, readAt: '2026-11-30T02:00:00Z' }) }
    status.value = 'success'
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('ignores a mark-read response that settles after the account changed', async () => {
    let resolveRead!: (value: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise(done => { resolveRead = done }))
    const detailState = setup()
    data.value = { data: detail() }
    status.value = 'success'
    await flushPromises()
    sessionKey.value = 'portal-b-notification-n1'
    data.value = null
    resolveRead({ data: { ...detail(), isRead: true } })
    await flushPromises()
    expect(invalidate).not.toHaveBeenCalled()
    expect(detailState.notification.value).toBeNull()
  })

  it('retries mark-read on the next successful load after a failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: { ...detail(), isRead: true } })
    setup()
    data.value = { data: detail() }
    status.value = 'success'
    await flushPromises()
    expect(invalidate).not.toHaveBeenCalled()

    data.value = { data: detail() }
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(invalidate).toHaveBeenCalledOnce()
  })
})
