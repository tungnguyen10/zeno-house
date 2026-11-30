<script setup lang="ts">
import type { TenantNotificationFilter } from '~/types/tenant-notifications'
import { formatTimeHHmm, formatViDate } from '~/utils/format/time'
import { portalToday } from '~/utils/tenant-portal/invoice-state'

definePageMeta({
  layout: 'tenant',
  pageTransition: { name: 'portal-push', mode: 'out-in' },
})

const { setChrome } = usePortalChrome()
setChrome({ title: 'Thông báo', back: null })

const {
  filter,
  items,
  status,
  error,
  hasMore,
  loadingMore,
  loadMoreError,
  markingAll,
  refresh,
  loadMore,
  setFilter,
  markAllRead,
} = usePortalNotificationInbox()
const { unreadCount, invalidate } = usePortalNotifications()
const { online } = usePortalConnection()
const toast = usePortalToast()

const filters: { value: TenantNotificationFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unread', label: 'Chưa đọc' },
]

const hasUnread = computed(() => unreadCount.value > 0 || items.value.some(entry => !entry.isRead))
const summary = computed(() => (unreadCount.value > 0
  ? `${unreadCount.value} thông báo chưa đọc`
  : 'Không có thông báo chưa đọc'))

// Day groups follow the Vietnam calendar, the same clock the timestamps use.
const groups = computed(() => {
  const today = portalToday()
  const todayItems = items.value.filter(entry => portalToday(new Date(entry.createdAt)) === today)
  const earlierItems = items.value.filter(entry => portalToday(new Date(entry.createdAt)) !== today)
  return [
    { key: 'today', label: 'Hôm nay', entries: todayItems },
    { key: 'earlier', label: 'Trước đó', entries: earlierItems },
  ].filter(group => group.entries.length)
})

function receivedAt(value: string): string {
  return `${formatTimeHHmm(value)} · ${formatViDate(value)}`
}

/** Explicit user refresh also re-checks the badge; the list never waits on it. */
async function reload() {
  invalidate()
  await refresh()
  return status.value !== 'error'
}

async function onMarkAllRead() {
  if (await markAllRead()) toast.success('Đã đánh dấu tất cả thông báo là đã đọc.')
  else toast.error('Chưa đánh dấu được. Vui lòng thử lại khi có kết nối.')
}
</script>

