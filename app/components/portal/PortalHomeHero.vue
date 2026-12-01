<script setup lang="ts">
const props = defineProps<{
  greeting: string
  fullName: string | null | undefined
}>()

const name = computed(() => props.fullName?.trim() || 'Người thuê')
</script>

<template>
  <div class="flex items-center gap-3">
    <div class="min-w-0 flex-1">
      <p data-hero-greeting class="portal-type-body text-portal-body">{{ greeting }},</p>
      <p data-hero-name class="portal-type-title mt-0.5 truncate font-bold text-portal-title">{{ name }}</p>
    </div>
    <NuxtLink
      to="/portal/profile"
      aria-label="Tài khoản"
      data-hero-account
      class="flex size-12 shrink-0 items-center justify-center rounded-full bg-portal-accent-soft text-portal-accent transition-transform [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <IconUser class="size-6" aria-hidden="true" />
    </NuxtLink>
  </div>
</template>
