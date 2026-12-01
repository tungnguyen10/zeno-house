<script setup lang="ts">
import { chargeLineLabel, groupChargeLines } from '~/utils/billing/charge-groups'
import { portalInvoiceStatementAccent } from '~/utils/constants/portal-status'
import { formatCurrency, formatCurrencyNumber } from '~/utils/format/currency'
import { formatViDate } from '~/utils/format/time'
import { tenantInvoicePaymentProgress } from '~/utils/tenant-portal/invoice-statement'
import { portalDueCountdown, portalInvoiceState } from '~/utils/tenant-portal/invoice-state'
import type { TenantInvoiceDetail, TenantInvoicePayment } from '~/types/tenant-portal'

definePageMeta({
  layout: 'tenant',
  pageTransition: { name: 'portal-push', mode: 'out-in' },
})

const route = useRoute()
const id = computed(() => route.params.id as string)

const { setChrome } = usePortalChrome()
setChrome({ title: 'Chi tiết hóa đơn', back: '/portal/invoices' })

const { invoice, status, error, refresh } = usePortalInvoiceDetail(id)
const { contract } = usePortalContract()
// The tenant's current building contact applies only to invoices of the current contract.
const invoiceContact = computed(() => (
  contract.value?.id === invoice.value?.contractId ? contract.value?.managementContact ?? null : null
))
const toast = usePortalToast()
const paymentCheckSession = usePortalSessionKey('payment-check')
const checking = ref(false)
const checkedAt = ref<string | null>(null)
let checkGeneration = 0
let disposed = false
function invalidatePaymentCheck() {
  checkGeneration++
  checking.value = false
  checkedAt.value = null
}
watch([id, paymentCheckSession], invalidatePaymentCheck, { flush: 'sync' })
onBeforeUnmount(() => { disposed = true; invalidatePaymentCheck() })
const paymentState = computed(() => invoice.value ? portalInvoiceState(invoice.value) : null)
const displayStatus = computed(() => paymentState.value?.displayStatus ?? 'draft')

const chargeGroups = computed(() =>
  invoice.value ? groupChargeLines(invoice.value.charges) : [],
)
const paymentProgress = computed(() =>
  invoice.value
    ? tenantInvoicePaymentProgress(invoice.value.totalAmount, invoice.value.paidAmount)
    : 0,
)
const paymentProgressClass = computed(() => {
  if (displayStatus.value === 'paid') return 'bg-portal-positive'
  if (displayStatus.value === 'overdue') return 'bg-portal-danger'
  return 'bg-portal-accent'
})
const isVoid = computed(() => invoice.value?.status === 'void')
const showOutstandingPayment = computed(() => paymentState.value?.outstanding ?? false)
const showProgress = computed(() => !isVoid.value && showOutstandingPayment.value && (invoice.value?.paidAmount ?? 0) > 0)
const countdown = computed(() => invoice.value ? portalDueCountdown(invoice.value) : null)
const dueText = computed(() => {
  if (!invoice.value?.dueDate) return paymentState.value?.dueLabel ?? ''
  const base = `Hạn thanh toán ${paymentState.value?.dueLabel}`
  return countdown.value ? `${base} (${countdown.value.text})` : base
})
const dueToneClass = computed(() => {
  if (countdown.value?.tone === 'late') return 'text-portal-danger-ink'
  if (countdown.value?.tone === 'soon') return 'text-portal-warning-ink'
  return 'text-portal-body'
})
const roomLabel = computed(() => [
  invoice.value?.roomNumber ? `Phòng ${invoice.value.roomNumber}` : null,
  invoice.value?.buildingName,
].filter(Boolean).join(' · '))
const showPaymentHistory = computed(() => invoice.value?.status === 'paid')
const isInGrace = computed(() => paymentState.value?.inGrace ?? false)
const errorStatusCode = computed(() => (error.value as { statusCode?: number } | null)?.statusCode)
const invoiceUnavailable = computed(() => errorStatusCode.value === 403 || errorStatusCode.value === 404)

