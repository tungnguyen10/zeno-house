import type { ApiSuccess } from '~/types/api'
import type { TenantRoomMember } from '~/types/tenant-portal'

/** Current occupants of the signed-in tenant's room. */
export function usePortalRoomMembers() {
  const key = usePortalSessionKey('room-members')
  const { data, status, error, refresh } = useFetch<ApiSuccess<TenantRoomMember[]>>(
    '/api/tenant/room-members', { key, default: () => ({ data: [] }) },
  )
  const members = computed(() => data.value?.data ?? [])
  return { members, status, error, refresh }
}
