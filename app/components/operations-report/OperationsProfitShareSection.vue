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

const reportClosed = computed(() => props.view?.report.status === 'closed')
const rowGrid = 'md:grid md:grid-cols-[minmax(0,1.6fr)_5rem_repeat(3,minmax(0,1fr))_8.5rem] md:items-center md:gap-3'
</script>

<template>
  <UiSurfacePanel as="section" density="compact" class="mt-4 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h2 class="text-base font-semibold text-ui-primary">Chia lợi nhuận</h2>
        <UiBadge v-if="view" :variant="status.variant">{{ status.label }}</UiBadge>
      </div>
      <div v-if="view" class="flex flex-wrap items-center gap-2">
        <UiButton
          v-if="canManage && view.plan"
          size="sm" variant="secondary" data-test="profit-edit-plan"
          :disabled="busy" @click="emit('edit-plan')"
        >
          Đổi tỷ lệ
        </UiButton>
        <UiButton
          v-if="canLock && allocation"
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
      </div>
    </div>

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
        Báo cáo đã thay đổi sau khi chốt số chia. Kiểm tra lại và chốt lại nếu cần.
      </UiAlert>
      <UiAlert v-if="cashBelowDistributable" severity="warning">
        Tiền thu thực tế trong tháng thấp hơn số được chia.
      </UiAlert>

      <dl class="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-ui-border px-3.5 py-3 md:grid-cols-4">
        <div>
          <dt class="text-xs text-ui-muted">Lợi nhuận theo doanh thu</dt>
          <dd class="mt-0.5 text-sm font-medium tabular-nums text-ui-primary">{{ formatCurrency(figures.profitBasis) }}</dd>
        </div>
        <div>
          <dt class="flex items-center gap-1.5 text-xs text-ui-muted">
            Trích quỹ dự phòng
            <UiBadge v-if="reserveEstimated" variant="warning">Ước tính</UiBadge>
          </dt>
          <dd class="mt-0.5 text-sm font-medium tabular-nums text-ui-primary">{{ formatCurrency(figures.reserveAccrual) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-ui-muted">Lợi nhuận được chia</dt>
          <dd class="mt-0.5 text-base font-semibold tabular-nums text-ui-primary">{{ formatCurrency(figures.distributable) }}</dd>
        </div>
        <div v-if="cashNet !== null">
          <dt class="text-xs text-ui-muted">Dòng tiền ròng trong tháng</dt>
          <dd class="mt-0.5 text-sm font-medium tabular-nums" :class="cashBelowDistributable ? 'text-status-warning' : 'text-ui-primary'">
            {{ formatCurrency(cashNet) }}
          </dd>
        </div>
      </dl>

      <div>
        <div
          :class="rowGrid"
          class="hidden border-b border-ui-border px-1 pb-2 text-xs font-medium text-ui-muted"
          aria-hidden="true"
        >
          <span>Người nhận</span>
          <span class="text-right">Tỷ lệ</span>
          <span class="text-right">Được chia</span>
          <span class="text-right">Đã chi</span>
          <span class="text-right">Còn lại</span>
          <span />
        </div>
        <ul class="divide-y divide-ui-border">
          <li v-for="row in rows" :key="row.shareholderId" :class="rowGrid" class="space-y-1 px-1 py-2.5 md:space-y-0">
            <div class="min-w-0">
              <p class="break-words text-sm font-medium text-ui-primary">{{ row.displayName }}</p>
              <p v-if="row.isRemainderRecipient" class="text-[11px] text-ui-muted">nhận phần lẻ</p>
            </div>
            <p class="flex justify-between text-sm text-ui-muted md:block md:text-right">
              <span class="md:hidden">Tỷ lệ</span>
              <span class="tabular-nums">{{ formatBpPercent(row.ratioBp) }}</span>
            </p>
            <p class="flex justify-between text-sm md:block md:text-right">
              <span class="text-ui-muted md:hidden">Được chia</span>
              <span class="tabular-nums text-ui-primary">{{ formatCurrency(row.amount) }}</span>
            </p>
            <p class="flex justify-between text-sm md:block md:text-right">
              <span class="text-ui-muted md:hidden">Đã chi</span>
              <span class="tabular-nums text-ui-muted">{{ row.balance ? formatCurrency(row.balance.distributed) : '—' }}</span>
            </p>
            <p class="flex justify-between text-sm md:block md:text-right">
              <span class="text-ui-muted md:hidden">Còn lại</span>
              <span class="tabular-nums text-ui-primary">{{ row.balance ? formatCurrency(row.balance.remaining) : '—' }}</span>
            </p>
            <div class="flex justify-end">
              <UiButton
                v-if="canRecord && allocation && row.balance && row.balance.remaining > 0"
                size="sm" variant="secondary" data-test="profit-record"
                :disabled="busy" @click="emit('record', row.shareholderId)"
              >
                Ghi nhận đã chi
              </UiButton>
            </div>
          </li>
        </ul>
      </div>

      <p v-if="!allocation && !reportClosed" class="text-xs text-ui-muted">
        Chốt báo cáo tháng trước khi chốt số chia.
      </p>
      <p v-else-if="!allocation && !canLock" class="text-xs text-ui-muted">
        Quản trị viên sẽ chốt số chia cho tháng này.
      </p>

      <div v-if="distributions.length" class="space-y-1.5">
        <h3 class="text-xs font-medium text-ui-muted">Các lần đã chi</h3>
        <ul class="divide-y divide-ui-border rounded-lg border border-ui-border">
          <li
            v-for="item in distributions" :key="item.id"
            class="flex items-center justify-between gap-3 px-3.5 py-2"
            :class="item.voidedAt ? 'opacity-60' : ''"
          >
            <div class="min-w-0 flex-1">
              <p class="break-words text-sm text-ui-primary">
                {{ item.displayName }}
                <span class="text-ui-muted">· {{ formatDateOnlyVi(item.paidDate) }}</span>
              </p>
              <p v-if="item.method || item.reference" class="break-words text-[11px] text-ui-muted">
                {{ [item.method, item.reference].filter(Boolean).join(' · ') }}
              </p>
              <p v-if="item.voidedAt" class="break-words text-xs text-ui-muted">Đã hủy: {{ item.voidReason }}</p>
            </div>
            <span class="shrink-0 text-sm font-medium tabular-nums text-ui-primary" :class="item.voidedAt ? 'line-through' : ''">
              {{ formatCurrency(item.amount) }}
            </span>
            <UiButton
              v-if="canRecord && !item.voidedAt"
              size="sm" variant="ghost" data-test="profit-void"
              :disabled="busy" @click="emit('void', item.id)"
            >
              Hủy
            </UiButton>
          </li>
        </ul>
      </div>

      <details v-if="view.history.length" class="text-sm">
        <summary class="cursor-pointer text-xs font-medium text-ui-muted">Lần chốt trước ({{ view.history.length }})</summary>
        <ul class="mt-2 divide-y divide-ui-border rounded-lg border border-ui-border">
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
  </UiSurfacePanel>
</template>
