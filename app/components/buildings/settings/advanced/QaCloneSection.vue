<script setup lang="ts">
import { useBuildingQaClone } from '~/composables/buildings/useBuildingQaClone'
import { useBuildingSettingsSource } from '~/composables/buildings/useBuildingSettingsSource'
import { buildingPath } from '~/utils/routes/operational'

const source = useBuildingSettingsSource()
const building = source.building
const toast = useToast()

const qaClone = useBuildingQaClone(source.id, () => building.value?.name)
const { name, nameError, error, submitting } = qaClone
const dialogOpen = ref(false)

function openDialog() {
  qaClone.reset()
  dialogOpen.value = true
}

function closeDialog() {
  // The copy runs in one transaction; closing mid-request would hide its outcome.
  if (submitting.value) return
  dialogOpen.value = false
}

async function confirm() {
  const result = await qaClone.submit()
  if (!result) return
  dialogOpen.value = false
  toast.success(`Đã tạo bản sao QA “${result.building.name}”.`)
  await navigateTo(buildingPath(result.building))
}
</script>

<template>
  <UiSection
    title="Bản sao QA"
    description="Thử quy trình vận hành trên bản sao dùng người thuê giả. Kiểm tra người nhận thử trước khi gửi email hoặc thông báo."
  >
    <UiSurfacePanel density="compact">
      <dl class="grid gap-3 text-sm sm:grid-cols-2">
        <div class="min-w-0">
          <dt class="text-xs font-medium text-ui-muted">Được sao chép</dt>
          <dd class="mt-0.5 text-ui-primary">
            Cấu hình tòa, phòng và đồ đạc, hợp đồng, chỉ số điện nước, hóa đơn và thanh toán, phân công quản lý.
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-xs font-medium text-ui-muted">Không sao chép</dt>
          <dd class="mt-0.5 text-ui-primary">
            Tài khoản portal, danh tính và liên hệ bên cho thuê, tài khoản ngân hàng, ảnh QR/logo, giấy tờ và tài liệu hợp đồng, email và thông báo đã gửi, lịch sử thao tác.
          </dd>
        </div>
      </dl>
      <p class="mt-3 text-xs text-ui-muted">
        Người thuê trong bản sao là người thuê giả, không có số điện thoại hay email thật.
      </p>
      <div class="mt-3 flex justify-end">
        <UiButton size="sm" variant="secondary" data-test="qa-clone-open" @click="openDialog">
          Tạo bản sao QA
        </UiButton>
      </div>
    </UiSurfacePanel>
  </UiSection>

  <UiModal :open="dialogOpen" title="Tạo bản sao QA" @close="closeDialog">
    <form id="qa-clone-form" class="space-y-4" novalidate @submit.prevent="confirm">
      <UiInput
        v-model="name"
        label="Tên tòa QA"
        hint="Bắt buộc có chữ “QA”."
        :error="nameError ?? undefined"
        :disabled="submitting"
        required
        data-autofocus
      />
      <UiAlert severity="info" title="Người thuê là người giả">
        Mỗi người thuê được thay bằng “QA Người thuê 1”, “QA Người thuê 2”… với số điện thoại và email giả,
        không có CCCD hay ảnh giấy tờ. Tòa QA không tự gửi email hóa đơn và chưa bật thông báo. Muốn thử
        portal, hãy cấp tài khoản cho người thuê giả bằng email thử đã được cho phép. Thiết lập lại bên cho thuê
        và thông tin thanh toán bằng dữ liệu giả trước khi xuất tài liệu.
      </UiAlert>
      <UiAlert v-if="error" severity="danger">{{ error }}</UiAlert>
      <p v-if="submitting" class="text-xs text-ui-muted" aria-live="polite">
        Đang sao chép dữ liệu, có thể mất vài giây.
      </p>
    </form>
    <template #footer>
      <UiButton variant="secondary" :disabled="submitting" @click="closeDialog">Hủy</UiButton>
      <UiButton
        type="submit"
        form="qa-clone-form"
        :loading="submitting"
        data-test="qa-clone-submit"
        @click.prevent="confirm"
      >
        Tạo bản sao QA
      </UiButton>
    </template>
  </UiModal>
</template>
