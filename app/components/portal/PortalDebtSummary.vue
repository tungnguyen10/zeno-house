<script setup lang="ts">
import type { TenantPortalBootstrap } from '~/types/tenant-portal'
import { formatCurrency, formatCurrencyNumber } from '~/utils/format/currency'
import { portalDueCountdown, portalInvoiceState } from '~/utils/tenant-portal/invoice-state'
import { portalTermProgress } from '~/utils/tenant-portal/home-insights'

const props = defineProps<{ summary: TenantPortalBootstrap['financialSummary'] }>()
const emit = defineEmits<{ (e: 'openInvoice', id: string): void; (e: 'openHistory'): void }>()
const next = computed(() => props.summary.nextInvoice)
const nextState = computed(() => next.value ? portalInvoiceState(next.value) : null)
const countdown = computed(() => next.value ? portalDueCountdown(next.value) : null)
const single = computed(() => props.summary.outstandingCount === 1 && next.value !== null)
const overdue = computed(() => props.summary.overdueCount > 0)

function periodOf(invoice: { periodMonth: number; periodYear: number }) {
  return `${String(invoice.periodMonth).padStart(2, '0')}/${invoice.periodYear}`
}

const title = computed(() => single.value && next.value
  ? `Hóa đơn tháng ${periodOf(next.value)}`
  : `Tổng còn phải thanh toán · ${props.summary.outstandingCount} hóa đơn`)

const dueToneClass = computed(() => {
  if (countdown.value?.tone === 'late') return 'text-portal-danger-ink'
  if (countdown.value?.tone === 'soon') return 'text-portal-warning-ink'
  return 'text-portal-body'
})
// How much of the issue → due window has passed; mirrors the countdown text visually.
const dueWindow = computed(() => next.value ? portalTermProgress(next.value.issuedAt, next.value.dueDate) : null)
const dueMeterClass = computed(() => {
  if (countdown.value?.tone === 'late') return 'bg-portal-danger'
  if (countdown.value?.tone === 'soon') return 'bg-portal-warning'
  return 'bg-portal-accent'
})

// Several unpaid invoices belong in the list; a single one opens directly.
function onCta() {
  if (props.summary.outstandingCount > 1 || !next.value) emit('openHistory')
  else emit('openInvoice', next.value.id)
}
</script>

<template>
  <section aria-labelledby="portal-debt-heading">
    <h2 id="portal-debt-heading" class="sr-only">Công nợ cần xử lý</h2>
    <div
      v-if="summary.outstandingCount > 0"
      data-debt-card
      class="relative isolate overflow-hidden rounded-2xl border p-4"
      :class="overdue ? 'border-portal-danger/25 bg-portal-danger/5' : 'border-portal-accent/15 bg-portal-accent-soft'"
    >
      <span
        aria-hidden="true"
        data-debt-glow
        class="pointer-events-none absolute -right-16 -top-20 -z-10 size-56 rounded-full blur-2xl"
        :class="overdue ? 'bg-portal-danger/15' : 'bg-portal-accent/20'"
      />
      <div class="flex items-start gap-3">
        <span
          aria-hidden="true"
          class="flex size-11 shrink-0 items-center justify-center rounded-full bg-portal-surface"
          :class="overdue ? 'text-portal-danger-ink' : 'text-portal-accent'"
        >
          <IconReceipt class="size-5" />
        </span>
        <div class="min-w-0 flex-1">
          <p data-debt-title class="portal-type-body font-medium text-portal-title">{{ title }}</p>
          <p
            data-debt-figure
            class="portal-money portal-type-display mt-0.5 break-words"
            :class="overdue ? 'portal-money--overdue' : 'portal-money--due'"
          >
            <span>{{ formatCurrencyNumber(summary.outstandingAmount) }}</span><span class="portal-money-unit">₫</span>
          </p>
        </div>
      </div>
      <div class="mt-3 space-y-1 border-t border-portal-border/60 pt-3">
        <p v-if="!single && next" class="portal-type-body text-portal-body">
          Gần nhất: kỳ {{ periodOf(next) }} còn <span class="portal-money font-medium text-portal-title">{{ formatCurrency(next.balanceAmount) }}</span>
        </p>
        <p v-if="next && nextState" data-debt-due class="portal-type-body flex items-start gap-1.5" :class="dueToneClass">
          <IconCalendar class="mt-[3px] size-4 shrink-0" aria-hidden="true" />
          <span v-if="countdown">Hạn thanh toán: {{ nextState.dueLabel }} ({{ countdown.text }})</span>
          <span v-else>{{ nextState.dueLabel }}</span>
        </p>
        <div v-if="dueWindow && countdown" data-debt-due-meter aria-hidden="true" class="ml-[22px] mt-1.5 h-1.5 overflow-hidden rounded-full bg-portal-surface">
          <div class="portal-meter-fill h-full rounded-full" :class="dueMeterClass" :style="{ width: `${Math.max(4, dueWindow.percent)}%` }" />
        </div>
        <p v-if="nextState?.graceLabel" class="portal-type-caption text-portal-warning-ink">{{ nextState.graceLabel }}.</p>
        <p v-if="overdue && !single" class="portal-type-body text-portal-danger-ink">
          Trong đó {{ summary.overdueCount }} hóa đơn quá hạn: {{ formatCurrency(summary.overdueAmount) }}.
        </p>
      </div>
      <PortalButton data-debt-cta block size="lg" class="mt-4" @click="onCta">Thanh toán ngay</PortalButton>
    </div>
    <PortalCard v-else>
      <div class="flex items-center gap-3">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-portal-positive/10 text-portal-positive-ink" aria-hidden="true"><IconCheckSmall class="size-5" /></span>
        <div class="min-w-0">
          <p class="portal-type-body font-semibold text-portal-title">Không có khoản cần thanh toán</p>
          <p class="portal-type-caption mt-0.5 text-portal-body">Các khoản đã được cập nhật theo ghi nhận của quản lý.</p>
        </div>
      </div>
    </PortalCard>
  </section>
</template>
