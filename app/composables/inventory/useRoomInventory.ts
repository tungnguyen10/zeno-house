import type { ApiSuccess } from '~/types/api'
import type { InventoryItem } from '~/types/inventory'
import type { InventoryItemInput } from '~/utils/validators/inventory'
import type { InventoryApplyResult } from '~/composables/inventory/useInventoryTemplate'
import { getApiErrorMessage } from '~/utils/api-error'

export function useRoomInventory(
  roomIdentifier: MaybeRef<string>,
  options: { roomId: MaybeRef<string>; buildingId: MaybeRef<string>; initial?: InventoryItem[] },
) {
  const items = ref<InventoryItem[]>(options.initial ?? [])
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)

  async function save(next: InventoryItemInput[]): Promise<InventoryItem[]> {
    if (saving.value || loading.value) throw new Error('Đang cập nhật nội thất. Vui lòng chờ hoàn tất.')
    error.value = null
    saving.value = true
    try {
      const response = await apiFetch<ApiSuccess<InventoryItem[]>>(
        `/api/rooms/${encodeURIComponent(toValue(roomIdentifier))}/inventory`,
        { method: 'PUT', body: { items: next } },
      )
      items.value = response.data
      return response.data
    }
    catch (cause) {
      error.value = getApiErrorMessage(cause, 'Không thể lưu nội thất phòng. Vui lòng thử lại.')
      throw cause
    }
    finally {
      saving.value = false
    }
  }

  async function applyTemplate(): Promise<InventoryApplyResult> {
    if (saving.value || loading.value) throw new Error('Đang cập nhật nội thất. Vui lòng chờ hoàn tất.')
    error.value = null
    loading.value = true
    let applied = false
    try {
      const response = await apiFetch<ApiSuccess<InventoryApplyResult>>(
        `/api/buildings/${encodeURIComponent(toValue(options.buildingId))}/inventory-template/apply`,
        { method: 'POST', body: { room_ids: [toValue(options.roomId)], mode: 'merge' } },
      )
      applied = true
      const refreshed = await apiFetch<ApiSuccess<InventoryItem[]>>(
        `/api/rooms/${encodeURIComponent(toValue(roomIdentifier))}/inventory`,
      )
      items.value = refreshed.data
      return response.data
    }
    catch (cause) {
      error.value = applied
        ? 'Nội thất mẫu đã được áp dụng nhưng chưa tải lại được danh sách. Tải lại trang để kiểm tra trước khi sửa tiếp.'
        : getApiErrorMessage(cause, 'Chưa xác định được kết quả áp dụng nội thất mẫu. Kiểm tra lại danh sách trước khi thử lại.')
      throw cause
    }
    finally {
      loading.value = false
    }
  }

  return { items, loading, saving, error, save, applyTemplate }
}
