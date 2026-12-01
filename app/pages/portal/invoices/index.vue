<script setup lang="ts">
import { portalInvoiceStatementAccent } from '~/utils/constants/portal-status'
import { formatCurrency, formatCurrencyNumber } from '~/utils/format/currency'
import { formatViDate } from '~/utils/format/time'
import { buildPortalFinancialOverview } from '~/utils/tenant-portal/financial-overview'
import { groupTenantInvoicesByYear } from '~/utils/tenant-portal/invoice-statement'
import { portalInvoiceState } from '~/utils/tenant-portal/invoice-state'
import type { TenantInvoiceListItem } from '~/types/tenant-portal'

definePageMeta({
  layout: 'tenant',
  // Tab roots switch instantly: the most frequent navigation should never wait on motion.
  pageTransition: false,
})

const route = useRoute()
const { setChrome } = usePortalChrome()
setChrome({ title: 'Hóa đơn', back: null })

const { outstanding, history, loaded, refresh } = usePortalInvoiceGroups()
const pending = computed(() => outstanding.status.value === 'pending' || history.status.value === 'pending')
const error = computed(() => outstanding.error.value || history.error.value)
const total = computed(() => outstanding.total.value + history.total.value)

async function pullRefresh() {
  await refresh()
  return !error.value
}

function withState(invoices: TenantInvoiceListItem[]) {
  return invoices.map(invoice => ({ ...invoice, displayState: portalInvoiceState(invoice) }))
}

// Each group reads its own list state so one pending list never shows the other's empty copy.
function groupFlags(list: { status: { value: string }, items: { value: unknown[] }, error: { value: unknown } }) {
  const empty = list.items.value.length === 0
  return {
    loading: list.status.value === 'pending' && empty,
    settledEmpty: list.status.value !== 'pending' && !list.error.value && empty,
  }
}

// Both groups render through one row template; plain values keep refs unwrapped in the template.
const groups = computed(() => [
  {
    key: 'outstanding',
    title: 'Cần thanh toán',
    emptyText: 'Không có hóa đơn cần thanh toán.',
    showEnd: false,
    ...groupFlags(outstanding),
    sections: outstanding.items.value.length
      ? [{ year: null as number | null, invoices: withState(outstanding.items.value) }]
      : [],
    hasMore: outstanding.hasMore.value,
    loadingMore: outstanding.loadingMore.value,
    loadMoreError: outstanding.loadMoreError.value,
    loadMore: outstanding.loadMore,
  },
  {
    key: 'history',
    title: 'Lịch sử',
    emptyText: 'Chưa có hóa đơn đã thanh toán hoặc đã hủy.',
    showEnd: true,
    ...groupFlags(history),
    sections: groupTenantInvoicesByYear(history.items.value)
      .map(group => ({ year: group.year as number | null, invoices: withState(group.invoices) })),
    hasMore: history.hasMore.value,
    loadingMore: history.loadingMore.value,
    loadMoreError: history.loadMoreError.value,
    loadMore: history.loadMore,
  },
])

const financialOverview = computed(() => buildPortalFinancialOverview(loaded.value, 6))

let scrollPending = route.query.view === 'outstanding'
async function scrollToOutstanding() {
  if (!scrollPending || !loaded.value.length) return
  await nextTick()
  const target = document.querySelector('[data-invoice-group="outstanding"]')
  if (!target) return
  scrollPending = false
  target.scrollIntoView({ block: 'start' })
}
onMounted(scrollToOutstanding)
watch(() => loaded.value.length, scrollToOutstanding)
</script>

