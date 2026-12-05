<script setup lang="ts">
import { computed } from 'vue'
import type { ProfitSharingPeriod } from '~/types/profit-sharing'
import { formatCurrency } from '~/utils/format/currency'
import { formatDateOnlyVi } from '~/utils/format/date-only'
import { formatBpPercent } from '~/utils/profit-sharing/split'

const props = defineProps<{
  view: ProfitSharingPeriod | null
  loading: boolean
  error: string | null
  canManage: boolean
  canLock: boolean
  canRecord: boolean
  busy: boolean
}>()
const emit = defineEmits<{
  'edit-plan': []
  'lock': []
  'relock': []
  'record': [shareholderId: string]
  'void': [distributionId: string]
  'retry': []
}>()

const allocation = computed(() => props.view?.allocation ?? null)
const figures = computed(() => allocation.value ?? props.view?.preview ?? null)
const cashNet = computed(() => props.view?.preview?.cashNet ?? null)
const reserveEstimated = computed(() => !allocation.value && !!props.view?.preview?.reserveAccrualIsEstimated)
const cashBelowDistributable = computed(() =>
  figures.value !== null && cashNet.value !== null && cashNet.value < figures.value.distributable,
)

const status = computed(() => {
  if (props.view?.report.reopenedAfterAllocation) return { label: 'Báo cáo đã thay đổi', variant: 'warning' as const }
  if (allocation.value) return { label: 'Đã chốt số', variant: 'success' as const }
  return { label: 'Tạm tính', variant: 'neutral' as const }
})

const rows = computed(() => {
  const view = props.view
  if (!view) return []
  const balances = new Map(view.balances.map(balance => [balance.shareholderId, balance]))
  const lines = allocation.value?.lines ?? view.preview?.lines ?? []
  return lines.map(line => ({ ...line, balance: balances.get(line.shareholderId) ?? null }))
})

const distributions = computed(() =>
  [...(props.view?.distributions ?? [])].sort((a, b) =>
    b.paidDate.localeCompare(a.paidDate) || b.createdAt.localeCompare(a.createdAt)),
)

const stale = computed(() => Boolean(props.view?.report.reopenedAfterAllocation))
const reportClosed = computed(() => props.view?.report.status === 'closed')
const rowGrid = 'sm:grid sm:grid-cols-[minmax(0,1.6fr)_5rem_repeat(3,minmax(0,1fr))_9.5rem] sm:items-center sm:gap-3'
const visible = computed(() => props.loading || !!props.error || !!props.view)
</script>

