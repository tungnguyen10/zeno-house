<script setup lang="ts">
import type { ReceivablesOverview } from '~/types/finance'
import type { Occupancy } from '~/types/property'
import type { Room, RoomStatus } from '~/types/rooms'
import type { ReceivablesState } from '~/composables/useReceivables'
import { receivableTotals } from '~/utils/billing/receivables'
import { parkFocus } from '~/utils/dom/park-focus'
import { formatCurrency } from '~/utils/format/currency'
import { formatRateVi } from '~/utils/format/percent'
import { invoicesListPath, roomsListPath } from '~/utils/routes/context'

const INVOICES_VISIBLE = 6
const ROOM_NAMES_VISIBLE = 3

const props = defineProps<{
  building: { id: string, slug: string }
  occupancy: Occupancy | null
  occupancyState: 'legacy' | 'loading' | 'error' | 'ready'
  rooms: Room[]
  roomsState: 'loading' | 'error' | 'ready'
  overview: ReceivablesOverview | null
  receivablesState: ReceivablesState
  canAddRooms?: boolean
}>()

const emit = defineEmits<{ retryOccupancy: [], retryRooms: [], retryReceivables: [] }>()

const ready = computed(() => (props.receivablesState === 'ready' ? props.overview : null))
const totals = computed(() => ready.value && receivableTotals(ready.value))
const items = computed(() => ready.value?.items ?? [])
const unpaidCount = computed(() => (totals.value ? totals.value.overdueCount + totals.value.notOverdueCount : 0))
const visibleItems = computed(() => items.value.slice(0, INVOICES_VISIBLE))
const invoicesPath = computed(() =>
  invoicesListPath({ buildingId: props.building.id, status: ['issued', 'partial', 'overdue'], allYears: true }))

function roomNames(status: RoomStatus): string {
  const names = props.rooms.filter(room => room.status === status).map(room => room.roomNumber)
  if (!names.length) return ''
  const rest = names.length - ROOM_NAMES_VISIBLE
  return `Phòng ${names.slice(0, ROOM_NAMES_VISIBLE).join(', ')}${rest > 0 ? ` và ${rest} phòng khác` : ''}`
}

interface Cell { key: string, label: string, value: string, hint: string, danger?: boolean, loading: boolean, retry?: () => void }

function retryFrom(event: Event, retry: () => void) {
  parkFocus(event)
  retry()
}

const cells = computed<Cell[]>(() => {
  const o = props.occupancyState === 'ready' ? props.occupancy : null
  const roomsLoading = props.occupancyState === 'loading'
  const roomsFailed = props.occupancyState === 'error'
  const list: Cell[] = [
    {
      key: 'occupancy',
      label: 'Lấp đầy',
      value: formatRateVi(o?.rate ?? null),
      hint: roomsFailed ? 'Không tải được' : o ? `${o.occupied}/${o.total} phòng đang thuê` : 'Chưa có phòng',
      loading: roomsLoading,
      retry: roomsFailed ? () => emit('retryOccupancy') : undefined,
    },
    { key: 'available', label: 'Trống', value: o ? String(o.available) : '—', hint: o ? roomNames('available') : '', loading: roomsLoading },
    { key: 'maintenance', label: 'Bảo trì', value: o ? String(o.maintenance) : '—', hint: o ? roomNames('maintenance') : '', loading: roomsLoading },
  ]
  if (props.receivablesState === 'off') return list
  const t = totals.value
  const financeLoading = props.receivablesState === 'loading'
  const failed = props.receivablesState === 'error'
  list.push(
    {
      key: 'receivable',
      label: 'Còn phải thu',
      value: t ? formatCurrency(t.closingBalanceVnd) : '—',
      hint: failed ? 'Không tải được' : unpaidCount.value > 0 ? `${unpaidCount.value} hóa đơn chưa trả đủ` : 'Đã thu đủ',
      loading: financeLoading,
      retry: failed ? () => emit('retryReceivables') : undefined,
    },
    {
      key: 'overdue',
      label: 'Trong đó quá hạn',
      value: t ? formatCurrency(t.overdueVnd) : '—',
      hint: t && t.overdueCount > 0 ? `${t.overdueCount} hóa đơn` : '',
      danger: !!t && t.overdueVnd > 0,
      loading: financeLoading,
    },
  )
  return list
})
</script>

