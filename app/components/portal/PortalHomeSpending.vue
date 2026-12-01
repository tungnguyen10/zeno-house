<script setup lang="ts">
import type { TenantInvoiceListItem } from '~/types/tenant-portal'
import { formatCurrencyNumber } from '~/utils/format/currency'
import { buildPortalFinancialOverview } from '~/utils/tenant-portal/financial-overview'
import { portalMonthTrend } from '~/utils/tenant-portal/home-insights'

const props = defineProps<{ invoices: TenantInvoiceListItem[] }>()

const overview = computed(() => buildPortalFinancialOverview(props.invoices, 6))
const trend = computed(() => portalMonthTrend(overview.value.totalAmounts))
const latestLabel = computed(() => overview.value.labels.at(-1) ?? '')
const deltaText = computed(() => {
  const delta = trend.value?.deltaPercent
  if (delta === null || delta === undefined) {
    return trend.value ? `tháng trước ${formatCurrencyNumber(trend.value.previousAverage)} ₫` : null
  }
  if (delta === 0) return 'bằng bình quân các tháng trước'
  return `${delta > 0 ? 'cao' : 'thấp'} hơn ${Math.abs(delta)}% so với bình quân`
})
</script>

<template>
  <section v-if="trend" data-home-spending aria-labelledby="portal-home-spending-heading" class="rounded-2xl border border-portal-border bg-portal-surface p-4 shadow-[var(--portal-elevation-resting)]">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 id="portal-home-spending-heading" class="portal-type-label text-portal-body">Chi phí gần đây</h2>
        <p class="portal-money mt-1 text-xl font-bold leading-7 text-portal-title">
          <span>{{ formatCurrencyNumber(trend.current) }}</span><span class="portal-money-unit">₫</span>
        </p>
        <p data-home-spending-trend class="portal-type-caption text-portal-body">
          Tháng {{ latestLabel }}<template v-if="deltaText">, {{ deltaText }}</template>
        </p>
      </div>
      <NuxtLink
        to="/portal/invoices"
        class="portal-type-label -mr-1 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-1 text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
      >
        Hóa đơn<IconChevronRight class="size-4" aria-hidden="true" />
      </NuxtLink>
    </div>
    <PortalSpendingChart :invoices="invoices" compact :height="72" class="mt-3" />
    <p class="portal-type-caption mt-2 text-portal-muted">Theo {{ overview.invoices.length }} hóa đơn đã tải, tối đa 6 tháng</p>
  </section>
</template>
