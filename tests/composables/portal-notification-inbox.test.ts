import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { usePortalNotificationInbox } from '~/composables/tenant-portal/usePortalNotificationInbox'
import type { TenantNotificationListItem } from '~/types/tenant-notifications'

const sessionKey = ref('portal-a-notification-inbox')
const revision = ref<string | null>(null)
const unreadCount = ref(0)
const invalidate = vi.fn()
const fetchMock = vi.fn()
vi.stubGlobal('usePortalSessionKey', () => sessionKey)
vi.stubGlobal('usePortalNotifications', () => ({ unreadCount, revision, stale: ref(false), invalidate }))
vi.stubGlobal('$fetch', fetchMock)

function item(id: string, isRead = false): TenantNotificationListItem {
  return { id, kind: 'invoice.issued', title: 'Hóa đơn mới', createdAt: '2026-11-30T01:00:00Z', readAt: isRead ? '2026-11-30T02:00:00Z' : null, isRead }
}

function page(items: TenantNotificationListItem[], pageNumber = 1, totalPages = 1) {
  return { data: items, meta: { total: items.length * totalPages, page: pageNumber, limit: 20, totalPages } }
}

const wrappers: ReturnType<typeof mount>[] = []
afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount())
  wrappers.length = 0
  sessionKey.value = 'portal-a-notification-inbox'
  revision.value = null
  vi.clearAllMocks()
})

async function setup() {
  let inbox!: ReturnType<typeof usePortalNotificationInbox>
  wrappers.push(mount(defineComponent({ setup() { inbox = usePortalNotificationInbox(); return () => null } })))
  await flushPromises()
  return inbox
}

describe('portal notification inbox', () => {
  it('loads the newest page on entry and asks the shell coordinator for a fresh summary', async () => {
    fetchMock.mockResolvedValueOnce(page([item('n2'), item('n1', true)]))
    const inbox = await setup()
    expect(fetchMock).toHaveBeenCalledWith('/api/tenant/notifications', expect.objectContaining({
      query: { filter: 'all', page: 1, limit: 20 },
    }))
    expect(inbox.items.value.map(entry => entry.id)).toEqual(['n2', 'n1'])
    expect(inbox.status.value).toBe('success')
    expect(invalidate).toHaveBeenCalledOnce()
  })

  it('refreshes the open list when the revision changes even if the unread count is unchanged', async () => {
    revision.value = 'r1'
    unreadCount.value = 1
    fetchMock.mockResolvedValueOnce(page([item('n1')]))
      .mockResolvedValueOnce(page([item('n2'), item('n1', true)]))
    const inbox = await setup()
    expect(fetchMock).toHaveBeenCalledOnce()

    revision.value = 'r2'
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(inbox.items.value.map(entry => entry.id)).toEqual(['n2', 'n1'])
  })

  it('does not treat the first summary of a session as a list change', async () => {
    fetchMock.mockResolvedValue(page([item('n1')]))
    await setup()
    revision.value = 'r1'
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('switches filter, appends the next page and keeps the error inline when loading more fails', async () => {
    fetchMock.mockResolvedValueOnce(page([item('n1')]))
      .mockResolvedValueOnce(page([item('u3'), item('u2')], 1, 2))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(page([item('u1')], 2, 2))
    const inbox = await setup()

    await inbox.setFilter('unread')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/tenant/notifications', expect.objectContaining({
      query: { filter: 'unread', page: 1, limit: 20 },
    }))
    expect(inbox.hasMore.value).toBe(true)

    await inbox.loadMore()
    expect(inbox.loadMoreError.value).toBeTruthy()
    expect(inbox.items.value.map(entry => entry.id)).toEqual(['u3', 'u2'])

    await inbox.loadMore()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/tenant/notifications', expect.objectContaining({
      query: { filter: 'unread', page: 2, limit: 20 },
    }))
    expect(inbox.items.value.map(entry => entry.id)).toEqual(['u3', 'u2', 'u1'])
    expect(inbox.loadMoreError.value).toBeNull()
    expect(inbox.hasMore.value).toBe(false)
  })

  it('discards a list response that belongs to the previous account', async () => {
    let resolveA!: (value: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise(done => { resolveA = done }))
      .mockResolvedValueOnce(page([item('b1')]))
    let inbox!: ReturnType<typeof usePortalNotificationInbox>
    wrappers.push(mount(defineComponent({ setup() { inbox = usePortalNotificationInbox(); return () => null } })))
    sessionKey.value = 'portal-b-notification-inbox'
    await flushPromises()
    resolveA(page([item('a-private')]))
    await flushPromises()
    expect(inbox.items.value.map(entry => entry.id)).toEqual(['b1'])
  })

  it('marks every notification read through the server, then invalidates the summary', async () => {
    fetchMock.mockResolvedValueOnce(page([item('n2'), item('n1')]))
      .mockResolvedValueOnce({ data: { updatedCount: 2 } })
    const inbox = await setup()
    invalidate.mockClear()

    await expect(inbox.markAllRead()).resolves.toBe(true)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/tenant/notifications/read-all', expect.objectContaining({ method: 'POST' }))
    expect(inbox.items.value.every(entry => entry.isRead)).toBe(true)
    expect(invalidate).toHaveBeenCalledOnce()
    expect(inbox.markingAll.value).toBe(false)
  })

  it('keeps unread state and reports failure when mark-all fails', async () => {
    fetchMock.mockResolvedValueOnce(page([item('n1')]))
      .mockRejectedValueOnce(new Error('network'))
    const inbox = await setup()
    invalidate.mockClear()

    await expect(inbox.markAllRead()).resolves.toBe(false)
    expect(inbox.items.value[0]!.isRead).toBe(false)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('exposes a load error and recovers on retry', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(page([]))
    const inbox = await setup()
    expect(inbox.status.value).toBe('error')
    await inbox.refresh()
    expect(inbox.status.value).toBe('success')
    expect(inbox.items.value).toEqual([])
  })
})
