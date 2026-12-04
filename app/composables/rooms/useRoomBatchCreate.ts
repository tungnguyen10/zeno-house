import type { ApiSuccess } from '~/types/api'
import type { Room } from '~/types/rooms'
import type { QuickRoomInput } from '~/utils/validators/buildings'
import { roomBatchCreateSchema } from '~/utils/validators/inventory'
import { roomsListPath } from '~/utils/routes/context'
import { getApiErrorDetails, getApiErrorMessage } from '~/utils/api-error'
import { sortSetupRooms, unknownSetupOutcome, useSetupOperation } from '~/composables/operations/useSetupOperation'

export function useRoomBatchCreate(buildingIdentifier: MaybeRef<string>) {
  const operation = useSetupOperation(() => `room-batch:${encodeURIComponent(toValue(buildingIdentifier))}`)
  const loading = ref(false)
  const apiError = ref<string | null>(null)
  const duplicateRoomNumbers = ref<string[]>([])

  async function submit(input: { rooms: QuickRoomInput[]; apply_inventory: boolean }): Promise<boolean> {
    if (loading.value) return false
    apiError.value = null
    duplicateRoomNumbers.value = []
    const result = roomBatchCreateSchema.safeParse({ ...input, request_id: crypto.randomUUID() })
    if (!result.success) {
      apiError.value = result.error.issues[0]?.message ?? 'Danh sách phòng không hợp lệ.'
      return false
    }

    loading.value = true
    const id = encodeURIComponent(toValue(buildingIdentifier))
    try {
      const normalized = { rooms: sortSetupRooms(result.data.rooms), apply_inventory: result.data.apply_inventory }
      const request = await operation.begin(normalized)
      if ('error' in request) {
        apiError.value = request.error
        return false
      }
      try {
        await apiFetch<ApiSuccess<Room[]>>(`/api/buildings/${id}/rooms/batch`, {
          method: 'POST',
          body: { ...normalized, request_id: request.id },
        })
      }
      catch (cause) {
        const details = getApiErrorDetails<{ reason?: string; duplicate_room_numbers?: string[] }>(cause)
        if (request.rejectedBeforeSave(cause) || details?.reason === 'BUILDING_SETUP_REQUEST_CONFLICT') {
          duplicateRoomNumbers.value = details?.duplicate_room_numbers ?? []
          apiError.value = getApiErrorMessage(cause, 'Không thể tạo phòng. Vui lòng kiểm tra và thử lại.')
        }
        else {
          apiError.value = unknownSetupOutcome
        }
        return false
      }
      request.complete()
      clearNuxtData()
      await navigateTo(roomsListPath({ buildingId: id }))
      return true
    }
    finally {
      loading.value = false
    }
  }

  return {
    submit,
    loading,
    apiError,
    duplicateRoomNumbers,
    hasPendingRequest: operation.hasPendingRequest,
    clearPendingRequest() {
      if (!loading.value && operation.clearPendingRequest()) apiError.value = null
    },
  }
}
