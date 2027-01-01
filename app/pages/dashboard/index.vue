<script setup lang="ts">
import { buildingOptionLabel } from '~/utils/building-label'

import { useIntervalFn } from '@vueuse/core'
import { formatTimeAndDateVi, formatTimeHHmm } from '~/utils/format/time'
import { formatRelativeTime } from '~/utils/format/relative-time'
import type {
  BillingTrendEntry,
  RevenueBreakdown,
  RevenueCategoryAmounts,
  RevenueCategoryKey,
} from '~/types/dashboard'
import { REVENUE_CATEGORY_ORDER } from '~/utils/constants/revenue-categories'
import { DATA_SCOPES, DATA_SCOPE_LABELS } from '~/utils/constants/data-scope'

definePageMeta({
  title: 'Dashboard',
})

// Mobile large-title collapse: fades into the persistent app header once scrolled past.
const titleSentinel = ref<HTMLElement | null>(null)
const isTitleCollapsed = ref(false)
useIntersectionObserver(titleSentinel, ([entry]) => {
  isTitleCollapsed.value = !!entry && !entry.isIntersecting
})
const headerTitle = useAppHeaderTitle()
const compactTitle = computed(() => (isTitleCollapsed.value ? 'Dashboard' : null))
watchEffect(() => {
  headerTitle.value = compactTitle.value
})
onBeforeUnmount(() => {
  // A newer page can claim this slot before this instance unmounts during a
  // page transition — only clear it if it's still ours.
  if (headerTitle.value === compactTitle.value) headerTitle.value = null
})

const dataScope = useDashboardDataScope()
const { summary, meta, isLoading, error, errorCode, refresh } = useDashboardSummary(dataScope)

// Remembered so the selector doesn't vanish while a newly selected scope is loading.
const qaBuildingsAvailable = ref(false)
watch(meta, (value) => {
  if (value) qaBuildingsAvailable.value = value.qaBuildingsAvailable === true
}, { immediate: true })
const canChooseScope = useAuthStore().can('reporting.qa-scope')
const showScopeSelect = computed(() => canChooseScope && (qaBuildingsAvailable.value || dataScope.value !== 'real'))
const scopeOptions = DATA_SCOPES.map(value => ({ value, label: DATA_SCOPE_LABELS[value] }))
const scopeBadgeLabel = computed(() => {
  if (dataScope.value === 'qa') return 'Chỉ dữ liệu QA'
  if (dataScope.value === 'all') return 'Gồm dữ liệu QA'
  return null
})

const isForbidden = computed(() => errorCode.value === 'FORBIDDEN')
const hasError = computed(() => Boolean(error.value) && !isForbidden.value)

const tick = ref(Date.now())
useIntervalFn(() => { tick.value = Date.now() }, 30_000)

const relativeLabel = computed(() => {
  if (!meta.value?.generatedAt) return ''
  // reference tick so label refreshes on the interval
  void tick.value
  return formatRelativeTime(meta.value.generatedAt, new Date())
})

const absoluteLabel = computed(() =>
  meta.value?.generatedAt ? formatTimeHHmm(meta.value.generatedAt) : '',
)

// Approved layout (design §13.6); off keeps the current layout and makes no receivables request.
const intelligenceUi = useRuntimeConfig().public.buildingIntelligenceUi === true
const {
  overview: receivables,
  state: receivablesState,
  refresh: refreshReceivables,
} = useReceivables(
  () => `/api/dashboard/receivables?data_scope=${dataScope.value}`,
  intelligenceUi && useAuthStore().can('billing.read'),
)

async function handleRefresh() {
  await Promise.all([refresh(), refreshReceivables()])
  tick.value = Date.now()
}

const ALL_BUILDINGS = '__all__'
const selectedBuildingId = ref<string>(ALL_BUILDINGS)

