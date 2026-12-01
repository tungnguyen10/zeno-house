<script setup lang="ts">
import type { UiTabItem } from '~/components/ui/UiTabs.vue'
import type { TenantAnnouncementAudienceMode } from '~/types/tenant-announcements'
import {
  TENANT_ANNOUNCEMENT_BODY_MAX,
  TENANT_ANNOUNCEMENT_TITLE_MAX,
} from '~/utils/validators/tenant-announcements'

definePageMeta({ title: 'Tạo thông báo' })

const route = useRoute()
const id = route.params.id as string
const authStore = useAuthStore()
const toast = useToast()
const basePath = `/dashboard/buildings/${encodeURIComponent(id)}/announcements`

const { building } = useBuildingDetail(id)
const composer = useTenantAnnouncementComposer(id)
const {
  title,
  body,
  mode,
  roomIds,
  tenantIds,
  titleError,
  bodyError,
  residents,
  rooms,
  directoryStatus,
  directoryError,
  preview,
  previewStatus,
  previewError,
  previewCurrent,
  audienceSelected,
  audienceChanged,
  recipientCount,
  canPublish,
  publishing,
  publishError,
  dirty,
} = composer

const canCompose = computed(() => authStore.can('tenant_announcements.publish'))

const audienceTabs = computed<UiTabItem[]>(() => [
  { key: 'building', label: 'Toàn tòa nhà' },
  { key: 'rooms', label: 'Theo phòng', count: roomIds.value.length || undefined },
  { key: 'tenants', label: 'Người cụ thể', count: tenantIds.value.length || undefined },
])
const modeModel = computed({
  get: () => mode.value,
  set: (value: string) => { mode.value = value as TenantAnnouncementAudienceMode },
})

const residentQuery = ref('')
const filteredResidents = computed(() => {
  const query = residentQuery.value.trim().toLocaleLowerCase('vi')
  if (!query) return residents.value
  return residents.value.filter(resident =>
    resident.fullName.toLocaleLowerCase('vi').includes(query)
    || resident.roomNumber.toLocaleLowerCase('vi').includes(query))
})

function toggle(list: 'rooms' | 'tenants', value: string, checked: boolean) {
  const target = list === 'rooms' ? roomIds : tenantIds
  const next = new Set(target.value)
  if (checked) next.add(value)
  else next.delete(value)
  target.value = [...next]
}

const counts = computed(() => (previewCurrent.value ? preview.value?.counts ?? null : null))
const sendLabel = computed(() => (recipientCount.value > 0 ? `Gửi tới ${recipientCount.value} người` : 'Gửi thông báo'))
const confirmOpen = ref(false)

const { discardOpen, guardRouteLeave, keepEditing, discardChanges, allowNextLeave, onBeforeUnload } = usePortalUnsavedChanges(dirty)
onBeforeRouteLeave(guardRouteLeave)

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  if (canCompose.value) void composer.loadDirectory()
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

function requestSend() {
  composer.showErrors.value = true
  if (!canPublish.value) return
  confirmOpen.value = true
}

async function confirmSend() {
  const result = await composer.publish()
  confirmOpen.value = false
  if (!result) return
  toast.success(`Đã gửi thông báo tới ${result.inPortalCount} người.`)
  allowNextLeave()
  await navigateTo(`${basePath}/${result.announcementId}`)
}
</script>

