import type { RoomContext } from '~/types/rooms'
import { useResourceDetail } from '~/composables/useResourceDetail'

export function useRoomContext(identifier: MaybeRef<string>) {
  const detail = useResourceDetail<RoomContext>(() => `/api/rooms/${encodeURIComponent(toValue(identifier))}/context`)
  const resolved = computed(() => !detail.isLoading.value && !detail.error.value && detail.entity.value !== null)
  const activeContract = computed(() => resolved.value ? detail.entity.value?.activeContract ?? null : null)
  const canCheckIn = computed(() => resolved.value
    && detail.entity.value?.room.status === 'available'
    && activeContract.value === null)
  return { ...detail, resolved, activeContract, canCheckIn }
}
