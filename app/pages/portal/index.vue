<script setup lang="ts">
import { portalInvoiceStatementAccent } from '~/utils/constants/portal-status'
import { formatCurrency, formatCurrencyNumber } from '~/utils/format/currency'
import { buildPortalFinancialOverview } from '~/utils/tenant-portal/financial-overview'
import { portalGreeting } from '~/utils/tenant-portal/greeting'
import { portalInvoiceState } from '~/utils/tenant-portal/invoice-state'

definePageMeta({
  layout: 'tenant',
  // Tab roots switch instantly: the most frequent navigation should never wait on motion.
  pageTransition: false,
})

const { setChrome } = usePortalChrome()
setChrome({ title: 'Zeno House', back: null })

const { profile, status: profileStatus } = usePortalProfile()
const { contract, status: contractStatus } = usePortalContract()
const {
  invoices,
  latest,
  financialSummary,
  status: invoiceStatus,
  error: bootstrapError,
  refresh: refreshInvoices,
} = usePortalInvoices()

const loading = computed(
  () => !profile.value && (profileStatus.value === 'pending'
    || contractStatus.value === 'pending'
    || invoiceStatus.value === 'pending'),
)
const financialOverview = computed(() =>
  buildPortalFinancialOverview(invoices.value, 6),
)
const latestState = computed(() => latest.value ? portalInvoiceState(latest.value) : null)
const showLatest = computed(() => latest.value && latest.value.id !== financialSummary.value?.nextInvoice?.id)

const greeting = computed(() => portalGreeting())

async function refreshAll() {
  await refreshInvoices()
  return !bootstrapError.value
}
</script>

<template>
  <PortalPullToRefresh :on-refresh="refreshAll">
    <div class="space-y-5 px-4 py-5 lg:px-8 lg:py-8">
      <PortalEmptyState
        v-if="!loading && bootstrapError"
        tone="error"
        title="Không tải được trang chủ"
        description="Không thể tải thông tin phòng và hóa đơn. Kiểm tra kết nối rồi thử lại."
        action-label="Thử lại"
        @action="refreshAll"
      />

      <template v-else>
      <p v-if="loading" class="sr-only" role="status">Đang tải trang chủ…</p>
      <!-- Identity hero: compact room keycard (room, building, greeting) -->
      <section>
        <PortalSkeleton v-if="loading" variant="card" />
        <PortalCard
          v-else
          :to="contract ? '/portal/room' : undefined"
          class="flex items-center gap-3"
        >
          <div class="min-w-0 flex-1">
            <!-- Room keycard header -->
            <div v-if="contract" class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <p class="min-w-0 break-words text-xl font-semibold leading-7 text-portal-title">
                Phòng {{ contract.roomNumber }}
              </p>
              <span
                v-if="contract.assignmentRole === 'roommate'"
                class="rounded-full bg-portal-accent-soft px-2 py-0.5 portal-type-caption font-semibold text-portal-accent"
              >
                Người ở cùng
              </span>
            </div>
            <p v-else class="portal-type-body font-semibold text-portal-title">Chưa có nơi ở đang hoạt động.</p>
            <!-- Room keycard identity footer -->
            <p class="portal-type-caption mt-0.5 truncate text-portal-body">
              <template v-if="contract">{{ contract.buildingName }} · </template>{{ greeting }}, {{ profile?.fullName ?? 'Người thuê' }}
            </p>
            <p
              v-if="contract?.assignmentRole === 'roommate' && contract.primaryTenantName"
              class="portal-type-caption mt-0.5 truncate text-portal-body"
            >
              Người đứng hợp đồng: {{ contract.primaryTenantName }}
            </p>
          </div>
          <IconChevronRight
            v-if="contract"
            class="h-4 w-4 shrink-0 text-portal-muted"
            aria-hidden="true"
          />
        </PortalCard>
      </section>

      <PortalDebtSummary
        v-if="!loading && financialSummary"
        :summary="financialSummary"
        @open-invoice="navigateTo(`/portal/invoices/${$event}`)"
        @open-history="navigateTo('/portal/invoices')"
      />
      <PortalSkeleton v-else-if="loading" variant="statement" />

      <ClientOnly>
        <PortalPushOptIn v-if="!loading" />
      </ClientOnly>

      <!-- Latest history is secondary to unresolved balances across all periods. -->
      <section v-if="!loading && (showLatest || !latest)" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="portal-type-heading text-portal-title">Hóa đơn gần đây</h2>
          <NuxtLink to="/portal/invoices" class="portal-type-label inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent">
            Xem tất cả<IconChevronRight class="size-4" aria-hidden="true" />
          </NuxtLink>
        </div>
        <PortalCard
          v-if="showLatest && latest && latestState"
          :to="`/portal/invoices/${latest.id}`"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="portal-type-label text-portal-title">Kỳ {{ String(latest.periodMonth).padStart(2, '0') }}/{{ latest.periodYear }}</p>
              <p class="portal-type-caption mt-1 break-words text-portal-body">{{ latest.invoiceCode }}</p>
            </div>
            <PortalStatusBadge :status="latestState.displayStatus" />
          </div>
          <p
            class="portal-money mt-3 text-xl font-semibold"
            :class="latest.status === 'void' ? 'text-portal-body' : `portal-money--${portalInvoiceStatementAccent(latestState.displayStatus)}`"
          ><span>{{ formatCurrencyNumber(latest.totalAmount) }}</span><span class="portal-money-unit">₫</span></p>
          <p class="portal-type-caption mt-1 text-portal-body">Đã trả {{ formatCurrency(latest.paidAmount) }}</p>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-portal-border pt-3">
            <p class="portal-type-caption text-portal-body">{{ latest.status === 'void' ? 'Hóa đơn đã hủy' : latestState.outstanding ? latestState.dueLabel : 'Đã hoàn tất' }}</p>
            <span class="portal-type-label inline-flex items-center gap-1 text-portal-accent">Xem chi tiết<IconChevronRight class="size-4" aria-hidden="true" /></span>
          </div>
        </PortalCard>
        <p v-else-if="!latest" class="portal-type-body text-portal-body">Hóa đơn sẽ xuất hiện tại đây khi được phát hành.</p>
      </section>

      <!-- Financial overview -->
      <section v-if="!loading && financialOverview.labels.length >= 2" class="flex flex-col gap-3">
        <h2 class="portal-type-heading text-portal-title">Chi phí gần đây</h2>
        <PortalCard>
          <PortalSpendingChart :invoices="invoices" />
          <p class="portal-type-caption mt-3 text-portal-body">Theo các hóa đơn đã tải, tối đa 6 tháng hiển thị.</p>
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
      </template>
    </div>
  </PortalPullToRefresh>
</template>
