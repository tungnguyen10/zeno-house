<script setup lang="ts">
import { useBuildingManagementContactForm } from '~/composables/buildings/useBuildingManagementContactForm'
import { useBuildingSettingsSource } from '~/composables/buildings/useBuildingSettingsSource'

const source = useBuildingSettingsSource()
const building = source.building
const authStore = useAuthStore()
const toast = useToast()
const canEdit = computed(() => authStore.can('building-management-contact.write'))

const form = useBuildingManagementContactForm(source.id)
const { phone, zalo, errors, apiError, saving } = form

watch(
  () => [building.value?.managementContactPhone ?? null, building.value?.managementContactZalo ?? null] as const,
  ([storedPhone, storedZalo]) => form.reset({ phone: storedPhone, zalo: storedZalo }),
  { immediate: true },
)

async function onSubmit() {
  const saved = await form.submit()
  if (!saved) return
  await source.refresh()
  toast.success('Đã lưu liên hệ ban quản lý.')
}
</script>

<template>
  <UiSection
    title="Liên hệ cho người thuê"
    description="Người thuê thấy số này ở mục Phòng và khi cần liên hệ ban quản lý trong ứng dụng. Dùng số của ban quản lý tòa nhà, không dùng số cá nhân."
  >
    <UiSurfacePanel density="compact">
      <form class="space-y-4" novalidate @submit.prevent="onSubmit">
        <UiAlert v-if="apiError" severity="danger">{{ apiError }}</UiAlert>
        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput
            v-model="phone"
            label="Số điện thoại"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            placeholder="0901 234 567"
            hint="Để trống nếu không muốn người thuê gọi trực tiếp."
            :error="errors.management_contact_phone"
            :disabled="!canEdit || saving"
          />
          <UiInput
            v-model="zalo"
            label="Zalo"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            placeholder="0901 234 567"
            hint="Số điện thoại đăng ký Zalo của ban quản lý."
            :error="errors.management_contact_zalo"
            :disabled="!canEdit || saving"
          />
        </div>
        <div v-if="canEdit" class="flex justify-end">
          <UiButton type="submit" size="sm" :loading="saving">Lưu liên hệ</UiButton>
        </div>
      </form>
    </UiSurfacePanel>
  </UiSection>
</template>
