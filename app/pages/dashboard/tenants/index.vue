<script setup lang="ts">
import { buildingOptionLabel } from '~/utils/building-label'

import type { Building } from '~/types/buildings'
import type { ApiSuccess } from '~/types/api'
import type { TenantBulkAction, TenantBulkResult } from '~/composables/tenants/useTenantBulkActions'
import type { TenantBulkCreateResult, TenantBulkCreateFailure } from '~/composables/tenants/useTenantBulkCreate'

definePageMeta({ title: 'Khách thuê' })

// Mobile large-title collapse: fades into the persistent app header once scrolled past.
const titleSentinel = ref<HTMLElement | null>(null)
const isTitleCollapsed = ref(false)
useIntersectionObserver(titleSentinel, ([entry]) => {
  isTitleCollapsed.value = !!entry && !entry.isIntersecting
})
const headerTitle = useAppHeaderTitle()
const compactTitle = computed(() => (isTitleCollapsed.value ? 'Khách thuê' : null))
watchEffect(() => {
  headerTitle.value = compactTitle.value
})
onBeforeUnmount(() => {
  // A newer page can claim this slot before this instance unmounts during a
  // page transition — only clear it if it's still ours.
  if (headerTitle.value === compactTitle.value) headerTitle.value = null
})

const authStore = useAuthStore()
const toast = useToast()
const {
  tenants,
  total,
  totalPages,
  page,
  q,
  buildingFilter,
  contractStateFilter,
  status,
  sort,
  order,
  hasActiveFilters,
  resetFilters,
  isLoading,
  error,
  refresh,
} = useTenantList()

const { data: buildingsData } = useLazyFetch<ApiSuccess<Building[]> & { meta: { total: number } }>(
  '/api/buildings',
  { query: { limit: 100 } },
)
const buildingOptions = computed(() =>
  (buildingsData.value?.data ?? []).map(building => ({
    value: building.id,
    label: buildingOptionLabel(building),
  })),
)

const bulk = useTenantBulkActions()
const bulkCreateOpen = ref(false)
const exportOpen = ref(false)
const selectionMode = ref(false)

function toggleSelectionMode() {
  selectionMode.value = !selectionMode.value
  if (!selectionMode.value) bulk.clear()
}

function onToggleSelect(id: string) {
  bulk.toggle(id)
}

const allOnPageSelected = computed(() => {
  if (tenants.value.length === 0) return false
  return tenants.value.every(t => bulk.selectedIds.value.includes(t.id))
})

const someOnPageSelected = computed(() =>
  tenants.value.some(t => bulk.selectedIds.value.includes(t.id)),
)

function toggleAllOnPage(checked: boolean) {
  if (checked) {
    const merged = new Set([...bulk.selectedIds.value, ...tenants.value.map(t => t.id)])
    bulk.selectAll([...merged])
  }
  else {
    const pageIds = new Set(tenants.value.map(t => t.id))
    bulk.selectAll(bulk.selectedIds.value.filter(id => !pageIds.has(id)))
  }
}

const failureModalOpen = ref(false)
const lastFailures = ref<TenantBulkResult['failed']>([])
const lastSucceededCount = ref(0)
const lastFailureAction = ref<TenantBulkAction | null>(null)
const bulkCreateFailuresModalOpen = ref(false)
const lastBulkCreateFailures = ref<TenantBulkCreateFailure[]>([])

const reasonLabels: Record<string, string> = {
  has_active_contracts: 'Đang có hợp đồng',
  has_active_occupancies: 'Đang ở ghép',
  forbidden: 'Ngoài phạm vi quản lý',
  conflict: 'Dữ liệu vừa thay đổi, hãy thử lại',
  not_found: 'Không tìm thấy',
  unexpected_error: 'Không thể thực hiện. Vui lòng thử lại.',
}

const bulkCreateReasonLabels: Record<string, string> = {
  validation_error: 'Dữ liệu không hợp lệ',
  duplicate_in_file: 'Trùng lặp trong file',
  duplicate_id_number: 'Số CMND/CCCD đã tồn tại',
  duplicate_phone_in_file: 'Số điện thoại trùng trong file',
  duplicate_phone: 'Số điện thoại đã tồn tại',
  identity_conflict: 'Không thể nhập dòng này; liên hệ quản trị viên',
  unexpected_error: 'Lỗi không xác định',
}

