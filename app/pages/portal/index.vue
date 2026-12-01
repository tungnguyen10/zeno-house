<script setup lang="ts">
import { portalGreeting } from '~/utils/tenant-portal/greeting'
import { portalDaypart, portalTodayParts } from '~/utils/tenant-portal/home-insights'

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
const today = computed(() => portalTodayParts())
const daypart = computed(() => portalDaypart())

// The entrance plays once per session; returning to the tab shows the settled page.
const entered = useState('portal-home-entered', () => false)
const animateEntrance = !entered.value
onMounted(() => { entered.value = true })

async function refreshAll() {
  await Promise.all([refreshInvoices(), refreshOpenRequests(), refreshActivity()])
  return !bootstrapError.value
}
</script>

<template>
  <PortalPullToRefresh :on-refresh="refreshAll">
    <div class="space-y-5 px-4 py-5 lg:px-8 lg:py-8" :class="{ 'portal-stagger': animateEntrance }">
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
      <div v-if="loading" class="space-y-2 px-1" aria-hidden="true">
        <PortalSkeleton class="h-3 w-24 rounded-md" />
        <PortalSkeleton class="h-7 w-56 max-w-full rounded-md" />
      </div>
      <PortalHomeHero v-else :greeting="greeting" :full-name="profile?.fullName" :today="today" :daypart="daypart" :contract="contract" style="--portal-i: 0" />

      <PortalDebtSummary
        v-if="!loading && financialSummary"
        :summary="financialSummary"
        style="--portal-i: 1"
        @open-invoice="navigateTo(`/portal/invoices/${$event}`)"
        @open-history="navigateTo('/portal/invoices?view=outstanding')"
      />
      <PortalSkeleton v-else-if="loading" variant="statement" />

      <!-- Actions first, then what changed, then the spending reference. -->
      <PortalHomeShortcuts
        v-if="!loading"
        :contact="contract?.managementContact ?? null"
        :open-requests="openRequestCount"
        style="--portal-i: 2"
      />

      <PortalHomeActivity
        v-if="!loading"
        :items="activity"
        :status="activityStatus"
        :open-requests="openRequestCount"
        style="--portal-i: 3"
        @retry="refreshActivity"
      />

      <PortalHomeSpending v-if="!loading" :invoices="invoices" style="--portal-i: 4" />

      <!-- Device notifications come after the money flow so they never interrupt it. -->
      <ClientOnly>
        <PortalPushOptIn v-if="!loading" />
      </ClientOnly>
      </template>
    </div>
  </PortalPullToRefresh>
</template>
