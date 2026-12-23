<script setup lang="ts">
import type { BuildingBreakdownEntry, BuildingRoomStats } from '~/types/dashboard'
import type { ReceivablesOverview } from '~/types/finance'
import type { ReceivablesState } from '~/composables/useReceivables'
import { receivableTotals, type ReceivableTotals } from '~/utils/billing/receivables'
import { buildingOptionLabel } from '~/utils/building-label'
import { formatCurrency } from '~/utils/format/currency'
import { formatRateVi } from '~/utils/format/percent'
import { buildingPath } from '~/utils/routes/operational'

const props = defineProps<{
  buildings: BuildingBreakdownEntry[]
  overview: ReceivablesOverview | null
  receivablesState: ReceivablesState
  /** YYYY-MM. */
  period: string
}>()

interface Row {
  id: string
  name: string
  to: string | null
  rooms: BuildingRoomStats
  rate: string
  finance: ReceivableTotals | null
}

function toRow(id: string, name: string, to: string | null, rooms: BuildingRoomStats, finance: ReceivableTotals | null): Row {
  return { id, name, to, rooms, rate: formatRateVi(rooms.total > 0 ? rooms.occupied / rooms.total : null), finance }
}

const showFinance = computed(() => props.receivablesState !== 'off')
const month = computed(() => Number(props.period.slice(5, 7)))
const ready = computed(() => (props.receivablesState === 'ready' ? props.overview : null))

const rows = computed<Row[]>(() => {
  const list = props.buildings.map(b =>
    toRow(b.id, buildingOptionLabel(b), buildingPath(b), b.rooms, ready.value && receivableTotals(ready.value, b.id)))
  if (list.length < 2) return list
  const rooms: BuildingRoomStats = { total: 0, available: 0, occupied: 0, maintenance: 0 }
  for (const row of list) for (const key of Object.keys(rooms) as (keyof BuildingRoomStats)[]) rooms[key] += row.rooms[key]
  return [...list, toRow('total', 'Tổng', null, rooms, ready.value && receivableTotals(ready.value))]
})

/** An unknown amount is a dash, never 0. */
function money(row: Row, key: 'netCollectedVnd' | 'closingBalanceVnd' | 'overdueVnd'): string {
  return row.finance ? formatCurrency(row.finance[key]) : '—'
}
const isOverdue = (row: Row) => (row.finance?.overdueVnd ?? 0) > 0
</script>

<template>
  <UiSurfacePanel as="section" data-dashboard-section="buildings" aria-labelledby="dashboard-buildings-title">
    <h2 id="dashboard-buildings-title" class="text-sm font-semibold text-ui-primary">Theo tòa</h2>

    <UiEmptyState v-if="!rows.length" size="sm" title="Chưa có tòa nhà" description="Thêm tòa nhà để xem số liệu theo tòa." />

    <template v-else>
      <div class="mt-2 hidden overflow-x-auto lg:block">
        <table class="w-full text-sm tabular-nums">
          <thead class="text-xs text-ui-muted">
            <tr class="border-b border-ui-border">
              <th scope="col" class="py-2 pr-3 text-left font-medium">Tòa</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Lấp đầy</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Đang thuê</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Trống</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Bảo trì</th>
              <template v-if="showFinance">
                <th scope="col" class="px-3 py-2 text-right font-medium">Đã thu tháng {{ month }}</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Còn phải thu</th>
                <th scope="col" class="py-2 pl-3 text-right font-medium">Trong đó quá hạn</th>
              </template>
            </tr>
          </thead>
          <tbody class="divide-y divide-ui-border">
            <tr v-for="row in rows" :key="row.id" :data-row="row.id" class="text-ui-primary" :class="!row.to && 'font-semibold'">
              <th scope="row" class="max-w-56 py-3 pr-3 text-left font-medium" :class="!row.to && 'font-semibold'">
                <NuxtLink
                  v-if="row.to"
                  :to="row.to"
                  class="block truncate rounded-sm hover:text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
                >{{ row.name }}</NuxtLink>
                <template v-else>{{ row.name }}</template>
              </th>
              <td class="px-3 py-3 text-right" :class="row.to && 'font-medium'">{{ row.rate }}</td>
              <td class="px-3 py-3 text-right">{{ row.rooms.occupied }}/{{ row.rooms.total }}</td>
              <td class="px-3 py-3 text-right">{{ row.rooms.available }}</td>
              <td class="px-3 py-3 text-right">{{ row.rooms.maintenance }}</td>
              <template v-if="showFinance">
                <td class="whitespace-nowrap px-3 py-3 text-right">{{ money(row, 'netCollectedVnd') }}</td>
                <td class="whitespace-nowrap px-3 py-3 text-right" :class="row.to && 'font-medium'">{{ money(row, 'closingBalanceVnd') }}</td>
                <td class="whitespace-nowrap py-3 pl-3 text-right" :class="isOverdue(row) && 'text-status-danger'">{{ money(row, 'overdueVnd') }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>

      <ul class="mt-1 divide-y divide-ui-border lg:hidden">
        <li v-for="row in rows" :key="row.id" class="py-3 last:pb-0">
          <div class="flex items-baseline justify-between gap-3 text-sm font-medium text-ui-primary">
            <NuxtLink
              v-if="row.to"
              :to="row.to"
              class="min-w-0 truncate rounded-sm underline decoration-ui-border-strong underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            >{{ row.name }}</NuxtLink>
            <span v-else class="font-semibold">{{ row.name }}</span>
            <span class="shrink-0 tabular-nums">{{ row.rate }}</span>
          </div>
          <p class="mt-0.5 text-xs tabular-nums text-ui-muted">
            {{ row.rooms.occupied }}/{{ row.rooms.total }} đang thuê · {{ row.rooms.available }} trống · {{ row.rooms.maintenance }} bảo trì
          </p>
          <dl v-if="showFinance" class="mt-2 space-y-1 text-xs tabular-nums">
            <div class="flex justify-between gap-3"><dt class="text-ui-muted">Đã thu tháng {{ month }}</dt><dd class="text-ui-primary">{{ money(row, 'netCollectedVnd') }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-ui-muted">Còn phải thu</dt><dd class="font-medium text-ui-primary">{{ money(row, 'closingBalanceVnd') }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-ui-muted">Trong đó quá hạn</dt><dd :class="isOverdue(row) ? 'text-status-danger' : 'text-ui-primary'">{{ money(row, 'overdueVnd') }}</dd></div>
          </dl>
        </li>
      </ul>
    </template>
  </UiSurfacePanel>
</template>
