<script setup lang="ts">
import type { TenantManagementContact } from '~/types/tenant-portal'

defineProps<{ contact: TenantManagementContact | null }>()

const shortcutClass = 'flex min-h-11 items-center gap-3 rounded-2xl border border-portal-border bg-portal-surface px-4 py-3 text-portal-title shadow-[var(--portal-elevation-resting)] transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none'
</script>

<template>
  <section aria-labelledby="portal-shortcuts-heading" class="space-y-3">
    <h2 id="portal-shortcuts-heading" class="portal-type-heading text-portal-title">Lối tắt</h2>
    <div class="grid grid-cols-2 gap-3">
      <NuxtLink to="/portal/requests?compose=1" :class="shortcutClass">
        <IconAlertCircle class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
        <span class="min-w-0 portal-type-label">Báo sự cố</span>
      </NuxtLink>
      <a v-if="contact?.phone" :href="`tel:${contact.phone}`" :class="shortcutClass">
        <IconPhone class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
        <span class="min-w-0 portal-type-label">Gọi ban quản lý</span>
      </a>
      <a
        v-if="contact?.zalo"
        :href="`https://zalo.me/${contact.zalo}`"
        target="_blank"
        rel="noopener noreferrer"
        :class="shortcutClass"
      >
        <IconZalo class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
        <span class="min-w-0 portal-type-label">Nhắn Zalo</span>
      </a>
    </div>
  </section>
</template>
