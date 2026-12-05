<script setup lang="ts">
withDefaults(defineProps<{
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  confirmVariant?: 'danger' | 'primary'
  loading?: boolean
}>(), {
  confirmLabel: 'Xoá',
  confirmVariant: 'danger',
  loading: false,
})

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()
</script>

<template>
  <UiModal :open="open" :title="title" @close="emit('cancel')">
    <slot>
      <p class="text-sm text-ui-muted">{{ message }}</p>
    </slot>
    <template #footer>
      <UiButton variant="secondary" @click="emit('cancel')">Huỷ</UiButton>
      <UiButton :variant="confirmVariant" :loading="loading" @click="emit('confirm')">
        {{ confirmLabel }}
      </UiButton>
    </template>
  </UiModal>
</template>