const buildingFilterOptions = computed(() => {
  const buildings = summary.value?.buildingBreakdown ?? []
  return [
    { value: ALL_BUILDINGS, label: `Tất cả tòa nhà (${buildings.length})` },
    ...buildings.map(b => ({ value: b.id, label: buildingOptionLabel(b) })),
  ]
})

const CHIP_LIMIT = 5
const showBuildingFilter = computed(() => intelligenceUi && (summary.value?.buildingBreakdown.length ?? 0) > 1)
const showChips = computed(() => (summary.value?.buildingBreakdown.length ?? 0) <= CHIP_LIMIT)
const chipOptions = computed(() => buildingFilterOptions.value.map(option =>
  option.value === ALL_BUILDINGS ? { ...option, label: 'Tất cả tòa' } : option))
// One building at a time: a tap on another chip replaces the choice, a tap on the active one clears it.
const chipSelection = computed({
  get: () => [selectedBuildingId.value],
  set: (values: string[]) => {
    selectedBuildingId.value = values.find(value => value !== selectedBuildingId.value) ?? ALL_BUILDINGS
  },
})
const headerDescription = computed(() => {
  if (!intelligenceUi || !summary.value) return 'Tổng quan vận hành nhà cho thuê'
  const count = `${summary.value.buildingBreakdown.length} tòa trong phạm vi của bạn`
  const asOf = formatTimeAndDateVi(meta.value?.generatedAt)
  return asOf ? `${count} · Số liệu lúc ${asOf}` : count
})

watchEffect(() => {
  if (selectedBuildingId.value === ALL_BUILDINGS) return
  const exists = summary.value?.buildingBreakdown.some(b => b.id === selectedBuildingId.value)
  if (!exists) selectedBuildingId.value = ALL_BUILDINGS
})

function projectTrend(entries: BillingTrendEntry[], buildingId: string): BillingTrendEntry[] {
  if (buildingId === ALL_BUILDINGS) return entries
  return entries.map((entry) => {
    const bucket = entry.byBuilding[buildingId]
    if (!bucket) {
      return {
        period: entry.period,
        invoiceTotal: 0,
        paidAmount: 0,
        outstandingAmount: 0,
        overdueAmount: 0,
        categories: { rent: 0, electricity: 0, water: 0, service: 0, other: 0 },
        byBuilding: entry.byBuilding,
      }
    }
    return {
      period: entry.period,
      invoiceTotal: bucket.invoiceTotal,
      paidAmount: bucket.paidAmount,
      outstandingAmount: 0,
      overdueAmount: 0,
      categories: bucket.categories,
      byBuilding: entry.byBuilding,
    }
  })
}

function summarizeBreakdown(entries: BillingTrendEntry[]): RevenueBreakdown {
  let totalIssued = 0
  let totalPaid = 0
  const totals: RevenueCategoryAmounts = { rent: 0, electricity: 0, water: 0, service: 0, other: 0 }
  for (const entry of entries) {
    totalIssued += entry.invoiceTotal
    totalPaid += entry.paidAmount
    for (const key of REVENUE_CATEGORY_ORDER) {
      totals[key] += entry.categories[key] ?? 0
    }
  }
  const categories = REVENUE_CATEGORY_ORDER
    .map((key: RevenueCategoryKey) => ({ key, amount: totals[key] }))
    .filter(entry => entry.amount > 0)
  return { totalIssued, totalPaid, categories }
}

const filteredTrend = computed<BillingTrendEntry[]>(() => {
  if (!summary.value) return []
  return projectTrend(summary.value.billingTrend, selectedBuildingId.value)
})

const filteredBreakdown = computed<RevenueBreakdown>(() => {
  if (selectedBuildingId.value === ALL_BUILDINGS) {
    return summary.value?.revenueBreakdown ?? { totalIssued: 0, totalPaid: 0, categories: [] }
  }
  return summarizeBreakdown(filteredTrend.value)
})

const trendYear = computed(() => {
  const iso = meta.value?.generatedAt
  if (iso) return new Date(iso).getFullYear()
  return new Date().getFullYear()
})

