<script setup lang="ts">
import clsx from 'clsx'

const props = withDefaults(defineProps<{
  title: string
  description?: string
  tone?: 'default' | 'error'
  actionLabel?: string
}>(), {
  tone: 'default',
})

const emit = defineEmits<{
  (e: 'action'): void
}>()

const iconWrapperClass = computed(() =>
  clsx(
    'mb-4 flex h-14 w-14 items-center justify-center rounded-2xl',
    props.tone === 'error'
      ? 'bg-portal-danger/10 text-portal-danger-ink'
      : 'bg-portal-accent-soft text-portal-accent',
  ),
)
</script>

<template>
  <div
    class="flex flex-col items-center justify-center px-6 py-12 text-center"
    :data-tone="tone"
    :role="tone === 'error' ? 'alert' : undefined"
  >
    <div v-if="tone === 'error' || $slots.icon" data-icon :class="iconWrapperClass">
      <slot name="icon">
        <IconAlertCircle class="h-6 w-6" aria-hidden="true" />
      </slot>
    </div>
    <p class="portal-type-heading text-portal-title">{{ title }}</p>
    <p v-if="description" class="portal-type-body mt-1 max-w-xs text-portal-body">{{ description }}</p>
    <PortalButton
      v-if="actionLabel"
      variant="secondary"
      size="sm"
      class="mt-5"
      @click="emit('action')"
    >
      {{ actionLabel }}
    </PortalButton>
  </div>
</template>
