<script setup lang="ts">
import type { ReceivableTotals } from '~/utils/billing/receivables'
import { parkFocus } from '~/utils/dom/park-focus'
import { formatCurrency } from '~/utils/format/currency'
import { formatRateVi } from '~/utils/format/percent'

const props = defineProps<{
  state: 'loading' | 'error' | 'ready'
  totals: ReceivableTotals | null
  /** YYYY-MM. */
  period: string
  /** Share of this month's invoices already paid; null when nothing was invoiced. */
  collectionRate: number | null
}>()

const emit = defineEmits<{ retry: [] }>()

function retry(event: Event) {
  parkFocus(event)
  emit('retry')
}

const notOverdueVnd = computed(() => (props.totals ? props.totals.closingBalanceVnd - props.totals.overdueVnd : 0))
const overdueShare = computed(() =>
  props.totals && props.totals.closingBalanceVnd > 0 ? (props.totals.overdueVnd / props.totals.closingBalanceVnd) * 100 : 0)
</script>

<template>
  <UiSurfacePanel
    as="section"
    tabindex="-1"
    data-dashboard-card="receivables"
    aria-labelledby="dashboard-receivables-title"
    class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
  >
    <h2 id="dashboard-receivables-title" class="text-sm font-semibold text-ui-primary">Còn phải thu</h2>

    <div v-if="state === 'loading'" class="mt-3 grid gap-6 sm:grid-cols-2" aria-busy="true">
      <UiSkeleton class="h-32 rounded-lg" />
      <UiSkeleton class="h-32 rounded-lg" />
    </div>

    <div v-else-if="state === 'error' || !totals" class="mt-1">
      <p class="text-2xl font-semibold text-ui-muted" aria-hidden="true">—</p>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <p class="text-sm text-ui-muted" role="status">Không tải được công nợ.</p>
        <UiButton variant="secondary" size="sm" @click="retry">Thử lại</UiButton>
      </div>
    </div>

    <div v-else class="mt-1 grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <div>
        <p class="text-2xl font-semibold tabular-nums text-ui-primary" data-test="receivables-total">
          {{ formatCurrency(totals.closingBalanceVnd) }}
        </p>
        <template v-if="totals.closingBalanceVnd > 0">
          <div class="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-ui-border" aria-hidden="true">
            <div class="bg-status-danger" :style="{ width: `${overdueShare}%` }" />
            <div class="flex-1 bg-status-warning" />
          </div>
          <dl class="mt-3 space-y-1.5 text-sm">
            <div class="flex items-baseline justify-between gap-3">
              <dt class="inline-flex items-center gap-2 text-ui-primary">
                <span class="h-2 w-2 rounded-full bg-status-danger" aria-hidden="true" />Trong đó quá hạn
              </dt>
              <dd
                class="whitespace-nowrap font-medium tabular-nums"
                :class="totals.overdueVnd > 0 ? 'text-status-danger' : 'text-ui-primary'"
              >{{ formatCurrency(totals.overdueVnd) }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-3">
              <dt class="inline-flex items-center gap-2 text-ui-primary">
                <span class="h-2 w-2 rounded-full bg-status-warning" aria-hidden="true" />Chưa quá hạn
              </dt>
              <dd class="whitespace-nowrap font-medium tabular-nums text-ui-primary">{{ formatCurrency(notOverdueVnd) }}</dd>
            </div>
          </dl>
        </template>
        <p v-else class="mt-2 text-sm text-ui-muted">Không còn khoản nào phải thu.</p>
      </div>
      <div>
        <BillingReceivableLedger :finance="totals" :period="period" />
        <p v-if="collectionRate !== null" class="mt-2 text-xs text-ui-muted" data-test="collection-rate">
          Hóa đơn tháng {{ Number(period.slice(5, 7)) }} đã thu {{ formatRateVi(collectionRate) }}.
        </p>
      </div>
    </div>
  </UiSurfacePanel>
</template>
