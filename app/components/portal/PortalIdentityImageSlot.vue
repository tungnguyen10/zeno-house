<script setup lang="ts">
import { TENANT_DOCUMENT_MAX_BYTES, TENANT_IDENTITY_IMAGE_MIME_TYPES } from '~/utils/validators/tenant-portal'

const props = withDefaults(defineProps<{
  label: string
  signedUrl: string | null
  editable?: boolean
  uploading?: boolean
  progress?: number
}>(), {
  editable: true,
  uploading: false,
  progress: 0,
})

const emit = defineEmits<{
  (e: 'select', file: File): void
  (e: 'remove' | 'retry'): void
  (e: 'error', message: string): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)
const sideLabel = computed(() => props.label.toLocaleLowerCase('vi-VN'))
const imageAlt = computed(() => `Ảnh CCCD ${sideLabel.value}`)
const imageFailed = ref(false)
watch(() => props.signedUrl, () => { imageFailed.value = false })

function pick() {
  inputRef.value?.click()
}

function onChange(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  // Validate type/size before upload so errors surface immediately (D5/D10).
  if (!TENANT_IDENTITY_IMAGE_MIME_TYPES.includes(file.type as (typeof TENANT_IDENTITY_IMAGE_MIME_TYPES)[number])) {
    emit('error', 'Ảnh định danh phải là JPEG, PNG hoặc WebP.')
    return
  }
  if (file.size > TENANT_DOCUMENT_MAX_BYTES) {
    emit('error', 'Ảnh định danh không được vượt quá 5MB.')
    return
  }
  emit('select', file)
}
</script>

<template>
  <div class="space-y-1.5 sm:space-y-2">
    <p class="portal-type-label text-portal-title">{{ label }}</p>
    <div class="relative aspect-[3/2] overflow-hidden rounded-2xl border border-portal-border bg-portal-surface-muted">
      <a
        v-if="signedUrl && !imageFailed"
        :href="signedUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent"
        :aria-label="`Mở ảnh CCCD ${sideLabel} cỡ lớn`"
      >
        <img
          :src="signedUrl"
          :alt="imageAlt"
          class="h-full w-full object-contain"
          loading="lazy"
          @error="imageFailed = true"
        >
      </a>
      <div v-else-if="imageFailed" class="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
        <p class="portal-type-caption text-portal-body">Ảnh chưa tải được hoặc liên kết đã hết hạn.</p>
        <PortalButton variant="secondary" size="sm" @click="emit('retry')">Tải lại ảnh</PortalButton>
      </div>
      <button
        v-else-if="editable"
        type="button"
        class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 py-2 text-center text-portal-body transition-colors [@media(hover:hover)]:hover:bg-portal-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent sm:gap-2"
        @click="pick"
      >
        <IconPhoto class="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
        <span class="text-[11px] font-medium leading-4 sm:text-xs">Chụp hoặc chọn ảnh</span>
      </button>
      <div
        v-else
        class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 py-2 text-center text-portal-body sm:gap-2"
      >
        <IconPhoto class="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
        <span class="text-[11px] font-medium leading-4 sm:text-xs">Chưa có ảnh</span>
      </div>

      <div
        v-if="editable && uploading"
        class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-portal-surface/80"
      >
        <IconSpinner class="h-6 w-6 animate-spin text-portal-accent motion-reduce:animate-none" aria-hidden="true" />
        <span class="portal-type-caption font-medium text-portal-title">Đang tải {{ progress }}%</span>
        <progress class="portal-progress max-w-32" :value="progress" max="100">
          {{ progress }}%
        </progress>
      </div>
    </div>

    <div v-if="editable && signedUrl && !uploading" class="flex gap-2">
      <PortalButton variant="secondary" size="sm" class="flex-1" @click="pick">
        <IconRefresh class="h-4 w-4" aria-hidden="true" />
        Thay ảnh
      </PortalButton>
      <PortalButton variant="ghost" size="sm" @click="emit('remove')">
        <IconTrash class="h-4 w-4" aria-hidden="true" />
        Xóa
      </PortalButton>
    </div>

    <input
      v-if="editable"
      ref="inputRef"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      capture="environment"
      class="hidden"
      @change="onChange"
    >
  </div>
</template>