<template>
  <UiSection v-if="visible" title="Chia lợi nhuận" class="mt-4">
    <template #actions>
      <UiBadge v-if="view" :variant="status.variant">{{ status.label }}</UiBadge>
      <template v-if="view">
        <UiButton
          v-if="canManage && view.plan"
          size="sm" variant="secondary" data-test="profit-edit-plan"
          :disabled="busy" @click="emit('edit-plan')"
        >
          Đổi tỷ lệ
        </UiButton>
        <UiButton
          v-if="canLock && allocation && reportClosed"
          size="sm" variant="secondary" data-test="profit-relock"
          :disabled="busy" @click="emit('relock')"
        >
          Chốt lại
        </UiButton>
        <UiButton
          v-if="canLock && !allocation && view.plan && reportClosed"
          size="sm" data-test="profit-lock"
          :disabled="busy" @click="emit('lock')"
        >
          Chốt số chia
        </UiButton>
      </template>
    </template>

    <div v-if="loading" class="space-y-2">
      <UiSkeleton class="h-16 w-full" />
      <UiSkeleton class="h-24 w-full" />
    </div>

    <div v-else-if="error" class="space-y-2">
      <UiAlert severity="danger">{{ error }}</UiAlert>
      <UiButton size="sm" variant="secondary" data-test="profit-retry" @click="emit('retry')">Thử lại</UiButton>
    </div>

    <UiEmptyState
      v-else-if="view && !view.plan"
      size="sm" title="Chưa có tỷ lệ chia cho tháng này"
      description="Thiết lập tỷ lệ chia lợi nhuận giữa các cổ đông để xem số được chia."
    >
      <template #action>
        <UiButton v-if="canManage" size="sm" data-test="profit-edit-plan" @click="emit('edit-plan')">
          Thiết lập tỷ lệ
        </UiButton>
      </template>
    </UiEmptyState>

    <template v-else-if="view && figures">
      <UiAlert v-if="view.report.reopenedAfterAllocation" severity="warning">
        Báo cáo đã thay đổi sau khi chốt số chia. Cần chốt lại số chia trước khi ghi nhận khoản chi mới.
      </UiAlert>
      <UiAlert v-if="cashBelowDistributable" severity="warning">
        Tiền thu thực tế trong tháng thấp hơn số được chia.
      </UiAlert>

      <UiMetricGrid :cols="cashNet !== null ? 4 : 3">
        <UiMetric
          label="Lợi nhuận theo doanh thu"
          :value="formatCurrency(figures.profitBasis)"
          hint="Doanh thu trừ tổng chi phí của báo cáo tháng"
        />
        <UiMetric
          label="Trích quỹ dự phòng"
          :value="formatCurrency(figures.reserveAccrual)"
          :caption="reserveEstimated ? 'Ước tính' : undefined"
          hint="Khoản trích quỹ dự phòng của tháng, trừ khỏi lợi nhuận trước khi chia"
        />
        <UiMetric
          label="Lợi nhuận được chia"
          :value="formatCurrency(figures.distributable)"
          tone="accent"
          hint="Lợi nhuận theo doanh thu − trích quỹ dự phòng"
        />
        <UiMetric
          v-if="cashNet !== null"
          label="Dòng tiền ròng trong tháng"
          :value="formatCurrency(cashNet)"
          :tone="cashBelowDistributable ? 'warning' : 'default'"
          hint="Chỉ để tham khảo: tiền thực thu trong tháng sau khi trừ tiền hoàn"
        />
      </UiMetricGrid>

      <div role="table" aria-label="Phân chia theo cổ đông">
        <div
          role="row" :class="rowGrid"
          class="sr-only border-b border-ui-border px-1 pb-2 text-xs font-medium text-ui-muted sm:not-sr-only"
        >
          <span role="columnheader">Người nhận</span>
          <span role="columnheader" class="text-right">Tỷ lệ</span>
          <span role="columnheader" class="text-right">Được chia</span>
          <span role="columnheader" class="text-right">Đã chi</span>
          <span role="columnheader" class="text-right">Còn lại</span>
          <span role="columnheader" class="sr-only">Thao tác</span>
        </div>
        <div class="divide-y divide-ui-border" role="rowgroup">
          <div
            v-for="row in rows" :key="row.shareholderId" role="row"
            :class="rowGrid" class="space-y-1 px-1 py-2.5 sm:space-y-0"
          >
            <div role="cell" class="min-w-0">
              <p class="break-words text-sm font-medium text-ui-primary">{{ row.displayName }}</p>
              <p v-if="row.isRemainderRecipient" class="text-[11px] text-ui-muted">nhận phần lẻ</p>
            </div>
            <p role="cell" class="flex justify-between text-sm text-ui-muted sm:block sm:text-right">
              <span class="sm:hidden" aria-hidden="true">Tỷ lệ</span>
              <span class="tabular-nums">{{ formatBpPercent(row.ratioBp) }}</span>
            </p>
            <p role="cell" class="flex justify-between text-sm sm:block sm:text-right">
              <span class="text-ui-muted sm:hidden" aria-hidden="true">Được chia</span>
              <span class="tabular-nums text-ui-primary">{{ formatCurrency(row.amount) }}</span>
            </p>
            <p role="cell" class="flex justify-between text-sm sm:block sm:text-right">
              <span class="text-ui-muted sm:hidden" aria-hidden="true">Đã chi</span>
              <span class="tabular-nums text-ui-muted">{{ row.balance ? formatCurrency(row.balance.distributed) : '—' }}</span>
            </p>
            <p role="cell" class="flex justify-between text-sm sm:block sm:text-right">
              <span class="text-ui-muted sm:hidden" aria-hidden="true">Còn lại</span>
              <span class="tabular-nums text-ui-primary">{{ row.balance ? formatCurrency(row.balance.remaining) : '—' }}</span>
            </p>
            <div role="cell" class="flex justify-end">
              <UiButton
                v-if="canRecord && allocation && !stale && row.balance && row.balance.remaining > 0"
                size="sm" variant="secondary" data-test="profit-record"
                :aria-label="`Ghi nhận đã chi cho ${row.displayName}`"
                :disabled="busy" @click="emit('record', row.shareholderId)"
              >
                Ghi nhận đã chi
              </UiButton>
            </div>
          </div>
        </div>
      </div>

      <p v-if="!allocation && !reportClosed" class="text-xs text-ui-muted">
        Chốt báo cáo tháng trước khi chốt số chia.
      </p>
      <p v-else-if="!allocation && !canLock" class="text-xs text-ui-muted">
        Quản trị viên sẽ chốt số chia cho tháng này.
      </p>

      <div v-if="distributions.length" class="space-y-1.5">
        <p class="text-xs font-medium text-ui-muted">Các lần đã chi</p>
        <ul class="divide-y divide-ui-border rounded-xl border border-ui-border bg-ui-surface">
          <li
            v-for="item in distributions" :key="item.id"
            class="flex items-center justify-between gap-3 px-3.5 py-2"
          >
            <div class="min-w-0 flex-1">
              <p class="break-words text-sm" :class="item.voidedAt ? 'text-ui-muted' : 'text-ui-primary'">
                {{ item.displayName }}
                <span class="text-ui-muted">· {{ formatDateOnlyVi(item.paidDate) }}</span>
              </p>
              <p v-if="item.method || item.reference" class="break-words text-[11px] text-ui-muted">
                {{ [item.method, item.reference].filter(Boolean).join(' · ') }}
              </p>
              <p v-if="item.voidedAt" class="break-words text-xs text-ui-muted">Đã hủy: {{ item.voidReason }}</p>
            </div>
            <span
              class="shrink-0 text-sm font-medium tabular-nums"
              :class="item.voidedAt ? 'text-ui-muted line-through' : 'text-ui-primary'"
            >
              {{ formatCurrency(item.amount) }}
            </span>
            <UiButton
              v-if="canRecord && !item.voidedAt"
              size="sm" variant="ghost" data-test="profit-void"
              :aria-label="`Hủy khoản chi ${formatCurrency(item.amount)} cho ${item.displayName}`"
              :disabled="busy" @click="emit('void', item.id)"
            >
              Hủy
            </UiButton>
          </li>
        </ul>
      </div>

      <details v-if="view.history.length" class="text-sm" data-test="profit-history">
        <summary class="cursor-pointer text-xs font-medium text-ui-muted">Lần chốt trước ({{ view.history.length }})</summary>
        <ul class="mt-2 divide-y divide-ui-border rounded-xl border border-ui-border bg-ui-surface">
          <li v-for="old in view.history" :key="old.id" class="flex flex-wrap items-baseline justify-between gap-x-3 px-3.5 py-2">
            <span class="text-xs text-ui-muted">
              {{ old.supersededAt ? formatDateOnlyVi(old.supersededAt.slice(0, 10)) : '' }}
              <template v-if="old.supersedeReason"> · {{ old.supersedeReason }}</template>
            </span>
            <span class="text-sm tabular-nums text-ui-primary">{{ formatCurrency(old.distributable) }}</span>
          </li>
        </ul>
      </details>
    </template>
  </UiSection>
</template>
