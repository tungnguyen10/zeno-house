<script setup lang="ts">
import type { ReceivableItem } from '~/types/finance'
import type { ReceivableTotals } from '~/utils/billing/receivables'
import { formatCurrency } from '~/utils/format/currency'
import { invoicesListPath } from '~/utils/routes/context'

const VISIBLE = 5

const props = defineProps<{
  items: ReceivableItem[]
  totals: ReceivableTotals
  /** Null = the whole scope. */
  buildingId: string | null
  /** The invoice list has no data-scope filter; when it can hold more buildings, the link names no count. */
  listMayDiffer?: boolean
}>()

const groups = computed(() => [
  {
    key: 'overdue',
    label: 'Quá hạn',
    amount: props.totals.overdueVnd,
    count: props.totals.overdueCount,
    items: props.items.filter(i => i.overdue).slice(0, VISIBLE),
    empty: 'Không có hóa đơn quá hạn.',
    danger: true,
  },
  {
    key: 'open',
    label: 'Chưa quá hạn',
    amount: props.totals.closingBalanceVnd - props.totals.overdueVnd,
    count: props.totals.notOverdueCount,
    items: props.items.filter(i => !i.overdue).slice(0, VISIBLE),
    empty: 'Không có hóa đơn nào đang chờ thu.',
    danger: false,
  },
])
const overduePath = computed(() => invoicesListPath({ buildingId: props.buildingId, status: ['overdue'], allYears: true }))
// The server sends only a few rows per group; this is the way to the rest.
const unpaidPath = computed(() =>
  invoicesListPath({ buildingId: props.buildingId, status: ['issued', 'partial', 'overdue'], allYears: true }))
const overdueLinkLabel = computed(() =>
  props.listMayDiffer ? 'Mở hóa đơn quá hạn' : `Mở ${props.totals.overdueCount} hóa đơn quá hạn`)
</script>

<template>
  <UiSurfacePanel as="section" data-dashboard-section="invoices" aria-labelledby="dashboard-invoices-title">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="dashboard-invoices-title" class="text-sm font-semibold text-ui-primary">Hóa đơn cần thu</h2>
      <NuxtLink
        v-if="totals.overdueCount > 0"
        :to="overduePath"
        data-test="open-overdue"
        class="inline-flex items-center rounded-md border border-ui-border-strong bg-ui-surface px-3 py-1.5 text-xs font-medium text-ui-primary transition-colors hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
      >{{ overdueLinkLabel }}</NuxtLink>
    </header>

    <div class="mt-3 grid gap-x-10 gap-y-5 lg:grid-cols-2">
      <section v-for="group in groups" :key="group.key" :data-test="`invoices-${group.key}`" class="min-w-0">
        <div class="flex items-baseline justify-between gap-3 border-b border-ui-border pb-2 text-sm font-medium">
          <h3 :class="group.danger && group.count > 0 ? 'text-status-danger' : 'text-ui-primary'">{{ group.label }}</h3>
          <span
            class="whitespace-nowrap tabular-nums"
            :class="group.danger && group.count > 0 ? 'text-status-danger' : 'text-ui-primary'"
          >{{ formatCurrency(group.amount) }}</span>
        </div>
        <ul v-if="group.items.length" class="divide-y divide-ui-border">
          <li v-for="item in group.items" :key="item.invoiceId">
            <BillingReceivableItem :item="item" :show-building="buildingId === null" />
          </li>
        </ul>
        <p v-else class="py-3 text-sm text-ui-muted">{{ group.empty }}</p>
        <p v-if="group.count > group.items.length" class="border-t border-ui-border pt-2 text-xs text-ui-muted">
          Và {{ group.count - group.items.length }} hóa đơn khác.
          <NuxtLink
            v-if="group.key === 'open'"
            :to="unpaidPath"
            data-test="open-unpaid"
            class="rounded-sm font-medium text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
          >Xem hóa đơn chưa trả đủ</NuxtLink>
        </p>
      </section>
    </div>
  </UiSurfacePanel>
</template>