<template>
  <PortalPullToRefresh :on-refresh="reload">
    <div class="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 lg:px-8 lg:py-8">
      <header class="space-y-3">
        <div class="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 class="portal-type-heading min-w-0 text-portal-title" aria-live="polite">{{ summary }}</h2>
          <PortalButton
            v-if="items.length"
            variant="ghost"
            size="sm"
            class="-mr-3"
            :loading="markingAll"
            :disabled="!hasUnread"
            @click="onMarkAllRead"
          >
            <IconCheckCircle class="size-4" aria-hidden="true" />Đánh dấu tất cả đã đọc
          </PortalButton>
        </div>
        <div class="flex gap-2" role="group" aria-label="Lọc thông báo">
          <PortalChip
            v-for="option in filters"
            :key="option.value"
            interactive
            :selected="filter === option.value"
            @select="setFilter(option.value)"
          >
            {{ option.label }}
          </PortalChip>
        </div>
      </header>

      <!-- Loading -->
      <PortalCard v-if="status === 'pending' && !items.length" :padded="false" class="overflow-hidden" role="status" aria-label="Đang tải thông báo">
        <div v-for="n in 4" :key="n" class="flex items-center gap-3 border-b border-portal-border p-4 last:border-b-0">
          <PortalSkeleton class="size-10 shrink-0 rounded-xl" />
          <div class="flex-1 space-y-2">
            <PortalSkeleton variant="line" class="w-1/3" />
            <PortalSkeleton variant="line" class="h-3 w-1/2" />
          </div>
        </div>
      </PortalCard>

      <!-- Error without rows -->
      <PortalEmptyState
        v-else-if="status === 'error' && !items.length"
        tone="error"
        :title="online ? 'Không tải được thông báo' : 'Đang ngoại tuyến'"
        :description="online ? (error ?? 'Đã xảy ra lỗi khi tải thông báo.') : 'Kết nối mạng rồi thử lại để xem thông báo mới nhất.'"
        action-label="Thử lại"
        @action="reload"
      />

      <!-- Empty -->
      <PortalEmptyState
        v-else-if="!items.length && filter === 'unread'"
        title="Không có thông báo chưa đọc"
        description="Bạn đã xem hết thông báo."
        action-label="Xem tất cả"
        @action="setFilter('all')"
      >
        <template #icon><IconBell class="h-6 w-6" aria-hidden="true" /></template>
      </PortalEmptyState>
      <PortalEmptyState
        v-else-if="!items.length"
        title="Chưa có thông báo"
        description="Khi quản lý phát hành hóa đơn mới, thông báo sẽ xuất hiện tại đây."
      >
        <template #icon><IconBell class="h-6 w-6" aria-hidden="true" /></template>
      </PortalEmptyState>

      <!-- List -->
      <div v-else class="space-y-4">
        <div
          v-if="status === 'error'"
          role="alert"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-portal-warning/30 bg-portal-warning/10 px-4 py-3 portal-type-body text-portal-warning-ink"
        >
          <span>{{ online ? 'Chưa cập nhật được danh sách thông báo.' : 'Đang ngoại tuyến. Danh sách có thể chưa mới.' }}</span>
          <PortalButton variant="secondary" size="sm" @click="reload">Thử lại</PortalButton>
        </div>

        <section
          v-for="group in groups"
          :key="group.key"
          :data-notification-group="group.key"
          :aria-labelledby="`notification-group-${group.key}`"
          class="space-y-2"
        >
          <h3 :id="`notification-group-${group.key}`" class="portal-type-label px-1 text-portal-body">{{ group.label }}</h3>
          <PortalCard :padded="false" class="overflow-hidden">
            <ul>
              <li v-for="entry in group.entries" :key="entry.id" class="border-b border-portal-border last:border-b-0">
                <NuxtLink
                  :to="`/portal/notifications/${entry.id}`"
                  data-notification-row
                  :data-unread="String(!entry.isRead)"
                  class="group flex items-center gap-3 px-4 py-4 transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none md:px-5"
                >
                  <span
                    class="flex size-10 shrink-0 items-center justify-center rounded-xl"
                    :class="entry.isRead ? 'bg-portal-surface-muted text-portal-body' : 'bg-portal-accent-soft text-portal-accent'"
                  >
                    <IconBell v-if="entry.kind === 'announcement.published'" class="size-5" aria-hidden="true" />
                    <IconReceipt v-else class="size-5" aria-hidden="true" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span
                      class="portal-type-body block truncate"
                      :class="entry.isRead ? 'text-portal-body' : 'font-semibold text-portal-title'"
                    >{{ entry.title }}</span>
                    <span class="portal-type-caption mt-0.5 block text-portal-body">{{ receivedAt(entry.createdAt) }}</span>
                  </span>
                  <span v-if="!entry.isRead" class="flex shrink-0 items-center">
                    <span class="size-2 rounded-full bg-portal-accent" aria-hidden="true" />
                    <span class="sr-only">Chưa đọc</span>
                  </span>
                  <IconChevronRight
                    class="size-4 shrink-0 text-portal-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </NuxtLink>
              </li>
            </ul>
          </PortalCard>
        </section>

        <p
          v-if="loadMoreError"
          role="alert"
          class="rounded-xl border border-portal-danger/25 bg-portal-danger/5 px-4 py-3 text-center portal-type-body text-portal-danger-ink"
        >
          {{ loadMoreError }}
        </p>
        <PortalButton v-if="hasMore" variant="secondary" block :loading="loadingMore" @click="loadMore">
          Tải thêm thông báo
        </PortalButton>
        <p v-else class="portal-type-caption text-center text-portal-muted">
          Đã hiển thị toàn bộ thông báo.
        </p>
      </div>
    </div>
  </PortalPullToRefresh>
</template>
