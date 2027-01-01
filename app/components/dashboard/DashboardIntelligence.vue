<script setup lang="ts">
import type { DashboardSummary } from '~/types/dashboard'
import type { ReceivablesOverview } from '~/types/finance'
import type { ReceivablesState } from '~/composables/useReceivables'
import { receivableTotals } from '~/utils/billing/receivables'

const props = defineProps<{
  summary: DashboardSummary | null
  overview: ReceivablesOverview | null
  receivablesState: ReceivablesState
  /** Null = the whole scope. */
  buildingId: string | null
  qaBuildingsAvailable?: boolean
}>()

const emit = defineEmits<{ retryReceivables: [] }>()

const buildings = computed(() => {
  const all = props.summary?.buildingBreakdown ?? []
  return props.buildingId === null ? all : all.filter(b => b.id === props.buildingId)
})
const rooms = computed(() => (props.buildingId === null ? props.summary?.rooms : buildings.value[0]?.rooms) ?? null)

const ready = computed(() => (props.receivablesState === 'ready' ? props.overview : null))
const totals = computed(() => ready.value && receivableTotals(ready.value, props.buildingId))
const items = computed(() => (ready.value?.items ?? []).filter(i => props.buildingId === null || i.building.id === props.buildingId))
const period = computed(() => ready.value?.period ?? props.summary?.billing.currentMonth.period ?? '')

const collectionRate = computed(() => {
  if (!props.summary) return null
  const month = props.summary.billing.currentMonth
  if (month.period !== period.value) return null
  const source = props.buildingId === null
    ? month
    : props.summary.billingTrend.find(entry => entry.period === month.period)?.byBuilding[props.buildingId]
  return source && source.invoiceTotal > 0 ? source.paidAmount / source.invoiceTotal : null
})

// Overdue debt leaves this list only while the invoice block above really shows it.
const pending = computed(() => (props.summary?.pendingOperations ?? []).filter(item =>
  (props.buildingId === null || item.building.id === props.buildingId)
  && (!ready.value || item.type !== 'overdue_invoices')))
</script>

<template>
  <div class="space-y-3 sm:space-y-4 lg:space-y-6">
    <div
      class="grid gap-3 sm:gap-4 lg:gap-6"
      :class="receivablesState !== 'off' && 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]'"
    >
      <DashboardReceivablesPanel
        v-if="receivablesState !== 'off'"
        :state="receivablesState"
        :totals="totals"
        :period="period"
        :collection-rate="collectionRate"
        @retry="emit('retryReceivables')"
      />
      <DashboardOccupancyPanel v-if="rooms" :rooms="rooms" />
      <UiSurfacePanel v-else><UiSkeleton class="h-44 rounded-lg" /></UiSurfacePanel>
    </div>

    <UiSurfacePanel v-if="receivablesState === 'loading'" as="section" aria-busy="true">
      <h2 class="mb-3 text-sm font-semibold text-ui-primary">Hóa đơn cần thu</h2>
      <UiSkeleton class="h-32 rounded-lg" />
    </UiSurfacePanel>
    <DashboardInvoiceQueue
      v-else-if="totals"
      :items="items"
      :totals="totals"
      :building-id="buildingId"
      :list-may-differ="qaBuildingsAvailable && buildingId === null"
    />

    <DashboardBuildingTable
      v-if="summary"
      :buildings="buildings"
      :overview="overview"
      :receivables-state="receivablesState"
      :period="period"
    />
    <UiSurfacePanel v-else><UiSkeleton class="h-40 rounded-lg" /></UiSurfacePanel>

    <div class="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6">
      <UiSurfacePanel
        id="pending-operations"
        as="section"
        data-dashboard-section="pending"
        class="scroll-mt-20"
      >
        <h2 class="mb-3 text-sm font-semibold text-ui-primary">{{ ready ? 'Việc cần xử lý khác' : 'Việc cần xử lý' }}</h2>
        <UiSkeleton v-if="!summary" class="h-24 rounded-lg" />
        <p v-else-if="ready && !pending.length" class="text-sm text-ui-muted">
          Không thiếu chỉ số và không có hóa đơn chờ phát hành.
        </p>
        <DashboardPendingList v-else :items="pending" />
      </UiSurfacePanel>

      <UiSurfacePanel data-dashboard-card="contracts" class="flex min-w-0 flex-col sm:min-h-64">
        <h2 class="mb-2 text-sm font-semibold text-ui-primary sm:mb-3">
          Hợp đồng<span v-if="buildingId !== null" class="font-normal text-ui-muted"> · toàn phạm vi</span>
        </h2>
        <UiSkeleton v-if="!summary" class="h-24 rounded-lg" />
        <DashboardContractsSummaryCard
          v-else
          class="flex-1"
          :active="summary.contracts.active"
          :expired="summary.contracts.expired"
          :expiring-soon="summary.contracts.expiringSoon"
          :expiring-urgent="summary.contracts.expiringUrgent"
          :tenant-count="summary.tenants.total"
        />
      </UiSurfacePanel>
    </div>
  </div>
</template>
