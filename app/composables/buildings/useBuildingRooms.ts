import type { MaybeRefOrGetter } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { Room } from '~/types/rooms'
import { ROOM_LIST_PAGE_SIZE } from '~/utils/constants/pagination'

/** Every room of a building that is not archived. Reads all pages: a map with missing rooms would mislead. */
export async function fetchBuildingRooms(buildingId: string): Promise<Room[]> {
  const rooms: Room[] = []
  for (let page = 1; ; page++) {
    const { data } = await apiFetch<ApiSuccess<Room[]>>('/api/rooms', {
      query: {
        building_id: buildingId,
        status: ['available', 'occupied', 'maintenance'],
        sort: 'room_number',
        order: 'asc',
        page,
        limit: ROOM_LIST_PAGE_SIZE,
      },
    })
    rooms.push(...data)
    if (data.length < ROOM_LIST_PAGE_SIZE) return rooms
  }
}

export function useBuildingRooms(buildingId: MaybeRefOrGetter<string | null>, enabled: boolean) {
  const { data, status, error, refresh: refetch } = useAsyncData(
    () => `building-rooms:${toValue(buildingId) ?? ''}`,
    async () => {
      const id = toValue(buildingId)
      return enabled && id ? await fetchBuildingRooms(id) : null
    },
    { lazy: true, server: false, immediate: enabled },
  )

  const rooms = computed<Room[]>(() => data.value ?? [])
  const state = computed<'loading' | 'error' | 'ready'>(() => {
    if (data.value && !error.value) return 'ready'
    if (status.value === 'error') return 'error'
    return 'loading'
  })

  async function refresh() {
    if (enabled) await refetch()
  }

  return { rooms, state, refresh }
}