const failuresWithName = computed(() => {
  const map = new Map(tenants.value.map(t => [t.id, t.fullName]))
  return lastFailures.value.map(f => ({
    id: f.id,
    name: map.get(f.id) ?? f.id,
    reason: reasonLabels[f.reason] ?? reasonLabels.unexpected_error!,
  }))
})

const failureGroups = computed(() => {
  const groups = new Map<string, number>()
  for (const failure of failuresWithName.value) {
    groups.set(failure.reason, (groups.get(failure.reason) ?? 0) + 1)
  }
  return [...groups].map(([reason, count]) => ({ reason, count }))
})

const lastActionVerb = computed(() =>
  lastFailureAction.value === 'archive'
    ? 'lưu trữ'
    : lastFailureAction.value === 'activate'
      ? 'kích hoạt'
      : 'xoá',
)

async function onBulkDone(result: TenantBulkResult, action: TenantBulkAction) {
  const verb = action === 'archive' ? 'lưu trữ' : action === 'activate' ? 'kích hoạt' : 'xoá'
  const succeeded = result.succeeded.length
  const failed = result.failed.length

  lastSucceededCount.value = succeeded
  lastFailures.value = result.failed
  lastFailureAction.value = action

  if (succeeded > 0 && failed === 0) toast.success(`Đã ${verb} ${succeeded} khách thuê`)
  else if (succeeded > 0 && failed > 0) toast.info(`Đã ${verb} ${succeeded} khách, ${failed} thất bại`)
  else if (failed > 0) toast.error(`Không thể ${verb}. ${failed} thất bại`)

  bulk.clear()
  await refreshNuxtData(TENANT_LIST_ASYNC_KEY)
}

async function onBulkCreateDone(result: TenantBulkCreateResult) {
  const created = result.created.length
  const failed = result.failed.length
  lastBulkCreateFailures.value = result.failed
  if (created > 0 && failed === 0) {
    toast.success(`Đã thêm ${created} khách thuê`)
  }
  else if (created > 0 && failed > 0) {
    toast.info(`Đã thêm ${created} khách thuê, ${failed} dòng bị bỏ qua`)
  }
  else {
    toast.error('Không có khách thuê nào được tạo. Vui lòng kiểm tra lại dữ liệu.')
  }
  await refresh()
}

function openBulkCreate() {
  bulkCreateOpen.value = true
}

async function openCreateTenant() {
  await navigateTo('/dashboard/tenants/create')
}
</script>

