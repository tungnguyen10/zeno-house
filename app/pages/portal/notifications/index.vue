<script setup lang="ts">
import type { TenantNotificationFilter } from '~/types/tenant-notifications'
import { formatTimeHHmm, formatViDate } from '~/utils/format/time'

definePageMeta({
  layout: 'tenant',
  pageTransition: { name: 'portal-page', mode: 'out-in' },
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

function receivedAt(value: string): string {
  return `${formatTimeHHmm(value)} · ${formatViDate(value)}`
}

/** Explicit user refresh also re-checks the badge; the list never waits on it. */
function reload() {
  invalidate()
  return refresh()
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
          <h2 class="portal-type-heading min-w-0 text-title" aria-live="polite">{{ summary }}</h2>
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
        <div v-for="n in 4" :key="n" class="flex items-center gap-3 border-b border-border-light p-4 last:border-b-0">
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

        <PortalCard :padded="false" class="overflow-hidden">
          <ul>
            <li v-for="entry in items" :key="entry.id" class="border-b border-border-light last:border-b-0">
              <NuxtLink
                :to="`/portal/notifications/${entry.id}`"
                data-notification-row
                :data-unread="String(!entry.isRead)"
                class="group flex items-center gap-3 px-4 py-4 transition-colors [@media(hover:hover)]:hover:bg-smoke active:bg-smoke focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-theme motion-reduce:transition-none md:px-5"
              >
                <span
                  class="flex size-10 shrink-0 items-center justify-center rounded-xl"
                  :class="entry.isRead ? 'bg-smoke text-body' : 'bg-smoke-blue text-theme'"
                >
                  <IconBell v-if="entry.kind === 'announcement.published'" class="size-5" aria-hidden="true" />
                  <IconReceipt v-else class="size-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span
                    class="portal-type-body block truncate"
                    :class="entry.isRead ? 'text-body' : 'font-semibold text-title'"
                  >{{ entry.title }}</span>
                  <span class="portal-type-caption mt-0.5 block text-body">{{ receivedAt(entry.createdAt) }}</span>
                </span>
                <span v-if="!entry.isRead" class="flex shrink-0 items-center">
                  <span class="size-2 rounded-full bg-theme" aria-hidden="true" />
                  <span class="sr-only">Chưa đọc</span>
                </span>
                <IconChevronRight
                  class="size-4 shrink-0 text-body opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:opacity-80 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </NuxtLink>
            </li>
          </ul>
        </PortalCard>

        <p
          v-if="loadMoreError"
          role="alert"
          class="rounded-xl border border-portal-danger/25 bg-portal-danger/5 px-4 py-3 text-center portal-type-body text-portal-danger"
        >
          {{ loadMoreError }}
        </p>
        <PortalButton v-if="hasMore" variant="secondary" block :loading="loadingMore" @click="loadMore">
          Tải thêm thông báo
        </PortalButton>
        <p v-else class="portal-type-caption text-center text-body opacity-60">
          Đã hiển thị toàn bộ thông báo.
        </p>
      </div>
    </div>
  </PortalPullToRefresh>
</template>
