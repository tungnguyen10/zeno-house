<script setup lang="ts">
import type { ApiSuccess } from '~/types/api'
import type { Building } from '~/types/buildings'
import type { Room } from '~/types/rooms'
import type { InventoryItem } from '~/types/inventory'
import { buildingSettingsPath } from '~/utils/routes/operational'
import { roomStatusSchema } from '~/utils/validators/rooms'

const route = useRoute()
const authStore = useAuthStore()
const id = route.params.id as string

const preview = useQuickRoomPreview({ enabled: true })

const { data: buildingData } = await useFetch<ApiSuccess<Building>>(() => `/api/buildings/${encodeURIComponent(id)}`)
const building = computed(() => buildingData.value?.data ?? null)

const previewLimit = 200
const { data: roomsData, status: roomsStatus } = await useFetch<ApiSuccess<Room[]> & { meta?: { total?: number } }>(
  '/api/rooms',
  { query: { building_id: id, limit: previewLimit, status: roomStatusSchema.options } },
)
const roomsPreviewIncomplete = computed(() =>
  roomsStatus.value === 'error' || (roomsData.value?.meta?.total ?? 0) > previewLimit,
)

const { data: templateData } = await useFetch<ApiSuccess<InventoryItem[]>>(
  () => `/api/buildings/${encodeURIComponent(id)}/inventory-template`,
)
const templateCount = computed(() => templateData.value?.data?.length ?? 0)

const { submit, loading, apiError, duplicateRoomNumbers, hasPendingRequest, clearPendingRequest } = useRoomBatchCreate(
  computed(() => building.value?.id ?? id),
)
const resetPendingOpen = ref(false)
watch(duplicateRoomNumbers, value => preview.markServerDuplicates(value))
watchEffect(() => {
  // Recovery must allow resending rooms that may now exist because the first request committed.
  preview.existingRoomNumbers.value = hasPendingRequest.value
    ? []
    : (roomsData.value?.data ?? []).map(room => room.roomNumber)
})

const applyInventory = ref(false)
watch([templateCount, hasPendingRequest], ([count, pending]) => {
  if (count === 0 && !pending) applyInventory.value = false
})

const canCreate = computed(() => authStore.can('rooms.create'))
const roomPayload = computed(() => preview.toPayload())
const cannotSubmit = computed(() => !building.value || !!preview.generatorError.value
  || roomPayload.value.length === 0 || preview.duplicateRoomNumbers.value.length > 0)

async function onSubmit() {
  if (!canCreate.value || cannotSubmit.value) return
  await submit({ rooms: roomPayload.value, apply_inventory: applyInventory.value })
}
</script>

<template>
  <div>
    <UiPageHeader
      title="Thêm phòng hàng loạt"
      :description="building ? `Tạo thêm phòng cho ${building.name}` : 'Tạo thêm phòng theo dải tầng'"
      :back-to="building ? buildingSettingsPath(building) : '/dashboard/buildings'"
      back-label="Cài đặt tòa nhà"
    />

    <UiAlert v-if="!canCreate" severity="warning" class="mb-4">
      Bạn không có quyền tạo phòng cho tòa nhà này.
    </UiAlert>
    <UiAlert v-else-if="apiError" severity="danger" class="mb-4">{{ apiError }}</UiAlert>

    <div v-if="canCreate" class="space-y-5">
      <UiAlert v-if="!building" severity="warning">Không tải được thông tin tòa nhà.</UiAlert>
      <UiAlert v-if="hasPendingRequest && !loading" severity="warning">
        <p>Hãy gửi lại đúng danh sách phòng và tùy chọn nội thất ban đầu, hoặc kiểm tra danh sách phòng trước khi tạo mới.</p>
        <UiButton variant="secondary" size="sm" class="mt-2" @click="resetPendingOpen = true">Đã kiểm tra kết quả</UiButton>
      </UiAlert>
      <UiAlert v-else-if="roomsPreviewIncomplete" severity="info">
        Bản xem trước chỉ đối chiếu tối đa {{ previewLimit }} phòng. Hệ thống vẫn kiểm tra trùng khi tạo phòng.
      </UiAlert>
      <RoomBatchGenerator :preview="preview" />

      <div class="rounded-lg border border-ui-border p-3">
        <UiCheckbox
          v-model="applyInventory"
          :disabled="templateCount === 0 && !hasPendingRequest"
          :label="`Áp dụng nội thất mẫu (${templateCount} món)`"
        />
        <p v-if="templateCount === 0" class="mt-1 text-xs text-ui-muted">
          Tòa nhà chưa có nội thất mẫu.
          <NuxtLink v-if="building" :to="`${buildingSettingsPath(building)}#inventory-template`" class="text-ui-accent underline">
            Thiết lập nội thất mẫu
          </NuxtLink>
        </p>
      </div>

      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" @click="navigateTo(building ? buildingSettingsPath(building) : '/dashboard/buildings')">
          Hủy
        </UiButton>
        <UiButton
          :loading="loading"
          :disabled="cannotSubmit"
          @click="onSubmit"
        >
          {{ hasPendingRequest ? 'Thử lại yêu cầu' : `Tạo ${roomPayload.length} phòng` }}
        </UiButton>
      </div>
    </div>

    <UiConfirmModal
      :open="resetPendingOpen"
      title="Bắt đầu yêu cầu tạo phòng mới?"
      message="Chỉ tiếp tục sau khi đã kiểm tra danh sách phòng. Nếu yêu cầu trước đã thành công, hãy chọn các phòng vẫn cần tạo."
      confirm-label="Bắt đầu yêu cầu mới"
      @confirm="clearPendingRequest(); resetPendingOpen = false"
      @cancel="resetPendingOpen = false"
    />
  </div>
</template>