const previousCollectionRate = computed<number | null>(() => {
  if (!summary.value) return null
  const currentPeriod = summary.value.billing.currentMonth.period
  const trend = summary.value.billingTrend
  const idx = trend.findIndex(entry => entry.period === currentPeriod)
  // Walk backwards to find the most recent prior period that actually had invoices.
  const startIdx = idx === -1 ? trend.length - 1 : idx - 1
  for (let i = startIdx; i >= 0; i -= 1) {
    const prev = trend[i]
    if (!prev || prev.invoiceTotal <= 0) continue
    return prev.paidAmount / prev.invoiceTotal
  }
  return null
})
</script>

<template>
  <AppPullToRefresh :on-refresh="handleRefresh">
    <div class="space-y-3 sm:space-y-4 lg:space-y-6">
      <UiPageHeader title="Dashboard" :description="headerDescription">
      <div ref="titleSentinel" aria-hidden="true" />
      <p v-if="scopeBadgeLabel" class="mt-1.5">
        <UiBadge variant="warning">{{ scopeBadgeLabel }}</UiBadge>
      </p>
      <template #actions>
        <div class="flex items-center gap-3">
          <UiSelect
            v-if="showScopeSelect"
            v-model="dataScope"
            :options="scopeOptions"
            density="compact"
            aria-label="Phạm vi dữ liệu"
            class="w-36"
          />
          <span
            v-if="relativeLabel"
            :title="absoluteLabel"
            class="hidden text-xs text-ui-muted sm:inline"
          >
            {{ relativeLabel }}
          </span>
          <UiButton
            variant="ghost"
            size="sm"
            icon-only
            aria-label="Tải lại dashboard"
            :loading="isLoading"
            @click="handleRefresh"
          >
            <IconRefresh class="h-4 w-4" />
          </UiButton>
        </div>
      </template>
    </UiPageHeader>

    <UiAlert v-if="isForbidden" severity="warning" title="Không có quyền">
      Bạn không có quyền xem dashboard. Vui lòng liên hệ quản trị viên.
    </UiAlert>

    <UiAlert v-else-if="hasError" severity="danger" title="Lỗi tải dữ liệu">
      <div class="flex items-start justify-between gap-3">
        <span>{{ error }}</span>
        <UiButton variant="secondary" size="sm" :loading="isLoading" @click="handleRefresh">
          Thử lại
        </UiButton>
      </div>
    </UiAlert>

    <template v-else>
      <template v-if="intelligenceUi">
        <template v-if="showBuildingFilter">
          <UiFilterChips v-if="showChips" v-model="chipSelection" :options="chipOptions" aria-label="Lọc theo tòa nhà" />
          <UiSelect
            v-else
            v-model="selectedBuildingId"
            :options="buildingFilterOptions"
            density="compact"
            aria-label="Lọc theo tòa nhà"
            class="w-full sm:w-56"
          />
        </template>
        <DashboardIntelligence
          :summary="isLoading ? null : summary"
          :overview="receivables"
          :receivables-state="receivablesState"
          :building-id="selectedBuildingId === ALL_BUILDINGS ? null : selectedBuildingId"
          :qa-buildings-available="qaBuildingsAvailable"
          @retry-receivables="refreshReceivables"
        />
      </template>

      <template v-else>
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        <UiSurfacePanel
          data-dashboard-card="collection"
          class="col-span-2 min-h-52 lg:col-span-1"
        >
          <UiSkeleton v-if="isLoading" class="h-44 rounded-lg" />
          <DashboardCollectionDonut
            v-else-if="summary"
            :collection-rate="summary.billing.currentMonth.collectionRate"
            :paid-amount="summary.billing.currentMonth.paidAmount"
            :invoice-total="summary.billing.currentMonth.invoiceTotal"
            :outstanding-amount="summary.billing.currentMonth.outstandingAmount"
            :overdue-amount="summary.billing.currentMonth.overdueAmount"
            :period="summary.billing.currentMonth.period"
            :previous-collection-rate="previousCollectionRate"
          />
        </UiSurfacePanel>

        <UiSurfacePanel data-dashboard-card="rooms" density="compact" class="min-w-0 sm:min-h-52 sm:p-5">
          <div class="flex h-full flex-col">
            <h2 class="mb-2 text-sm font-semibold text-ui-primary sm:mb-3">Phòng</h2>
            <UiSkeleton v-if="isLoading" class="h-20 rounded-lg sm:h-36" />
            <DashboardRoomsSummaryCard
              v-else-if="summary"
              class="flex-1"
              :rooms="summary.rooms"
              :building-count="summary.buildings.total"
            />
          </div>
        </UiSurfacePanel>

        <UiSurfacePanel data-dashboard-card="contracts" density="compact" class="min-w-0 sm:min-h-52 sm:p-5">
          <div class="flex h-full flex-col">
            <h2 class="mb-2 text-sm font-semibold text-ui-primary sm:mb-3">Hợp đồng</h2>
            <UiSkeleton v-if="isLoading" class="h-20 rounded-lg sm:h-36" />
            <DashboardContractsSummaryCard
              v-else-if="summary"
              class="flex-1"
              :active="summary.contracts.active"
              :expired="summary.contracts.expired"
              :expiring-soon="summary.contracts.expiringSoon"
              :expiring-urgent="summary.contracts.expiringUrgent"
              :tenant-count="summary.tenants.total"
            />
          </div>
        </UiSurfacePanel>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2 lg:gap-6">
        <UiSurfacePanel
          id="pending-operations"
          as="section"
          data-dashboard-section="pending"
          density="compact"
          class="flex scroll-mt-20 flex-col"
        >
          <h2 class="mb-3 text-sm font-semibold text-ui-primary">Việc cần xử lý</h2>
          <div v-if="isLoading" class="space-y-2">
            <UiSkeleton v-for="i in 3" :key="i" class="h-12 rounded-lg" />
          </div>
          <DashboardPendingList v-else-if="summary" class="flex-1" :items="summary.pendingOperations" />
        </UiSurfacePanel>

        <UiSurfacePanel as="section" data-dashboard-section="occupancy" density="compact">
          <h2 class="mb-3 text-sm font-semibold text-ui-primary">Tỷ lệ phòng theo tòa</h2>
          <div v-if="isLoading" class="space-y-3">
            <UiSkeleton v-for="i in 3" :key="i" class="h-16 rounded-lg" />
          </div>
          <DashboardOccupancyList v-else-if="summary" :buildings="summary.buildingBreakdown" />
        </UiSurfacePanel>
      </div>

      </template>

      <UiSurfacePanel as="section" data-dashboard-section="revenue">
        <header class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 class="text-sm font-semibold text-ui-primary">Doanh thu năm {{ trendYear }}</h2>
          <UiSelect
            v-if="!intelligenceUi && summary && summary.buildingBreakdown.length > 1"
            v-model="selectedBuildingId"
            :options="buildingFilterOptions"
            density="compact"
            aria-label="Lọc theo tòa nhà"
            class="w-full sm:w-56"
          />
        </header>
        <div v-if="isLoading" class="space-y-4">
          <UiSkeleton class="h-16 rounded-xl" />
          <div class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(17rem,1fr)_minmax(0,2.5fr)]">
            <UiSkeleton class="h-48 rounded-lg" />
            <UiSkeleton class="h-64 rounded-lg" />
          </div>
        </div>
        <DashboardRevenueOverview
          v-else-if="summary"
          :breakdown="filteredBreakdown"
          :trend="filteredTrend"
          :current-period="summary.billing.currentMonth.period"
        />
      </UiSurfacePanel>
    </template>
    </div>
  </AppPullToRefresh>
</template>
