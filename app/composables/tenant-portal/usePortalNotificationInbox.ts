import type {
  TenantNotificationFilter,
  TenantNotificationListItem,
  TenantNotificationListMeta,
  TenantNotificationMarkAllReadResult,
} from '~/types/tenant-notifications'
import type { ApiSuccess } from '~/types/api'
import { getApiErrorMessage } from '~/utils/api-error'

export const PORTAL_NOTIFICATION_PAGE_SIZE = 20

type NotificationPage = { data: TenantNotificationListItem[]; meta: TenantNotificationListMeta }

/** Inbox list for `/portal/notifications`; the unread badge stays with the shell coordinator. */
export function usePortalNotificationInbox() {
  const notifications = usePortalNotifications()
  const sessionKey = usePortalSessionKey('notification-inbox')
  const filter = ref<TenantNotificationFilter>('all')
  const items = ref<TenantNotificationListItem[]>([])
  const meta = ref<TenantNotificationListMeta | null>(null)
  const status = ref<'pending' | 'success' | 'error'>('pending')
  const error = ref<string | null>(null)
  const loadingMore = ref(false)
  const loadMoreError = ref<string | null>(null)
  const markingAll = ref(false)
  let listVersion = 0
  let disposed = false

  const hasMore = computed(() => meta.value !== null && meta.value.page < meta.value.totalPages)

  function fetchPage(page: number) {
    return apiFetch<NotificationPage>('/api/tenant/notifications', {
      query: { filter: filter.value, page, limit: PORTAL_NOTIFICATION_PAGE_SIZE },
    })
  }

  /** Reload the first page. Rows stay visible during a background refresh. */
  async function refresh(): Promise<void> {
    const version = ++listVersion
    const actor = sessionKey.value
    const isCurrent = () => !disposed && version === listVersion && actor === sessionKey.value
    loadingMore.value = false
    loadMoreError.value = null
    status.value = 'pending'
    error.value = null
    try {
      const response = await fetchPage(1)
      if (!isCurrent()) return
      items.value = response.data
      meta.value = response.meta
      status.value = 'success'
    }
    catch (cause) {
      if (!isCurrent()) return
      error.value = getApiErrorMessage(cause, 'Không tải được thông báo.')
      status.value = 'error'
    }
  }

  async function loadMore(): Promise<void> {
    if (!hasMore.value || loadingMore.value || !meta.value) return
    const version = listVersion
    const actor = sessionKey.value
    const isCurrent = () => !disposed && version === listVersion && actor === sessionKey.value
    const nextPage = meta.value.page + 1
    loadingMore.value = true
    loadMoreError.value = null
    try {
      const response = await fetchPage(nextPage)
      if (!isCurrent()) return
      const known = new Set(items.value.map(entry => entry.id))
      items.value = [...items.value, ...response.data.filter(entry => !known.has(entry.id))]
      meta.value = response.meta
    }
    catch (cause) {
      if (isCurrent()) loadMoreError.value = getApiErrorMessage(cause, 'Không tải thêm được thông báo.')
    }
    finally {
      if (isCurrent()) loadingMore.value = false
    }
  }

  async function setFilter(next: TenantNotificationFilter): Promise<void> {
    if (filter.value === next && status.value !== 'error') return
    filter.value = next
    items.value = []
    meta.value = null
    await refresh()
  }

  /** Returns whether the server confirmed; read state is never changed before that. */
  async function markAllRead(): Promise<boolean> {
    if (markingAll.value) return false
    const actor = sessionKey.value
    const isCurrent = () => !disposed && actor === sessionKey.value
    markingAll.value = true
    try {
      await apiFetch<ApiSuccess<TenantNotificationMarkAllReadResult>>('/api/tenant/notifications/read-all', { method: 'POST' })
      if (!isCurrent()) return false
      const readAt = new Date().toISOString()
      items.value = items.value.map(entry => entry.isRead ? entry : { ...entry, isRead: true, readAt })
      notifications.invalidate()
      return true
    }
    catch {
      return false
    }
    finally {
      if (isCurrent()) markingAll.value = false
    }
  }

  watch(sessionKey, () => {
    markingAll.value = false
    items.value = []
    meta.value = null
    void refresh()
  }, { flush: 'sync' })

  // Revision covers changes that keep the count (one new, one read). `null` marks a
  // new session's first summary, which the session reload above already covers.
  watch(() => notifications.revision.value, (next, previous) => {
    if (previous !== null && next !== null && next !== previous) void refresh()
  })

  onMounted(() => {
    void refresh()
    notifications.invalidate()
  })
  onBeforeUnmount(() => { disposed = true })

  return {
    filter: readonly(filter),
    items,
    status,
    error,
    hasMore,
    loadingMore,
    loadMoreError,
    markingAll,
    refresh,
    loadMore,
    setFilter,
    markAllRead,
  }
}
