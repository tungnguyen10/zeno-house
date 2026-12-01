<script setup lang="ts">
import { formatCurrencyNumber } from '~/utils/format/currency'
import { formatTimeHHmm, formatViDate } from '~/utils/format/time'

definePageMeta({
  layout: 'tenant',
  pageTransition: { name: 'portal-push', mode: 'out-in' },
})

const route = useRoute()
const id = computed(() => route.params.id as string)

const { setChrome } = usePortalChrome()
setChrome({ title: 'Thông báo', back: '/portal/notifications' })

const { notification, status, error, refresh } = usePortalNotificationDetail(id)
// Bootstrap-backed (shared cache): used only to offer the management contact in the dead end.
const { contract } = usePortalContract()

const receivedAt = computed(() => {
  if (!notification.value) return ''
  const time = `${formatTimeHHmm(notification.value.createdAt)} · ${formatViDate(notification.value.createdAt)}`
  return notification.value.kind === 'announcement.published' ? `Quản lý tòa nhà · ${time}` : time
})

// Live invoice status: an unpaid invoice leads straight to the payment action.
const invoiceAwaitsPayment = computed(() => ['issued', 'partial', 'overdue'].includes(notification.value?.invoice?.status ?? ''))

function openInvoice(invoiceId: string) {
  return navigateTo(`/portal/invoices/${invoiceId}`)
}
</script>

<template>
  <div class="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 lg:px-8 lg:py-8">
    <!-- Loading -->
    <PortalCard v-if="status === 'pending' && !notification" class="space-y-4" role="status" aria-label="Đang tải thông báo">
      <div class="flex items-center gap-3">
        <PortalSkeleton class="size-11 shrink-0 rounded-xl" />
        <div class="flex-1 space-y-2">
          <PortalSkeleton variant="line" class="w-1/3" />
          <PortalSkeleton variant="line" class="h-3 w-1/2" />
        </div>
      </div>
      <PortalSkeleton variant="card" />
    </PortalCard>

    <!-- Error -->
    <PortalEmptyState
      v-else-if="!notification"
      tone="error"
      title="Không mở được thông báo"
      description="Thông báo không tồn tại, không còn thuộc tài khoản này hoặc kết nối bị gián đoạn."
      action-label="Thử lại"
      @action="refresh"
    />

    <PortalCard v-else>
      <div class="flex items-start gap-3">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-portal-accent-soft text-portal-accent">
          <IconBell v-if="notification.kind === 'announcement.published'" class="size-5" aria-hidden="true" />
          <IconReceipt v-else class="size-5" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <h2 class="portal-type-heading text-portal-title [overflow-wrap:anywhere]">{{ notification.title }}</h2>
          <p class="portal-type-caption mt-0.5 text-portal-body">{{ receivedAt }}</p>
        </div>
      </div>

      <div
        v-if="error"
        role="alert"
        class="mt-4 rounded-xl border border-portal-warning/30 bg-portal-warning/10 px-3 py-2 portal-type-body text-portal-warning-ink"
      >
        Chưa cập nhật được thông báo. Thông tin bên dưới có thể chưa mới.
      </div>

      <template v-if="notification.kind === 'announcement.published'">
        <p
          v-if="notification.announcement"
          class="portal-type-body mt-4 whitespace-pre-line border-t border-portal-border pt-4 text-portal-title [overflow-wrap:anywhere]"
        >{{ notification.announcement.body }}</p>
      </template>

      <template v-else-if="notification.invoiceAvailable && notification.invoice">
        <p class="portal-type-body mt-4 text-portal-body">Quản lý đã phát hành hóa đơn kỳ {{ notification.invoice.periodLabel }}.</p>
        <dl class="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-portal-border pt-4">
          <div>
            <dt class="portal-type-caption text-portal-body">Kỳ hóa đơn</dt>
            <dd class="portal-type-body mt-0.5 font-medium text-portal-title">{{ notification.invoice.periodLabel }}</dd>
          </div>
          <div>
            <dt class="portal-type-caption text-portal-body">Mã hóa đơn</dt>
            <dd class="portal-type-body mt-0.5 font-medium text-portal-title [overflow-wrap:anywhere]">{{ notification.invoice.invoiceCode }}</dd>
          </div>
          <div>
            <dt class="portal-type-caption text-portal-body">Tổng hóa đơn</dt>
            <dd class="portal-money mt-0.5 text-lg font-bold leading-6 text-portal-title">
              <span>{{ formatCurrencyNumber(notification.invoice.totalAmount) }}</span><span class="portal-money-unit">₫</span>
            </dd>
          </div>
          <div>
            <dt class="portal-type-caption text-portal-body">Trạng thái</dt>
            <dd class="mt-1"><PortalStatusBadge :status="notification.invoice.status" /></dd>
          </div>
        </dl>
        <PortalButton block class="mt-5" @click="openInvoice(notification.invoice.invoiceId)">
          {{ invoiceAwaitsPayment ? 'Xem và thanh toán' : 'Xem hóa đơn' }}
        </PortalButton>
      </template>

      <div v-else class="mt-4 rounded-xl border border-portal-border bg-portal-surface-muted px-4 py-3">
        <p class="portal-type-body font-semibold text-portal-title">Hóa đơn không còn khả dụng</p>
        <p class="portal-type-caption mt-1 text-portal-body">Nếu cần thêm thông tin về hóa đơn này, hãy gửi yêu cầu cho ban quản lý.</p>
        <PortalManagementContact :contact="contract?.managementContact ?? null" class="mt-2" />
        <NuxtLink
          to="/portal/requests?compose=1"
          class="mt-2 inline-flex min-h-11 items-center gap-1 rounded-md px-1 portal-type-label text-portal-title underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
        >
          Tạo yêu cầu<IconChevronRight class="size-4" aria-hidden="true" />
        </NuxtLink>
      </div>
    </PortalCard>
  </div>
</template>
