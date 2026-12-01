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
    class="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-portal-title transition-colors [@media(hover:hover)]:hover:bg-portal-accent-soft active:bg-portal-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent motion-reduce:transition-none"
    :class="{ 'bg-portal-accent-soft': active }"
    :aria-label="label"
    :aria-current="active ? 'page' : undefined"
  >
    <IconBell class="h-5 w-5" aria-hidden="true" />
    <span
      v-if="unreadCount > 0"
      data-notification-badge
      aria-hidden="true"
      class="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-portal-accent px-1 text-[11px] font-bold leading-none tabular-nums text-portal-surface ring-2 ring-portal-surface"
    >{{ badge }}</span>
  </NuxtLink>
</template>
