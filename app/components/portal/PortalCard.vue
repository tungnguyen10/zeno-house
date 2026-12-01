<script setup lang="ts">
import clsx from 'clsx'

const props = withDefaults(defineProps<{
  padded?: boolean
  interactive?: boolean
  /** Navigation target. Renders a real link (prefetch, open in new tab). */
  to?: string
}>(), {
  padded: true,
  interactive: false,
})

const pressable = computed(() => props.interactive || Boolean(props.to))

const cardClass = computed(() =>
  clsx(
    'rounded-2xl border border-portal-border bg-portal-surface shadow-[var(--portal-elevation-resting)]',
    props.padded && 'p-4',
    props.to && 'block',
    pressable.value && [
      'w-full cursor-pointer text-left transition-transform',
      '[transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)]',
      '[@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.99] active:bg-portal-surface-muted',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2',
      'motion-reduce:transition-none motion-reduce:active:scale-100',
    ],
  ),
)
</script>

<template>
  <NuxtLink v-if="to" :to="to" :class="cardClass">
    <slot />
  </NuxtLink>
  <component :is="interactive ? 'button' : 'div'" v-else :type="interactive ? 'button' : undefined" :class="cardClass">
    <slot />
  </component>
</template>
