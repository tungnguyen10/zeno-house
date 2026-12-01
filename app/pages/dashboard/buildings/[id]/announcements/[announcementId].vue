<script setup lang="ts">
import { formatDateTimeShort } from '~/utils/format/time'
import { formatAnnouncementAudience } from '~/utils/format/tenant-announcements'

definePageMeta({ title: 'Kết quả gửi thông báo' })

const route = useRoute()
const id = route.params.id as string
const announcementId = computed(() => route.params.announcementId as string)
const authStore = useAuthStore()
const basePath = `/dashboard/buildings/${encodeURIComponent(id)}/announcements`

const { announcement, isLoading, error, refresh } = useTenantAnnouncementResult(id, announcementId)
const notFound = computed(() => error.value?.statusCode === 404 || error.value?.statusCode === 403)

const pushSummary = computed(() => {
  const value = announcement.value
  if (!value) return ''
  if (value.pushState === 'pending') return 'Đang chuẩn bị gửi thông báo đẩy tới các thiết bị đã bật.'
  if (value.pushState === 'skipped') return 'Không gửi thông báo đẩy cho thông báo này (tòa chưa bật hoặc đã quá 24 giờ). Người nhận vẫn xem được trong cổng người thuê.'
  if (value.push.devices === 0) return 'Không có thiết bị nào của người nhận bật thông báo đẩy lúc gửi.'
  if (value.push.pending > 0) return 'Một số thiết bị đang chờ gửi hoặc gửi lại.'
  return 'Đã xử lý xong thông báo đẩy.'
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="isLoading && !announcement" class="space-y-3" aria-busy="true">
      <UiSkeleton class="h-8 w-64 rounded-lg" />
      <UiSkeleton class="h-32 rounded-xl" />
      <UiSkeleton class="h-24 rounded-xl" />
    </div>

    <template v-else-if="notFound">
      <UiPageHeader title="Không tìm thấy thông báo" :back-to="basePath" back-label="Thông báo" />
      <UiEmptyState
        title="Thông báo không tồn tại hoặc không thuộc tòa nhà này"
        description="Quay lại danh sách để xem các thông báo đã gửi."
      />
    </template>

    <template v-else-if="error && !announcement">
      <UiPageHeader title="Kết quả gửi thông báo" :back-to="basePath" back-label="Thông báo" />
      <UiAlert severity="danger" title="Không tải được kết quả">
        <div class="flex flex-wrap items-center gap-3">
          <span>Kiểm tra kết nối rồi tải lại.</span>
          <UiButton variant="secondary" size="sm" @click="refresh()">Tải lại</UiButton>
        </div>
      </UiAlert>
    </template>

    <template v-else-if="announcement">
      <UiPageHeader
        :title="announcement.title"
        :description="`Gửi lúc ${formatDateTimeShort(announcement.createdAt)} · ${formatAnnouncementAudience(announcement.audienceMode, announcement.audienceSize)}`"
        :back-to="basePath"
        back-label="Thông báo"
      >
        <template v-if="authStore.can('tenant_announcements.publish')" #actions>
          <NuxtLink :to="`${basePath}/new`">
            <UiButton variant="secondary" size="sm">Gửi thông báo đính chính</UiButton>
          </NuxtLink>
        </template>
      </UiPageHeader>

      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <UiSurfacePanel as="section" aria-labelledby="announcement-body-title">
          <h2 id="announcement-body-title" class="mb-2 text-sm font-semibold text-ui-primary">Nội dung đã gửi</h2>
          <p class="whitespace-pre-line text-sm text-ui-primary [overflow-wrap:anywhere]">{{ announcement.body }}</p>
          <p class="mt-3 border-t border-ui-border pt-3 text-xs text-ui-muted">
            Nội dung đã gửi không sửa được. Cần đính chính thì gửi một thông báo mới.
          </p>
        </UiSurfacePanel>

        <div class="space-y-4">
          <UiSurfacePanel as="section" aria-labelledby="announcement-inbox-title">
            <div class="mb-2 flex items-center justify-between gap-2">
              <h2 id="announcement-inbox-title" class="text-sm font-semibold text-ui-primary">Hộp thông báo</h2>
              <UiButton variant="ghost" size="sm" @click="refresh()">Cập nhật</UiButton>
            </div>
            <dl class="space-y-2 text-sm">
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Cư dân trong phạm vi</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.counts.recipients }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Có trong hộp thông báo</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.counts.inbox }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Đã đọc</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.counts.read }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Chưa có tài khoản, không nhận được</dt>
                <dd class="font-medium tabular-nums" :class="announcement.counts.withoutAccount > 0 ? 'text-status-warning' : 'text-ui-primary'">
                  {{ announcement.counts.withoutAccount }}
                </dd>
              </div>
            </dl>
          </UiSurfacePanel>

          <UiSurfacePanel as="section" aria-labelledby="announcement-push-title">
            <h2 id="announcement-push-title" class="mb-2 text-sm font-semibold text-ui-primary">Thông báo đẩy</h2>
            <p class="text-xs text-ui-muted">{{ pushSummary }}</p>
            <dl v-if="announcement.pushState === 'done' && announcement.push.devices > 0" class="mt-3 space-y-2 text-sm">
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Người có thiết bị bật</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.push.people }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Thiết bị</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.push.devices }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Dịch vụ đẩy đã nhận</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.push.accepted }}</dd>
              </div>
              <div v-if="announcement.push.pending > 0" class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Đang chờ gửi</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.push.pending }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Bỏ qua</dt>
                <dd class="font-medium text-ui-primary tabular-nums">{{ announcement.push.skipped }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt class="text-ui-muted">Không gửi được</dt>
                <dd class="font-medium tabular-nums" :class="announcement.push.failed > 0 ? 'text-status-danger' : 'text-ui-primary'">
                  {{ announcement.push.failed }}
                </dd>
              </div>
            </dl>
            <p v-if="announcement.pushState === 'done' && announcement.push.devices > 0" class="mt-3 text-xs text-ui-muted">
              “Đã nhận” nghĩa là dịch vụ đẩy của trình duyệt đã nhận yêu cầu, không có nghĩa người thuê đã xem. Bỏ qua gồm thiết bị đã tắt, người đã đọc trước hoặc người đã chuyển đi.
            </p>
          </UiSurfacePanel>
        </div>
      </div>
    </template>
  </div>
</template>
