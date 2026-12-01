<script setup lang="ts">
import clsx from 'clsx'

const props = withDefaults(defineProps<{
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
  selected?: boolean
  interactive?: boolean
  disabled?: boolean
}>(), {
  tone: 'neutral',
  selected: false,
  interactive: false,
  disabled: false,
})

const emit = defineEmits<{
  (e: 'select'): void
}>()

const toneClass = computed(() => ({
  neutral: 'border-portal-border bg-portal-surface-muted text-portal-body',
  accent: 'border-portal-accent/30 bg-portal-accent-soft text-portal-accent',
  success: 'border-portal-positive/30 bg-portal-positive/10 text-portal-positive-ink',
  warning: 'border-portal-warning/30 bg-portal-warning/10 text-portal-warning-ink',
  danger: 'border-portal-danger/30 bg-portal-danger/10 text-portal-danger-ink',
}[props.tone]))

const chipClass = computed(() =>
  clsx(
    'inline-flex min-h-8 items-center justify-center rounded-full border px-3 py-1 text-xs font-semibold',
    toneClass.value,
    props.interactive && [
      'cursor-pointer transition-colors',
      '[transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)]',
      '[@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.98]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2',
      'motion-reduce:transition-none motion-reduce:active:scale-100',
    ],
    props.selected && 'border-portal-accent bg-portal-accent-soft text-portal-accent',
    props.disabled && 'cursor-not-allowed opacity-50',
  ),
)

function select() {
  if (!props.disabled) emit('select')
}
</script>

<template>
  <component
    :is="interactive ? 'button' : 'span'"
    :type="interactive ? 'button' : undefined"
    :disabled="interactive ? disabled : undefined"
    :aria-pressed="interactive ? selected : undefined"
    :class="chipClass"
    @click="select"
  >
    <slot />
  </component>
</template>