<template>
  <div class="space-y-4">
    <UiPageHeader
      title="Tạo thông báo"
      :description="building ? `Gửi tới cư dân hiện tại của ${building.name}.` : undefined"
      :back-to="basePath"
      back-label="Thông báo"
    />

    <UiAlert v-if="!canCompose" severity="warning" title="Bạn không có quyền gửi thông báo">
      Liên hệ quản trị viên nếu bạn cần gửi thông báo cho người thuê của tòa này.
    </UiAlert>

    <form
      v-else
      class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      novalidate
      @submit.prevent="requestSend"
    >
      <div class="min-w-0 space-y-4">
        <UiSurfacePanel as="section" aria-labelledby="announcement-content-title">
          <h2 id="announcement-content-title" class="mb-3 text-sm font-semibold text-ui-primary">Nội dung</h2>
          <div class="space-y-3">
            <UiInput
              v-model="title"
              label="Tiêu đề"
              placeholder="Ví dụ: Tạm ngừng cấp nước sáng thứ Bảy"
              :error="titleError"
              :hint="`${title.length}/${TENANT_ANNOUNCEMENT_TITLE_MAX} ký tự`"
              :maxlength="TENANT_ANNOUNCEMENT_TITLE_MAX"
              required
            />
            <UiTextarea
              v-model="body"
              label="Nội dung"
              placeholder="Nêu rõ việc gì, khi nào và người thuê cần làm gì."
              :rows="7"
              :error="bodyError"
              :hint="`${body.length}/${TENANT_ANNOUNCEMENT_BODY_MAX} ký tự · Chỉ văn bản, không đính kèm tệp.`"
              :maxlength="TENANT_ANNOUNCEMENT_BODY_MAX"
              required
            />
            <p class="text-xs text-ui-muted">
              Sau khi gửi, nội dung không sửa được. Cần đính chính thì gửi một thông báo mới.
            </p>
          </div>
        </UiSurfacePanel>

        <UiSurfacePanel as="section" aria-labelledby="announcement-audience-title">
          <h2 id="announcement-audience-title" class="mb-3 text-sm font-semibold text-ui-primary">Người nhận</h2>
          <UiTabs v-model="modeModel" :tabs="audienceTabs" variant="segmented" />

          <div class="mt-3">
            <p v-if="mode === 'building'" class="text-sm text-ui-muted">
              Người đứng tên hợp đồng và người ở cùng đang cư trú hôm nay. Người đã chuyển đi hoặc chưa tới ngày vào ở sẽ không nhận.
            </p>

            <div v-else-if="directoryStatus === 'loading' && residents.length === 0" class="space-y-2" aria-busy="true">
              <UiSkeleton v-for="index in 3" :key="index" class="h-9 rounded-md" />
            </div>

            <UiAlert v-else-if="directoryStatus === 'error'" severity="danger">
              <div class="flex flex-wrap items-center gap-3">
                <span>{{ directoryError }}</span>
                <UiButton variant="secondary" size="sm" type="button" @click="composer.loadDirectory()">Tải lại</UiButton>
              </div>
            </UiAlert>

            <p v-else-if="residents.length === 0" class="text-sm text-ui-muted">
              Tòa nhà chưa có cư dân đang cư trú.
            </p>

            <fieldset v-else-if="mode === 'rooms'">
              <legend class="sr-only">Chọn phòng</legend>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
                <UiCheckbox
                  v-for="room in rooms"
                  :key="room.roomId"
                  :model-value="roomIds.includes(room.roomId)"
                  :label="`Phòng ${room.roomNumber}`"
                  :hint="`${room.residentCount} người`"
                  row-class="min-h-11 rounded-md border border-ui-border px-3 py-2 hover:border-ui-accent/40"
                  @update:model-value="toggle('rooms', room.roomId, $event)"
                />
              </div>
            </fieldset>

            <fieldset v-else class="space-y-2">
              <legend class="sr-only">Chọn người nhận</legend>
              <UiSearchInput
                v-model="residentQuery"
                placeholder="Tìm theo tên hoặc số phòng"
                aria-label="Tìm người nhận"
              />
              <ul class="max-h-80 divide-y divide-ui-border overflow-y-auto rounded-md border border-ui-border">
                <li v-for="resident in filteredResidents" :key="resident.tenantId" class="px-3 py-1">
                  <UiCheckbox
                    :model-value="tenantIds.includes(resident.tenantId)"
                    :label="resident.fullName"
                    :hint="resident.hasPortalAccount ? `Phòng ${resident.roomNumber}` : `Phòng ${resident.roomNumber} · Chưa có tài khoản, sẽ không nhận được`"
                    row-class="min-h-11 py-1"
                    @update:model-value="toggle('tenants', resident.tenantId, $event)"
                  />
                </li>
                <li v-if="filteredResidents.length === 0" class="px-3 py-3 text-sm text-ui-muted">
                  Không có cư dân khớp “{{ residentQuery }}”.
                </li>
              </ul>
            </fieldset>
          </div>
        </UiSurfacePanel>
      </div>

      <UiSurfacePanel as="section" class="lg:sticky lg:top-20" aria-labelledby="announcement-preview-title" aria-live="polite">
        <h2 id="announcement-preview-title" class="text-sm font-semibold text-ui-primary">Xem trước</h2>

        <div v-if="!audienceSelected" class="mt-3 text-sm text-ui-muted">
          {{ mode === 'rooms' ? 'Chọn ít nhất một phòng để xem số người nhận.' : 'Chọn ít nhất một người để xem số người nhận.' }}
        </div>

        <div v-else-if="previewStatus === 'loading' || (previewStatus === 'idle' && !counts)" class="mt-3 space-y-2" aria-busy="true">
          <UiSkeleton class="h-8 w-24 rounded-md" />
          <UiSkeleton class="h-4 w-full rounded" />
          <UiSkeleton class="h-4 w-3/4 rounded" />
        </div>

        <UiAlert v-else-if="previewStatus === 'error'" severity="danger" class="mt-3">
          <div class="space-y-2">
            <p>{{ previewError }}</p>
            <UiButton variant="secondary" size="sm" type="button" @click="composer.loadPreview()">Thử lại</UiButton>
          </div>
        </UiAlert>

        <template v-else-if="counts">
          <p class="mt-3 text-xl font-semibold text-ui-primary tabular-nums">
            {{ counts.inPortal }} <span class="text-sm font-normal text-ui-muted">người sẽ nhận</span>
          </p>
          <dl class="mt-3 space-y-2 text-sm">
            <div class="flex items-baseline justify-between gap-3">
              <dt class="text-ui-muted">Thấy trong hộp thông báo</dt>
              <dd class="font-medium text-ui-primary tabular-nums">{{ counts.inPortal }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-3">
              <dt class="text-ui-muted">Có thiết bị bật thông báo đẩy</dt>
              <dd class="font-medium text-ui-primary tabular-nums">{{ preview?.pushEnabled ? counts.withPush : '—' }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-3">
              <dt class="text-ui-muted">Chưa có tài khoản cổng người thuê</dt>
              <dd class="font-medium tabular-nums" :class="counts.withoutAccount > 0 ? 'text-status-warning' : 'text-ui-primary'">
                {{ counts.withoutAccount }}
              </dd>
            </div>
          </dl>
          <p v-if="!preview?.pushEnabled" class="mt-3 text-xs text-ui-muted">
            Tòa này chưa bật thông báo đẩy. Người nhận xem thông báo khi mở cổng người thuê.
          </p>
          <p v-if="counts.withoutAccount > 0" class="mt-2 text-xs text-ui-muted">
            Người chưa có tài khoản không nhận được thông báo này. Hãy báo trực tiếp nếu nội dung quan trọng.
          </p>
          <p v-if="counts.total > 0 && counts.inPortal === 0" class="mt-2 text-xs text-status-warning">
            Không ai trong phạm vi này có tài khoản cổng người thuê.
          </p>
          <p v-if="counts.total === 0" class="mt-2 text-xs text-status-warning">
            Không có cư dân đang cư trú trong phạm vi đã chọn.
          </p>
        </template>

        <UiAlert v-if="audienceChanged" severity="warning" class="mt-3" title="Danh sách người nhận vừa thay đổi">
          <div class="space-y-2">
            <p>Có người chuyển đến hoặc chuyển đi từ lúc bạn xem trước. Chưa có gì được gửi.</p>
            <UiButton variant="secondary" size="sm" type="button" @click="composer.reviewAudience()">Xem lại người nhận</UiButton>
          </div>
        </UiAlert>

        <UiAlert v-if="publishError" severity="danger" class="mt-3">{{ publishError }}</UiAlert>

        <UiButton
          type="submit"
          class="mt-4 w-full"
          :disabled="!previewCurrent || recipientCount === 0 || audienceChanged"
          :loading="publishing"
        >
          {{ sendLabel }}
        </UiButton>
      </UiSurfacePanel>
    </form>

    <UiModal :open="confirmOpen" title="Gửi thông báo này?" size="sm" @close="confirmOpen = false">
      <div class="space-y-2 text-sm">
        <p class="font-medium text-ui-primary [overflow-wrap:anywhere]">{{ title }}</p>
        <p class="text-ui-muted">
          {{ recipientCount }} người sẽ thấy thông báo trong cổng người thuê. Nội dung không sửa được sau khi gửi.
        </p>
      </div>
      <template #footer>
        <UiButton variant="secondary" :disabled="publishing" @click="confirmOpen = false">Quay lại sửa</UiButton>
        <UiButton :loading="publishing" @click="confirmSend">{{ sendLabel }}</UiButton>
      </template>
    </UiModal>

    <UiConfirmModal
      :open="discardOpen"
      title="Bỏ thông báo đang soạn?"
      message="Nội dung và người nhận bạn đã chọn sẽ mất. Thông báo chưa được gửi."
      confirm-label="Bỏ bản nháp"
      @confirm="discardChanges"
      @cancel="keepEditing"
    />
  </div>
</template>
