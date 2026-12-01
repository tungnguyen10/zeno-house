<script setup lang="ts">
import type { TenantNotificationListItem } from '~/types/tenant-notifications'
import { portalActivityTime } from '~/utils/tenant-portal/activity'

const props = defineProps<{
  items: TenantNotificationListItem[]
  status: 'idle' | 'pending' | 'success' | 'error'
  openRequests: number
}>()
const emit = defineEmits<{ (e: 'retry'): void }>()

// Rows already shown stay visible through a background refresh or a failed one.
const loading = computed(() => props.status === 'pending' && !props.items.length)
const failed = computed(() => props.status === 'error' && !props.items.length)
const empty = computed(() => !loading.value && !failed.value && !props.items.length && props.openRequests === 0)

const rowClass = 'group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none'
const badgeClass = 'flex size-10 shrink-0 items-center justify-center rounded-full'
</script>

<template>
  <section aria-labelledby="portal-activity-heading" class="space-y-2">
    <div class="flex items-center justify-between gap-2 pl-1">
      <h2 id="portal-activity-heading" class="portal-type-heading text-portal-title">Hoạt động gần đây</h2>
      <NuxtLink
        to="/portal/notifications"
        class="portal-type-label -mr-1 inline-flex min-h-11 items-center gap-0.5 rounded-md px-1 text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
      >
        Xem tất cả<IconChevronRight class="size-4" aria-hidden="true" />
      </NuxtLink>
    </div>

    <PortalCard :padded="false" class="overflow-hidden">
      <div v-if="loading" role="status" aria-label="Đang tải hoạt động gần đây">
        <div v-for="n in 3" :key="n" class="flex items-center gap-3 border-b border-portal-border px-4 py-3 last:border-b-0">
          <PortalSkeleton class="size-10 shrink-0 rounded-full" />
          <div class="flex-1 space-y-2">
            <PortalSkeleton variant="line" class="w-3/4" />
            <PortalSkeleton variant="line" class="h-3 w-1/3" />
          </div>
        </div>
      </div>

      <div v-else-if="failed" data-activity-error class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p class="portal-type-body text-portal-body">Chưa tải được hoạt động gần đây.</p>
        <PortalButton variant="secondary" size="sm" @click="emit('retry')">Thử lại</PortalButton>
      </div>

      <p v-else-if="empty" data-activity-empty class="portal-type-body px-4 py-4 text-portal-body">
        Chưa có hoạt động nào. Hóa đơn mới và thông báo của quản lý sẽ hiện ở đây.
      </p>

      <ul v-else class="divide-y divide-portal-border">
        <li v-if="openRequests > 0">
          <NuxtLink to="/portal/requests" data-activity-row="requests" :class="rowClass">
            <span :class="badgeClass" class="bg-portal-accent-soft text-portal-accent" aria-hidden="true">
              <IconMessageCircle class="size-5" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="portal-type-body block font-semibold text-portal-title">{{ openRequests }} yêu cầu đang được xử lý</span>
              <span class="portal-type-caption mt-0.5 block text-portal-body">Theo dõi trong Hỗ trợ</span>
            </span>
            <IconChevronRight class="size-4 shrink-0 text-portal-muted" aria-hidden="true" />
          </NuxtLink>
        </li>
        <li v-for="entry in items" :key="entry.id">
          <NuxtLink
            :to="`/portal/notifications/${entry.id}`"
            data-activity-row="notification"
            :data-unread="String(!entry.isRead)"
            :class="rowClass"
          >
            <span
              :class="[badgeClass, entry.kind === 'invoice.issued' ? 'bg-portal-positive/10 text-portal-positive-ink' : 'bg-portal-warning/10 text-portal-warning-ink']"
              aria-hidden="true"
            >
              <IconReceipt v-if="entry.kind === 'invoice.issued'" class="size-5" />
              <IconBell v-else class="size-5" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="portal-type-body line-clamp-2 text-portal-title" :class="entry.isRead ? 'font-medium' : 'font-semibold'">{{ entry.title }}</span>
              <span class="portal-type-caption mt-0.5 block text-portal-body">{{ portalActivityTime(entry.createdAt) }}</span>
            </span>
            <span v-if="!entry.isRead" class="flex shrink-0 items-center">
              <span class="size-2 rounded-full bg-portal-accent" aria-hidden="true" />
              <span class="sr-only">Chưa đọc</span>
            </span>
            <IconChevronRight class="size-4 shrink-0 text-portal-muted" aria-hidden="true" />
          </NuxtLink>
        </li>
      </ul>
    </PortalCard>
  </section>
</template>