async function checkPayment() {
  if (disposed || checking.value || status.value === 'pending') return
  const version = checkGeneration
  const isCurrent = () => !disposed && version === checkGeneration
  checking.value = true
  try {
    await refresh()
    if (!isCurrent()) return
    if (error.value) { toast.error('Chưa kiểm tra được thanh toán. Vui lòng thử lại khi có kết nối.'); return }
    checkedAt.value = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
    if (invoice.value?.status === 'paid') toast.success('Hóa đơn đã được quản lý ghi nhận thanh toán đủ.')
  }
  catch { if (isCurrent()) toast.error('Chưa kiểm tra được thanh toán. Vui lòng thử lại.') }
  finally { if (isCurrent()) checking.value = false }
}

function paymentLabel(payment: TenantInvoicePayment): string {
  if (payment.fundingSource === 'deposit') return 'Khấu trừ tiền cọc'
  if (payment.fundingSource === 'credit') return 'Khấu trừ khoản đã trả trước'
  if (['bank_transfer', 'transfer', 'bank'].includes(payment.method ?? '')) return 'Chuyển khoản'
  if (payment.method === 'cash') return 'Tiền mặt'
  return 'Thanh toán đã ghi nhận'
}

function reportPayment() {
  if (invoice.value) return navigateTo({ path: '/portal/requests', query: { intent: 'payment-report', invoiceId: invoice.value.id } })
}

function chargeLineUnit(chargeType: string): string | null {
  if (chargeType === 'electricity') return 'kWh'
  if (chargeType === 'water') return 'm³'
  return null
}

// One caption per charge: meter range first, then quantity × unit price.
function chargeLineDetail(line: TenantInvoiceDetail['charges'][number]): string {
  const unit = chargeLineUnit(line.chargeType) ?? line.meterReading?.unit ?? ''
  const parts: string[] = []
  if (line.meterReading) {
    parts.push(`Chỉ số ${line.meterReading.previousValue ?? '—'} → ${line.meterReading.currentValue ?? '—'}`)
  }
  if (line.quantity !== 1) {
    parts.push(`${line.quantity}${unit ? `\u00A0${unit}` : ''}\u00A0×\u00A0${formatCurrency(line.unitPrice)}`)
  }
  return parts.join(' · ')
}
</script>

