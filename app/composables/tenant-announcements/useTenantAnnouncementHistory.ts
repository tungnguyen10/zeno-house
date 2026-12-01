import type { ApiSuccess } from '~/types/api'
import type { TenantAnnouncementListItem, TenantAnnouncementResult } from '~/types/tenant-announcements'
import { useResourceDetail } from '~/composables/useResourceDetail'

interface ListMeta extends Record<string, unknown> {
  total: number
  page: number
  limit: number
  totalPages: number
}

function announcementsPath(buildingId: string): string {
  return `/api/buildings/${encodeURIComponent(buildingId)}/announcements`
}

export function useTenantAnnouncementList(buildingId: MaybeRefOrGetter<string>, page: Ref<number>) {
  const { data, status, error, refresh } = useFetch<ApiSuccess<TenantAnnouncementListItem[], ListMeta>>(
    () => announcementsPath(toValue(buildingId)),
    { query: { page, limit: 20 }, watch: [page] },
  )

  const announcements = computed(() => data.value?.data ?? [])
  const total = computed(() => data.value?.meta?.total ?? 0)
  const totalPages = computed(() => data.value?.meta?.totalPages ?? 0)
  const isLoading = computed(() => status.value === 'idle' || status.value === 'pending')

  return { announcements, total, totalPages, status, isLoading, error, refresh }
}

export function useTenantAnnouncementResult(
  buildingId: MaybeRefOrGetter<string>,
  announcementId: MaybeRefOrGetter<string>,
) {
  const { entity, isLoading, error, refresh } = useResourceDetail<TenantAnnouncementResult>(
    () => `${announcementsPath(toValue(buildingId))}/${encodeURIComponent(toValue(announcementId))}`,
  )
  return { announcement: entity, isLoading, error, refresh }
}
