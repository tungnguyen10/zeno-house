<script setup lang="ts">
import { portalGreeting } from '~/utils/tenant-portal/greeting'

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
  financialSummary,
  status: invoiceStatus,
  error: bootstrapError,
  refresh: refreshInvoices,
} = usePortalInvoices()
const { count: openRequestCount, refresh: refreshOpenRequests } = usePortalOpenRequestCount()
const { items: activity, status: activityStatus, refresh: refreshActivity } = usePortalRecentActivity()

const loading = computed(
  () => !profile.value && (profileStatus.value === 'pending'
    || contractStatus.value === 'pending'
    || invoiceStatus.value === 'pending'),
)
const greeting = computed(() => portalGreeting())

async function refreshAll() {
  await Promise.all([refreshInvoices(), refreshOpenRequests(), refreshActivity()])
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
      <!-- Greeting -->
      <div v-if="loading" class="flex items-center gap-3" aria-hidden="true">
        <div class="flex-1 space-y-2">
          <PortalSkeleton class="h-4 w-32 rounded-md" />
          <PortalSkeleton class="h-7 w-52 max-w-full rounded-md" />
        </div>
        <PortalSkeleton variant="avatar" />
      </div>
      <PortalHomeHero v-else :greeting="greeting" :full-name="profile?.fullName" />

      <PortalDebtSummary
        v-if="!loading && financialSummary"
        :summary="financialSummary"
        @open-invoice="navigateTo(`/portal/invoices/${$event}`)"
        @open-history="navigateTo('/portal/invoices?view=outstanding')"
      />
      <PortalSkeleton v-else-if="loading" variant="statement" />

      <PortalHomeRoomCard v-if="!loading" :contract="contract" />
      <PortalSkeleton v-else variant="card" />

      <PortalHomeShortcuts
        v-if="!loading"
        :contact="contract?.managementContact ?? null"
        :open-requests="openRequestCount"
      />

      <PortalHomeActivity
        v-if="!loading"
        :items="activity"
        :status="activityStatus"
        :open-requests="openRequestCount"
        @retry="refreshActivity"
      />

      <!-- Device notifications come after the money flow so they never interrupt it. -->
      <ClientOnly>
        <PortalPushOptIn v-if="!loading" />
      </ClientOnly>
      </template>
    </div>
  </PortalPullToRefresh>
</template>
