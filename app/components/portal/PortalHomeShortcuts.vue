<script setup lang="ts">
import type { TenantManagementContact } from '~/types/tenant-portal'

withDefaults(defineProps<{ contact: TenantManagementContact | null; openRequests?: number }>(), { openRequests: 0 })

const tileClass = 'relative flex min-h-[5.5rem] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-portal-border bg-portal-surface px-1.5 py-3 text-center text-portal-title shadow-[var(--portal-elevation-resting)] transition-[background-color,transform] [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] [@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.97] active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100'
const iconClass = 'size-6 shrink-0 text-portal-accent'
const labelClass = 'portal-type-caption font-medium leading-tight'
</script>

<template>
  <section aria-labelledby="portal-shortcuts-heading" class="space-y-3">
    <h2 id="portal-shortcuts-heading" class="portal-type-heading text-portal-title">Hỗ trợ nhanh</h2>
    <!-- Tiles share the row equally, so two published channels never leave a half-empty grid. -->
    <div class="grid auto-cols-fr grid-flow-col gap-2">
      <NuxtLink to="/portal/requests?compose=1" :class="tileClass">
        <IconAlertCircle :class="iconClass" aria-hidden="true" />
        <span :class="labelClass">Báo sự cố</span>
      </NuxtLink>
      <NuxtLink to="/portal/requests" data-shortcut-requests :class="tileClass">
        <IconMessageCircle :class="iconClass" aria-hidden="true" />
        <span :class="labelClass">Yêu cầu của tôi</span>
        <span
          v-if="openRequests > 0"
          data-open-requests
          class="portal-money absolute right-1.5 top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-portal-accent px-1.5 text-[0.6875rem] font-bold leading-none text-portal-canvas"
        >{{ openRequests }}<span class="sr-only"> đang xử lý</span></span>
      </NuxtLink>
      <a v-if="contact?.phone" :href="`tel:${contact.phone}`" :class="tileClass">
        <IconPhone :class="iconClass" aria-hidden="true" />
        <span :class="labelClass">Gọi ban quản lý</span>
      </a>
      <a
        v-if="contact?.zalo"
        :href="`https://zalo.me/${contact.zalo}`"
        target="_blank"
        rel="noopener noreferrer"
        :class="tileClass"
      >
        <IconZalo :class="iconClass" aria-hidden="true" />
        <span :class="labelClass">Nhắn Zalo</span>
      </a>
    </div>
  </section>
</template>
