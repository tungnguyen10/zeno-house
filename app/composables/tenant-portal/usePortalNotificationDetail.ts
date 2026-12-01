import type { ApiSuccess } from '~/types/api'
import type { TenantNotificationDetail, TenantNotificationListItem } from '~/types/tenant-notifications'

/**
 * One notification for the signed-in tenant. It is marked read only after the
 * detail loaded successfully, never from the inbox list.
 */
export function usePortalNotificationDetail(id: MaybeRefOrGetter<string>) {
  const notifications = usePortalNotifications()
  const key = usePortalSessionKey(() => `notification-${toValue(id)}`)
  const { data, status, error, refresh } = useFetch<ApiSuccess<TenantNotificationDetail>>(
    () => `/api/tenant/notifications/${toValue(id)}`,
    { key, watch: [() => toValue(id)] },
  )

  usePortalRefreshOnReturn(refresh, usePortalSessionKey('notification-return'))

  const notification = computed(() => data.value?.data ?? null)
  const marking = new Set<string>()
  let disposed = false

  async function markRead(current: TenantNotificationDetail, actor: string) {
    if (marking.has(actor)) return
    marking.add(actor)
    try {
      const response = await apiFetch<ApiSuccess<TenantNotificationListItem>>(
        `/api/tenant/notifications/${current.id}/read`,
        { method: 'POST' },
      )
      if (disposed || actor !== key.value) return
      if (data.value?.data.id === current.id) {
        data.value = { ...data.value, data: { ...data.value.data, isRead: true, readAt: response.data.readAt } }
      }
      notifications.invalidate()
    }
    catch {
      // Stay unread; the next successful load (refresh, return to the app) retries.
      marking.delete(actor)
    }
  }

  watch(notification, (current) => {
    if (import.meta.server || disposed || !current || current.isRead) return
    if (current.id !== toValue(id)) return
    void markRead(current, key.value)
  }, { immediate: true })

  onBeforeUnmount(() => { disposed = true })

  return { notification, status, error, refresh }
}