<template>
  <div class="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 lg:max-w-5xl lg:px-8 lg:py-8">
    <!-- Loading -->
    <template v-if="status === 'pending' && !invoice">
      <p class="sr-only" role="status">Đang tải hóa đơn…</p>
      <PortalSkeleton variant="statement" />
      <PortalSkeleton variant="card" class="h-48" />
    </template>

    <!-- Error: a missing invoice is not retried; a connection failure is. -->
    <div v-else-if="!invoice">
      <PortalEmptyState
        v-if="invoiceUnavailable"
        title="Không tìm thấy hóa đơn"
        description="Hóa đơn này không còn thuộc tài khoản của bạn hoặc đã bị gỡ."
      />
      <PortalEmptyState
        v-else
        tone="error"
        title="Không tải được hóa đơn"
        description="Kiểm tra kết nối mạng rồi thử lại."
        action-label="Thử lại"
        @action="refresh"
      />
      <div class="flex justify-center">
        <PortalButton variant="ghost" size="sm" @click="navigateTo('/portal/invoices')">Về danh sách hóa đơn</PortalButton>
      </div>
    </div>

    <template v-else>
      <div v-if="error" role="alert" class="rounded-xl border border-portal-warning/30 bg-portal-warning/10 p-3 portal-type-body text-portal-warning-ink">
        Chưa cập nhật được thông tin. Hãy kiểm tra lại trước khi chuyển khoản.
        <PortalButton variant="secondary" size="sm" class="mt-2" :loading="checking" @click="checkPayment">Thử lại</PortalButton>
      </div>
      <div data-invoice-detail-grid class="grid gap-5 lg:grid-cols-2 lg:items-start">
      <div data-column="payment" class="min-w-0 space-y-5">
      <!-- Summary -->
      <PortalCard aria-label="Thông tin hóa đơn">
        <!-- Header: document identity + status -->
        <div class="flex items-center justify-between gap-3">
          <h2 class="portal-type-title min-w-0 tabular-nums text-portal-title [overflow-wrap:anywhere]">Kỳ {{ String(invoice.periodMonth).padStart(2, '0') }}/{{ invoice.periodYear }}</h2>
          <PortalStatusBadge :status="displayStatus" />
        </div>
        <!-- Metadata: room/building + dates -->
        <p v-if="roomLabel" data-invoice-room class="portal-type-body mt-1 break-words text-portal-title">{{ roomLabel }}</p>
        <p class="portal-type-caption mt-0.5 break-words text-portal-body">
          {{ invoice.invoiceCode }}<template v-if="invoice.issuedAt"> · Phát hành {{ formatViDate(invoice.issuedAt) }}</template>
        </p>

        <!-- Amount: context-aware headline figure -->
        <div class="mt-4 border-t border-portal-border pt-4">
          <p class="portal-type-caption text-portal-body">
            {{ showOutstandingPayment ? 'Còn phải thanh toán' : 'Tổng hóa đơn' }}
          </p>
          <p
            class="portal-money portal-type-display mt-1"
            :class="`portal-money--${portalInvoiceStatementAccent(displayStatus)}`"
          >
            <template v-if="showOutstandingPayment">
              <span>{{ formatCurrencyNumber(invoice.balanceAmount) }}</span><span class="portal-money-unit">₫</span>
            </template>
            <template v-else>
              <span>{{ formatCurrencyNumber(invoice.totalAmount) }}</span><span class="portal-money-unit">₫</span>
            </template>
          </p>
          <p v-if="!isVoid" data-invoice-due class="portal-type-body mt-2 flex items-start gap-1.5" :class="dueToneClass">
            <IconCalendar class="mt-[3px] size-4 shrink-0" aria-hidden="true" />
            <span>{{ dueText }}</span>
          </p>
        </div>

        <div v-if="isInGrace" class="mt-3 rounded-xl border border-portal-warning/30 bg-portal-warning/10 px-3 py-2 portal-type-body text-portal-warning-ink">
          {{ paymentState?.graceLabel }}.
        </div>

        <!-- Payment progress: only once something has been recorded, so an unpaid bill stays one number. -->
        <div v-if="showProgress" class="mt-4 border-t border-portal-border pt-4">
          <div class="flex items-baseline justify-between gap-4">
            <p class="portal-type-body text-portal-body">
              Đã thanh toán <span class="portal-money font-semibold text-portal-positive-ink">{{ formatCurrency(invoice.paidAmount) }}</span>
            </p>
            <p class="portal-type-label tabular-nums text-portal-body">{{ paymentProgress }}%</p>
          </div>
          <div
            role="progressbar"
            aria-label="Tiến độ thanh toán hóa đơn"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="paymentProgress"
            :aria-valuetext="`${paymentProgress}% đã thanh toán`"
            class="mt-2 h-1.5 overflow-hidden rounded-full bg-portal-surface-muted"
          >
            <div
              class="h-full rounded-full"
              :class="paymentProgressClass"
              :style="{ width: `${paymentProgress}%` }"
            />
          </div>
          <p class="portal-type-caption mt-2 text-portal-body">Trên tổng <span class="portal-money">{{ formatCurrency(invoice.totalAmount) }}</span></p>
        </div>
      </PortalCard>

      <!-- Void context -->
      <PortalCard v-if="isVoid">
        <div class="flex items-start gap-3">
          <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-portal-danger/10 text-portal-danger-ink">
            <IconAlertCircle class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h2 class="portal-type-heading text-portal-title">Hóa đơn đã hủy</h2>
            <p class="portal-type-caption mt-1 whitespace-pre-line text-portal-body">
              {{ invoice.voidReason || 'Hóa đơn này không còn hiệu lực thanh toán.' }}
            </p>
          </div>
        </div>
      </PortalCard>

      <!-- Outstanding payment action -->
      <PortalInvoicePaymentInstructions
        v-if="!isVoid && showOutstandingPayment"
        :profile="invoice.invoiceProfile"
        :amount="invoice.balanceAmount"
        mode="outstanding"
        :contact="invoiceContact"
      />

      </div>
      <div data-column="details" class="min-w-0 space-y-5">
      <!-- Charge breakdown -->
      <section v-if="chargeGroups.length" class="space-y-3">
        <h2 class="portal-type-heading px-1 text-portal-title">Chi tiết khoản thu</h2>
        <PortalCard :padded="false" class="overflow-hidden">
          <section v-for="group in chargeGroups" :key="group.key" :aria-label="group.title" class="border-b border-portal-border px-4 py-3 last:border-b-0">
            <h3 class="portal-type-caption font-semibold text-portal-muted">{{ group.title }}</h3>
            <ul class="mt-2 space-y-3">
              <li
                v-for="line in group.lines"
                :key="line.id"
                data-charge-line
                class="flex items-start justify-between gap-4"
              >
                <div class="min-w-0">
                  <p class="portal-type-body text-portal-title">{{ chargeLineLabel(line.chargeType, line.label) }}</p>
                  <p v-if="chargeLineDetail(line)" class="portal-type-caption mt-0.5 text-portal-body">{{ chargeLineDetail(line) }}</p>
                  <p v-if="line.meterReading?.adjusted" class="portal-type-caption mt-0.5 text-portal-warning-ink">
                    Quản lý đã điều chỉnh lượng tính tiền<template v-if="line.meterReading.billableUsage !== null"> còn {{ line.meterReading.billableUsage }} {{ line.meterReading.unit }}</template>.
                  </p>
                </div>
                <span class="portal-money shrink-0 text-sm font-semibold text-portal-title">{{ formatCurrency(line.amount) }}</span>
              </li>
            </ul>
          </section>
          <!-- Grand total: heavier treatment, clear closing row -->
          <div class="flex items-center justify-between gap-3 border-t border-portal-border bg-portal-surface-muted px-4 py-3">
            <span class="portal-type-label text-portal-title">Tổng cộng</span>
            <span class="portal-money text-base font-bold text-portal-title">{{ formatCurrency(invoice.totalAmount) }}</span>
          </div>
        </PortalCard>
      </section>

      <section v-if="invoice.payments?.length" aria-labelledby="portal-payment-history-heading" class="space-y-3">
        <h2 id="portal-payment-history-heading" class="portal-type-heading text-portal-title">Các khoản đã ghi nhận</h2>
        <PortalCard :padded="false">
          <ul class="divide-y divide-portal-border">
            <li v-for="payment in invoice.payments" :key="payment.id" class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3">
              <div class="min-w-0">
                <p class="portal-type-body font-medium text-portal-title">{{ paymentLabel(payment) }}</p>
                <p class="portal-type-caption mt-1 text-portal-body">{{ formatViDate(payment.paidAt) }}</p>
              </div>
              <p class="portal-money portal-type-label text-portal-positive-ink">{{ formatCurrency(payment.amount) }}</p>
            </li>
          </ul>
        </PortalCard>
      </section>

      <!-- Settled payment history -->
      <PortalInvoicePaymentInstructions
        v-if="!isVoid && showPaymentHistory"
        :profile="invoice.invoiceProfile"
        :amount="invoice.balanceAmount"
        mode="history"
        :contact="invoiceContact"
      />

      <!-- Notes -->
      <PortalCard v-if="invoice.notes">
        <p class="portal-type-label text-portal-body">Ghi chú</p>
        <p class="portal-type-body mt-1 whitespace-pre-line text-portal-title">{{ invoice.notes }}</p>
      </PortalCard>
      </div>
      </div>

      <!-- Pinned payment actions: the tab bar is hidden on pushed screens, so this owns the bottom edge. -->
      <section
        v-if="showOutstandingPayment"
        data-payment-actions
        aria-labelledby="portal-payment-check-heading"
        class="sticky bottom-0 z-20 -mx-4 -mb-5 border-t border-portal-border bg-portal-surface/95 px-4 py-3 backdrop-blur-md lg:-mx-8 lg:-mb-8 lg:px-8"
      >
        <h2 id="portal-payment-check-heading" class="sr-only">Bạn đã chuyển khoản?</h2>
        <p v-if="checkedAt" role="status" class="portal-type-caption mb-2 text-center text-portal-body">
          Đã kiểm tra lúc {{ checkedAt }}. Số đã trả cập nhật khi quản lý ghi nhận.
        </p>
        <div class="mx-auto flex max-w-xl gap-2">
          <PortalButton class="min-w-0 flex-1" :loading="checking || status === 'pending'" @click="checkPayment">
            <IconRefresh class="size-4 max-[359px]:hidden" aria-hidden="true" />Kiểm tra thanh toán
          </PortalButton>
          <PortalButton variant="secondary" aria-label="Yêu cầu đối chiếu" class="shrink-0" @click="reportPayment">Đối chiếu</PortalButton>
        </div>
      </section>
    </template>
  </div>
</template>
