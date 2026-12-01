<script setup lang="ts">
import type { TenantManagementContact } from '~/types/tenant-portal'

const props = withDefaults(defineProps<{ contact: TenantManagementContact | null; openRequests?: number }>(), { openRequests: 0 })

// Two shortcuts read as a row of buttons; with call/Zalo the labels need a stacked tile to fit 320px.
const stacked = computed(() => 2 + Number(Boolean(props.contact?.phone)) + Number(Boolean(props.contact?.zalo)) > 2)
const tileClass = computed(() => [
  'relative flex min-w-0 items-center justify-center rounded-2xl border border-portal-border bg-portal-surface text-portal-title shadow-[var(--portal-elevation-resting)] transition-[background-color,transform] [transition-duration:var(--portal-motion-micro)] [transition-timing-function:var(--portal-ease-out)] [@media(hover:hover)]:hover:bg-portal-surface-muted active:scale-[0.97] active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100',
  stacked.value ? 'min-h-16 flex-col gap-1.5 px-1.5 py-2.5 text-center' : 'min-h-12 gap-2 px-3',
])
const iconClass = 'size-5 shrink-0 text-portal-accent'
const labelClass = computed(() => stacked.value ? 'portal-type-caption font-medium leading-tight' : 'portal-type-label truncate')
</script>

<template>
  <section aria-labelledby="portal-shortcuts-heading" class="space-y-2">
    <h2 id="portal-shortcuts-heading" class="portal-type-heading px-1 text-portal-title">Hỗ trợ nhanh</h2>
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