<template>
  <AppPullToRefresh :on-refresh="refresh">
  <div>
    <UiPageHeader title="Khách thuê" :description="`${total} khách thuê`">
      <div ref="titleSentinel" aria-hidden="true" />
      <template #actions>
        <UiDropdownMenu v-if="authStore.can('tenants.create') || authStore.can('tenants.delete') || authStore.can('tenants.export')">
          <UiDropdownMenuItem v-if="authStore.can('tenants.create')" @click="openCreateTenant">
            <template #icon>
              <IconPlus class="h-4 w-4 shrink-0" aria-hidden="true" />
            </template>
            Thêm khách thuê
          </UiDropdownMenuItem>
          <UiDropdownMenuItem v-if="authStore.can('tenants.create')" @click="openBulkCreate">
            <template #icon>
              <IconUsers class="h-4 w-4 shrink-0" aria-hidden="true" />
            </template>
            Thêm nhanh nhiều khách thuê
          </UiDropdownMenuItem>
          <UiDropdownMenuItem v-if="authStore.can('tenants.export')" @click="exportOpen = true">
            <template #icon>
              <IconDownload class="h-4 w-4 shrink-0" aria-hidden="true" />
            </template>
            Xuất Excel
          </UiDropdownMenuItem>
          <UiDropdownMenuItem v-if="authStore.can('tenants.delete')" @click="toggleSelectionMode">
            <template #icon>
              <IconCheckCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
            </template>
            {{ selectionMode ? 'Thoát chọn nhiều' : 'Chọn nhiều khách thuê' }}
          </UiDropdownMenuItem>
        </UiDropdownMenu>
      </template>
    </UiPageHeader>

    <TenantListToolbar
      v-model:q="q"
      v-model:building-filter="buildingFilter"
      v-model:contract-state-filter="contractStateFilter"
      v-model:status="status"
      v-model:sort="sort"
      v-model:order="order"
      :building-options="buildingOptions"
      :has-active-filters="hasActiveFilters"
      class="mb-4"
      @reset="resetFilters"
    />

    <UiAlert v-if="lastFailures.length > 0" severity="warning" class="mb-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span class="text-sm">
          {{ lastSucceededCount }} thành công, {{ lastFailures.length }} thất bại trong lần {{ lastActionVerb }} gần nhất.
        </span>
        <div class="flex items-center gap-2">
          <UiButton size="sm" variant="secondary" @click="failureModalOpen = true">Xem chi tiết</UiButton>
          <UiButton size="sm" variant="ghost" @click="lastFailures = []">Đóng</UiButton>
        </div>
      </div>
      <ul class="mt-2 space-y-1 text-xs">
        <li v-for="group in failureGroups" :key="group.reason">{{ group.reason }}: {{ group.count }}</li>
      </ul>
    </UiAlert>

    <UiAlert v-if="lastBulkCreateFailures.length > 0" severity="warning" class="mb-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span class="text-sm">
          {{ lastBulkCreateFailures.length }} dòng bị bỏ qua trong lần nhập gần nhất.
        </span>
        <div class="flex items-center gap-2">
          <UiButton size="sm" variant="secondary" @click="bulkCreateFailuresModalOpen = true">Xem chi tiết</UiButton>
          <UiButton size="sm" variant="ghost" @click="lastBulkCreateFailures = []">Đóng</UiButton>
        </div>
      </div>
    </UiAlert>

    <div v-if="isLoading" class="space-y-3">
      <UiSkeleton v-for="n in 5" :key="n" class="h-16 rounded-xl" />
    </div>

    <UiAlert v-else-if="error" severity="danger">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>Không thể tải danh sách khách thuê.</span>
        <UiButton variant="secondary" size="sm" @click="refresh()">Thử lại</UiButton>
      </div>
    </UiAlert>

    <UiEmptyState
      v-else-if="tenants.length === 0 && hasActiveFilters"
      variant="search"
      title="Không tìm thấy khách thuê phù hợp"
      description="Thử bỏ bớt bộ lọc hoặc thay đổi từ khoá tìm kiếm."
    >
      <template #action>
        <UiButton variant="secondary" @click="resetFilters">Xoá bộ lọc</UiButton>
      </template>
    </UiEmptyState>

    <UiEmptyState
      v-else-if="tenants.length === 0"
      title="Chưa có khách thuê nào"
      description="Bắt đầu bằng cách thêm khách thuê đầu tiên."
    >
      <template v-if="authStore.can('tenants.create')" #action>
        <NuxtLink to="/dashboard/tenants/create">
          <UiButton>Thêm khách thuê đầu tiên</UiButton>
        </NuxtLink>
      </template>
    </UiEmptyState>

    <template v-else>
      <UiSelectAllBar
        v-if="selectionMode && authStore.can('tenants.delete')"
        :model-value="allOnPageSelected"
        :indeterminate="someOnPageSelected && !allOnPageSelected"
        :page-count="tenants.length"
        :total-selected="bulk.selectedIds.value.length"
        aria-label="Chọn tất cả khách thuê trên trang"
        @update:model-value="toggleAllOnPage"
      />

      <div class="space-y-2">
        <div
          v-for="tenant in tenants"
          :key="tenant.id"
          class="flex items-stretch gap-2"
        >
          <label
            v-if="selectionMode && authStore.can('tenants.delete')"
            class="flex items-center pl-1"
          >
            <UiCheckbox
              :model-value="bulk.selectedIds.value.includes(tenant.id)"
              :aria-label="`Chọn ${tenant.fullName}`"
              shape="circle"
              @update:model-value="onToggleSelect(tenant.id)"
            />
          </label>
          <UiListRow
            :to="`/dashboard/tenants/${tenant.code}`"
            class="flex-1"
          >
            <div class="flex items-start gap-3">
              <div
                class="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ui-accent/10 text-ui-accent text-xs font-semibold"
                aria-hidden="true"
              >
                {{ tenant.fullName.charAt(0).toUpperCase() }}
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <p class="text-sm font-medium text-ui-primary truncate">{{ tenant.fullName }}</p>
                  <UiBadge v-if="tenant.accessLevel !== 'basic'" :variant="tenant.hasActiveContract ? 'success' : 'neutral'" pill>
                    {{ tenant.hasActiveContract ? 'Có HĐ' : 'Chưa có HĐ' }}
                  </UiBadge>
                  <UiBadge
                    v-if="tenant.accessLevel !== 'basic' && tenant.activeAssignment?.assignmentRole === 'roommate'"
                    variant="accent"
                    pill
                  >
                    Ở chung
                  </UiBadge>
                  <UiBadge v-if="tenant.accessLevel === 'basic'" variant="neutral">Chỉ xem cơ bản</UiBadge>
                  <UiBadge v-if="tenant.status === 'archived'" variant="warning" pill>
                    Đã lưu trữ
                  </UiBadge>
                </div>
                <p class="text-xs text-ui-muted mt-0.5 truncate">
                  {{ tenant.phone }}<template v-if="tenant.accessLevel !== 'basic' && tenant.idNumber"> · CMND/CCCD: {{ tenant.idNumber }}</template>
                </p>
                <p
                  v-if="tenant.accessLevel !== 'basic' && tenant.activeAssignment?.assignmentRole === 'roommate' && tenant.activeAssignment.primaryTenantName"
                  class="text-xs text-ui-muted mt-0.5 truncate"
                >
                  Ở chung với {{ tenant.activeAssignment.primaryTenantName }}
                </p>
                <p v-if="tenant.accessLevel !== 'basic' && tenant.activeAssignment" class="text-xs text-ui-muted mt-0.5 truncate">
                  Phòng {{ tenant.activeAssignment.roomNumber }} · {{ tenant.activeAssignment.buildingName }}
                </p>
              </div>
            </div>
          </UiListRow>
        </div>
      </div>

      <UiPagination
        :page="page"
        :total-pages="totalPages"
        @update:page="page = $event"
      />
    </template>

    <TenantBulkActionsBar
      v-if="selectionMode && authStore.can('tenants.delete') && bulk.selectedIds.value.length > 0"
      :selected-ids="bulk.selectedIds.value"
      :tenants="tenants"
      :run-action="bulk.runAction"
      :is-running="bulk.isRunning.value"
      class="mt-6"
      @clear="bulk.clear"
      @done="onBulkDone"
    />

    <UiModal
      :open="failureModalOpen"
      :title="`Chi tiết ${failuresWithName.length} khách bị bỏ qua`"
      size="lg"
      @close="failureModalOpen = false"
    >
      <ul class="space-y-2 text-sm">
        <li
          v-for="row in failuresWithName"
          :key="row.id"
          class="flex items-start justify-between gap-3 rounded-lg border border-ui-border bg-ui-deep/40 px-3 py-2"
        >
          <span class="font-medium text-ui-primary">{{ row.name }}</span>
          <span class="text-xs text-ui-muted">{{ row.reason }}</span>
        </li>
      </ul>
      <template #footer>
        <UiButton variant="secondary" @click="failureModalOpen = false">Đóng</UiButton>
      </template>
    </UiModal>

    <UiModal
      :open="bulkCreateFailuresModalOpen"
      :title="`Chi tiết ${lastBulkCreateFailures.length} dòng bị bỏ qua`"
      size="lg"
      @close="bulkCreateFailuresModalOpen = false"
    >
      <ul class="space-y-2 text-sm">
        <li
          v-for="row in lastBulkCreateFailures"
          :key="row.line"
          class="flex flex-col gap-1 rounded-lg border border-ui-border bg-ui-deep/40 px-3 py-2"
        >
          <div class="flex items-start justify-between gap-3">
            <span class="shrink-0 font-medium text-ui-primary">Dòng {{ row.line }}</span>
            <span class="text-xs text-status-danger font-medium">{{ bulkCreateReasonLabels[row.reason] ?? row.reason }}</span>
          </div>
          <p class="text-xs text-ui-muted">{{ row.message }}</p>
          <ul v-if="row.fieldErrors && Object.keys(row.fieldErrors).length > 0" class="text-xs text-status-danger ml-2 mt-1">
            <li v-for="(errors, field) in row.fieldErrors" :key="field">
              <strong>{{ field }}:</strong> {{ (errors as string[]).join(', ') }}
            </li>
          </ul>
        </li>
      </ul>
      <template #footer>
        <UiButton variant="secondary" @click="bulkCreateFailuresModalOpen = false">Đóng</UiButton>
      </template>
    </UiModal>

    <TenantBulkCreateModal
      :open="bulkCreateOpen"
      @close="bulkCreateOpen = false"
      @done="onBulkCreateDone"
    />
    <TenantExportModal
      :open="exportOpen"
      @close="exportOpen = false"
      @done="toast.success('Đã xuất Excel khách thuê')"
    />
  </div>
  </AppPullToRefresh>
</template>