<template>
  <PortalPullToRefresh :on-refresh="pullRefresh">
    <div class="space-y-6 px-4 py-5 lg:px-8 lg:py-8">
      <div class="flex min-h-11 items-center justify-between gap-3">
        <p class="portal-type-body min-w-0 text-portal-body" aria-live="polite">
          <template v-if="pending && !loaded.length">Đang tải hóa đơn…</template>
          <template v-else-if="!error">
            {{ total }} hóa đơn<template v-if="loaded.length < total"> · đang hiển thị {{ loaded.length }}</template>
          </template>
        </p>
        <PortalButton variant="ghost" size="sm" class="-mr-3 shrink-0" :loading="pending" @click="refresh">
          <IconRefresh v-if="!pending" class="size-4" aria-hidden="true" />Làm mới
        </PortalButton>
      </div>

      <!-- Loading: rows mirror the real ledger row so content does not jump. -->
      <PortalCard v-if="pending && !loaded.length" :padded="false" class="overflow-hidden" aria-busy="true">
        <div
          v-for="n in 6"
          :key="n"
          data-ledger-skeleton
          class="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-3 border-b border-portal-border px-4 py-4 last:border-b-0 md:grid-cols-[5rem_minmax(0,1fr)_minmax(11rem,auto)] md:items-center md:gap-x-5 md:px-5"
        >
          <div class="space-y-1.5">
            <PortalSkeleton class="h-3 w-8 rounded-md" />
            <PortalSkeleton class="h-6 w-7 rounded-md" />
          </div>
          <div class="space-y-2">
            <PortalSkeleton class="h-4 w-2/3 rounded-md" />
            <PortalSkeleton class="h-3 w-1/2 rounded-md" />
            <PortalSkeleton class="h-3 w-3/4 rounded-md" />
          </div>
          <PortalSkeleton class="col-span-2 mt-3 h-6 w-1/3 justify-self-end rounded-md md:col-span-1 md:mt-0" />
        </div>
      </PortalCard>

      <!-- Error -->
      <PortalEmptyState
        v-else-if="error"
        tone="error"
        title="Không tải được hóa đơn"
        description="Đã xảy ra lỗi khi tải danh sách hóa đơn."
        action-label="Thử lại"
        @action="refresh"
      />

      <!-- Empty -->
      <PortalEmptyState
        v-else-if="loaded.length === 0"
        title="Chưa có hóa đơn"
        description="Hóa đơn của bạn sẽ xuất hiện tại đây khi được phát hành."
      />

      <!-- List -->
      <div v-else class="space-y-8">
        <section
          v-for="group in groups"
          :key="group.key"
          :data-invoice-group="group.key"
          class="scroll-mt-20 space-y-3"
        >
          <h2 class="portal-type-heading px-1 text-portal-title">{{ group.title }}</h2>
          <!-- Group loading: compact rows, so the empty copy never shows while the list is fetching. -->
          <div v-if="group.loading" data-group-loading aria-busy="true" class="overflow-hidden rounded-2xl border border-portal-border bg-portal-surface shadow-[var(--portal-elevation-resting)]">
            <p class="sr-only" role="status">Đang tải hóa đơn…</p>
            <div v-for="n in 2" :key="n" class="space-y-2 border-b border-portal-border px-4 py-4 last:border-b-0">
              <PortalSkeleton class="h-4 w-2/3 rounded-md" />
              <PortalSkeleton class="h-3 w-1/2 rounded-md" />
            </div>
          </div>
          <p v-else-if="group.settledEmpty" class="portal-type-body px-1 text-portal-body">{{ group.emptyText }}</p>

          <section
            v-for="section in group.sections"
            :key="section.year ?? 'all'"
            :data-invoice-year="section.year ?? undefined"
            class="space-y-2"
          >
            <h3 v-if="section.year" class="portal-type-label px-1 text-portal-body">{{ section.year }}</h3>
            <PortalCard :padded="false" class="overflow-hidden">
              <NuxtLink
                v-for="invoice in section.invoices"
                :key="invoice.id"
                :data-invoice-row="invoice.id"
                :to="`/portal/invoices/${invoice.id}`"
                class="group block w-full border-b border-portal-border px-4 py-4 text-left transition-colors last:border-b-0 [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none md:px-5"
              >
                <div class="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-3 md:grid-cols-[5rem_minmax(0,1fr)_minmax(11rem,auto)_auto] md:items-center md:gap-x-5">
                  <div class="self-start md:self-center">
                    <p class="portal-type-caption uppercase tracking-wider text-portal-muted">Tháng</p>
                    <p class="portal-type-title mt-0.5 tabular-nums text-portal-title">
                      {{ String(invoice.periodMonth).padStart(2, '0') }}
                    </p>
                  </div>

                  <div class="min-w-0">
                    <p class="portal-type-label truncate text-portal-title">{{ invoice.invoiceCode }}</p>
                    <p v-if="invoice.dueDate" class="portal-type-caption mt-1 text-portal-body">
                      Hạn thanh toán {{ formatViDate(invoice.dueDate) }}
                    </p>
                    <p v-else class="portal-type-caption mt-1 text-portal-body">{{ invoice.displayState.dueLabel }}</p>
                    <p class="portal-type-caption mt-1 text-portal-body">
                      Tổng {{ formatCurrency(invoice.totalAmount) }}
                      <span aria-hidden="true"> · </span>
                      Đã trả {{ formatCurrency(invoice.paidAmount) }}
                    </p>
                  </div>

                  <div class="col-span-2 row-start-3 mt-3 flex items-end justify-between gap-3 border-t border-portal-border pt-3 md:col-span-1 md:col-start-auto md:row-start-auto md:mt-0 md:block md:border-0 md:pt-0 md:text-right">
                    <p class="portal-type-caption text-portal-body">
                      {{ invoice.status === 'void' ? 'Giá trị trước khi hủy' : invoice.displayState.outstanding ? 'Còn phải thanh toán' : 'Tổng hóa đơn' }}
                    </p>
                    <p
                      class="portal-money text-lg font-bold leading-6 md:mt-0.5"
                      :class="invoice.status === 'void' ? 'text-portal-body' : `portal-money--${invoice.displayState.overdue ? 'overdue' : portalInvoiceStatementAccent(invoice.status)}`"
                    >
                      <span>{{ formatCurrencyNumber(invoice.displayState.outstanding ? invoice.balanceAmount : invoice.totalAmount) }}</span><span class="portal-money-unit">₫</span>
                    </p>
                  </div>

                  <div
                    data-invoice-status
                    class="col-start-2 row-start-2 mt-2 flex min-w-0 items-center gap-2 md:col-start-auto md:row-start-auto md:mt-0 md:justify-end"
                  >
                    <PortalStatusBadge :status="invoice.displayState.overdue ? 'overdue' : invoice.status" />
                    <IconChevronRight
                      class="size-4 text-portal-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </NuxtLink>
            </PortalCard>
          </section>

          <p
            v-if="group.loadMoreError"
            role="alert"
            class="rounded-xl border border-portal-danger/25 bg-portal-danger/5 px-4 py-3 text-center portal-type-body text-portal-danger-ink"
          >
            {{ group.loadMoreError }}
          </p>
          <PortalButton
            v-if="group.hasMore"
            variant="secondary"
            block
            :loading="group.loadingMore"
            @click="group.loadMore"
          >
            Tải thêm hóa đơn
          </PortalButton>
          <p v-else-if="group.showEnd && group.sections.length" class="portal-type-caption text-center text-portal-muted">
            Đã hiển thị toàn bộ hóa đơn.
          </p>
        </section>

        <!-- Financial overview -->
        <section v-if="financialOverview.labels.length >= 2" class="flex flex-col gap-3">
          <h2 class="portal-type-heading text-portal-title">Chi phí gần đây</h2>
          <PortalCard>
            <PortalSpendingChart :invoices="loaded" />
            <p class="portal-type-caption mt-3 text-portal-body">{{ `Theo ${loaded.length} hóa đơn đã tải, tối đa 6 tháng` }}</p>
            <!-- Integrated finance metrics -->
            <div class="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] divide-x divide-portal-border border-t border-portal-border pt-4">
              <div class="min-w-0 pr-3">
                <p class="portal-type-caption text-portal-body">Bình quân mỗi tháng</p>
                <p class="portal-money mt-1 whitespace-nowrap text-sm font-semibold text-portal-title sm:text-base">
                  <span>{{ formatCurrencyNumber(financialOverview.averageMonthlyAmount) }}</span><span class="portal-money-unit">₫</span>
                </p>
              </div>
              <div class="min-w-0 pl-3">
                <p class="portal-type-caption text-portal-body">Tỷ lệ đã thanh toán</p>
                <p class="portal-money mt-1 text-sm font-semibold text-portal-positive-ink sm:text-base">
                  {{ financialOverview.paidRatio }}%
                </p>
              </div>
            </div>
          </PortalCard>
        </section>
      </div>
    </div>
  </PortalPullToRefresh>
</template>
