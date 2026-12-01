<script setup lang="ts">
import { buildingPath } from '~/utils/routes/operational'
import { formatDateTimeShort } from '~/utils/format/time'
import { formatAnnouncementAudience } from '~/utils/format/tenant-announcements'

definePageMeta({ title: 'Thông báo cho người thuê' })

const route = useRoute()
const id = route.params.id as string
const authStore = useAuthStore()
const canPublish = computed(() => authStore.can('tenant_announcements.publish'))

const { building } = useBuildingDetail(id)
const page = ref(1)
const { announcements, total, totalPages, isLoading, error, refresh } = useTenantAnnouncementList(id, page)

const basePath = computed(() => `/dashboard/buildings/${encodeURIComponent(id)}/announcements`)
const backTo = computed(() => (building.value ? buildingPath(building.value) : '/dashboard/buildings'))
</script>

<template>
  <div class="space-y-4">
    <UiPageHeader
      title="Thông báo cho người thuê"
      :description="building ? `Gửi tới cư dân hiện tại của ${building.name}. Người thuê xem trong mục Thông báo của cổng người thuê.` : undefined"
      :back-to="backTo"
      :back-label="building?.name ?? 'Tòa nhà'"
    >
      <template v-if="canPublish" #actions>
        <NuxtLink :to="`${basePath}/new`">
          <UiButton size="sm">Tạo thông báo</UiButton>
        </NuxtLink>
      </template>
    </UiPageHeader>

    <div v-if="isLoading && announcements.length === 0" class="space-y-2" aria-busy="true">
      <UiSkeleton v-for="index in 3" :key="index" class="h-16 rounded-xl" />
    </div>

    <UiAlert v-else-if="error" severity="danger" title="Không tải được lịch sử thông báo">
      <div class="flex flex-wrap items-center gap-3">
        <span>Kiểm tra kết nối rồi tải lại.</span>
        <UiButton variant="secondary" size="sm" @click="refresh()">Tải lại</UiButton>
      </div>
    </UiAlert>

    <UiEmptyState
      v-else-if="announcements.length === 0"
      title="Chưa gửi thông báo nào"
      description="Thông báo đã gửi sẽ hiện ở đây cùng số người nhận và số người đã đọc."
    >
      <template #icon>
        <IconBell class="h-8 w-8 text-ui-muted" aria-hidden="true" />
      </template>
      <template v-if="canPublish" #action>
        <NuxtLink :to="`${basePath}/new`">
          <UiButton size="sm">Tạo thông báo</UiButton>
        </NuxtLink>
      </template>
    </UiEmptyState>

    <template v-else>
      <ul class="space-y-2" aria-label="Thông báo đã gửi">
        <li v-for="item in announcements" :key="item.id">
          <UiListRow :to="`${basePath}/${item.id}`">
            <div class="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <p class="min-w-0 truncate text-sm font-medium text-ui-primary">{{ item.title }}</p>
              <p class="shrink-0 text-xs text-ui-muted tabular-nums">{{ formatDateTimeShort(item.createdAt) }}</p>
            </div>
            <p class="mt-1 text-xs text-ui-muted">
              {{ formatAnnouncementAudience(item.audienceMode, item.audienceSize) }}
              · {{ item.counts.recipients }} người nhận
              · <span class="tabular-nums">{{ item.counts.read }}/{{ item.counts.inbox }}</span> đã đọc
              <template v-if="item.counts.withoutAccount > 0">
                · {{ item.counts.withoutAccount }} chưa có tài khoản
              </template>
            </p>
          </UiListRow>
        </li>
      </ul>
      <UiPagination
        v-if="totalPages > 1"
        v-model:page="page"
        :total-pages="totalPages"
        :total-label="`${total} thông báo`"
      />
    </template>
  </div>
</template>