<template>
  <div class="space-y-4">
    <dl
      class="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ui-border bg-ui-border"
      :class="cells.length === 5 ? 'sm:grid-cols-6 xl:grid-cols-5' : 'sm:grid-cols-3'"
      data-test="building-metrics"
    >
      <div
        v-for="(cell, index) in cells"
        :key="cell.key"
        :data-metric="cell.key"
        tabindex="-1"
        class="min-w-0 bg-ui-surface px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ui-accent/40"
        :class="[
          index === 0 && 'max-sm:col-span-2',
          cells.length === 5 && (index < 3 ? 'sm:col-span-2 xl:col-span-1' : 'sm:col-span-3 xl:col-span-1'),
        ]"
      >
        <dt class="text-xs text-ui-muted">{{ cell.label }}</dt>
        <!-- Same height as the figure and its hint, so nothing below moves when the numbers arrive. -->
        <dd v-if="cell.loading" class="flex flex-col" aria-busy="true">
          <UiSkeleton class="my-1 h-4 w-20 sm:my-1.5" aria-hidden="true" />
          <UiSkeleton class="my-0.5 h-3 w-24 max-w-full" aria-hidden="true" />
          <span class="sr-only">Đang tải</span>
        </dd>
        <dd v-else>
          <span
            class="block whitespace-nowrap text-base font-semibold tabular-nums sm:text-lg"
            :class="cell.danger ? 'text-status-danger' : 'text-ui-primary'"
          >{{ cell.value }}</span>
          <span class="block text-xs text-ui-muted">
            {{ cell.hint }}
            <button
              v-if="cell.retry"
              type="button"
              class="rounded-sm text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
              @click="retryFrom($event, cell.retry)"
            >Thử lại</button>
          </span>
        </dd>
      </div>
    </dl>

    <div class="grid items-start gap-4" :class="receivablesState !== 'off' && 'xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'">
      <UiSurfacePanel
        as="section"
        tabindex="-1"
        aria-labelledby="building-floors-title"
        class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
      >
        <header class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="building-floors-title" class="text-sm font-semibold text-ui-primary">Phòng theo tầng</h2>
          <NuxtLink
            :to="roomsListPath({ buildingId: building.id })"
            class="inline-flex items-center rounded-md border border-ui-border-strong bg-ui-surface px-3 py-1.5 text-xs font-medium text-ui-primary transition-colors hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
          >Xem dạng danh sách</NuxtLink>
        </header>
        <UiSkeleton v-if="roomsState === 'loading'" class="h-56 rounded-lg" aria-busy="true" />
        <div v-else-if="roomsState === 'error'" class="flex flex-wrap items-center gap-3">
          <p class="text-sm text-ui-muted" role="status">Không tải được danh sách phòng.</p>
          <UiButton variant="secondary" size="sm" @click="retryFrom($event, () => emit('retryRooms'))">Thử lại</UiButton>
        </div>
        <UiEmptyState v-else-if="!rooms.length" size="sm" title="Chưa có phòng" description="Thêm phòng để thấy sơ đồ theo tầng.">
          <template v-if="canAddRooms" #action>
            <NuxtLink
              :to="`/dashboard/buildings/${building.slug}/rooms/batch`"
              class="text-sm font-medium text-ui-accent hover:underline"
            >Thêm phòng</NuxtLink>
          </template>
        </UiEmptyState>
        <BuildingFloorMap v-else :rooms="rooms" :items="items" />
      </UiSurfacePanel>

      <div v-if="receivablesState !== 'off'" class="space-y-4">
        <UiSurfacePanel
        as="section"
        tabindex="-1"
        aria-labelledby="building-work-title"
        class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
      >
          <h2 id="building-work-title" class="text-sm font-semibold text-ui-primary">Việc cần xử lý</h2>
          <UiSkeleton v-if="receivablesState === 'loading'" class="mt-3 h-24 rounded-lg" aria-busy="true" />
          <div v-else-if="!totals" class="mt-2 flex flex-wrap items-center gap-3">
            <p class="text-sm text-ui-muted" role="status">Không tải được công nợ.</p>
            <UiButton variant="secondary" size="sm" @click="retryFrom($event, () => emit('retryReceivables'))">Thử lại</UiButton>
          </div>
          <p v-else-if="!visibleItems.length" class="mt-2 text-sm text-ui-muted">Không còn hóa đơn nào phải thu.</p>
          <template v-else>
            <ul class="mt-1 divide-y divide-ui-border">
              <li v-for="item in visibleItems" :key="item.invoiceId"><BillingReceivableItem :item="item" /></li>
            </ul>
            <NuxtLink
              v-if="unpaidCount > visibleItems.length"
              :to="invoicesPath"
              class="mt-2 inline-block rounded-sm text-xs font-medium text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            >Xem cả {{ unpaidCount }} hóa đơn</NuxtLink>
          </template>
        </UiSurfacePanel>

        <UiSurfacePanel v-if="totals && ready" as="section" aria-labelledby="building-ledger-title">
          <h2 id="building-ledger-title" class="mb-2 text-sm font-semibold text-ui-primary">
            Công nợ tháng {{ Number(ready.period.slice(5, 7)) }}
          </h2>
          <BillingReceivableLedger :finance="totals" :period="ready.period" />
        </UiSurfacePanel>
      </div>
    </div>
  </div>
</template>
