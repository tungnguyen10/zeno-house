<script setup lang="ts">
const { unreadCount } = usePortalNotifications()
const route = useRoute()

const active = computed(() => route.path === '/portal/notifications' || route.path.startsWith('/portal/notifications/'))
const badge = computed(() => (unreadCount.value > 9 ? '9+' : String(unreadCount.value)))
const label = computed(() => (unreadCount.value > 0 ? `Thông báo, ${unreadCount.value} chưa đọc` : 'Thông báo'))
</script>

<template>
  <NuxtLink
    to="/portal/notifications"
    class="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[color:var(--portal-chrome-ink)] transition-colors [@media(hover:hover)]:hover:bg-[color:var(--portal-chrome-active)] active:bg-[color:var(--portal-chrome-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme motion-reduce:transition-none"
    :class="{ 'bg-[color:var(--portal-chrome-active)]': active }"
    :aria-label="label"
    :aria-current="active ? 'page' : undefined"
  >
    <IconBell class="h-5 w-5" aria-hidden="true" />
    <span
      v-if="unreadCount > 0"
      data-notification-badge
      aria-hidden="true"
      class="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-theme px-1 text-[11px] font-bold leading-none tabular-nums text-[color:var(--portal-bg)] ring-2 ring-[color:var(--portal-chrome)]"
    >{{ badge }}</span>
  </NuxtLink>
</template>
