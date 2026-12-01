import type { TenantNotificationListItem, TenantNotificationListMeta } from '~/types/tenant-notifications'

export const PORTAL_RECENT_ACTIVITY_LIMIT = 3

type NotificationPage = { data: TenantNotificationListItem[]; meta: TenantNotificationListMeta }

/** Newest notifications for the home activity list; follows the shell's notification revision. */
export function usePortalRecentActivity() {
  const { revision } = usePortalNotifications()
  const { data, status, refresh } = useFetch<NotificationPage>('/api/tenant/notifications', {
    key: usePortalSessionKey('recent-activity'),
    query: { filter: 'all', page: 1, limit: PORTAL_RECENT_ACTIVITY_LIMIT },
  })
  // The first revision of a session only confirms what was just fetched.
  watch(revision, (next, previous) => {
    if (next !== null && previous !== null) void refresh()
  })
  const items = computed(() => data.value?.data ?? [])

  return { items, status, refresh }
}
