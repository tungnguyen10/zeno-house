<script setup lang="ts">
import type { ChartData, ChartOptions, TooltipItem } from 'chart.js'
import '~/utils/chart-registration'
import { Bar } from 'vue-chartjs'
import type { TenantInvoiceListItem } from '~/types/tenant-portal'
import { usePortalChartTheme } from '~/composables/tenant-portal/usePortalChartTheme'
import { formatCurrency, formatCurrencyCompact } from '~/utils/format/currency'
import { buildPortalFinancialOverview } from '~/utils/tenant-portal/financial-overview'

const props = defineProps<{
  invoices: TenantInvoiceListItem[]
  /** How many recent periods to show (default 6) */
  limit?: number
  /** Chart canvas height in pixels (default 144) */
  height?: number
  /** Axis-free sparkline: the newest month is accented, earlier months are muted. */
  compact?: boolean
}>()

const overview = computed(() =>
  buildPortalFinancialOverview(props.invoices, props.limit ?? 6),
)
const { palette, animationDuration } = usePortalChartTheme()

const hasData = computed(() => overview.value.invoices.length > 0)

const chartData = computed<ChartData<'bar'>>(() => ({
  labels: overview.value.labels,
  datasets: [
    {
      label: 'Tổng hóa đơn theo tháng',
      data: overview.value.totalAmounts,
      borderColor: palette.value.accent,
      borderWidth: 0,
      backgroundColor: props.compact
        ? overview.value.totalAmounts.map((_, index, all) => index === all.length - 1 ? palette.value.accent : palette.value.accentSoft)
        : palette.value.accent,
      borderRadius: 6,
      borderSkipped: 'bottom',
      maxBarThickness: 28,
    },
  ],
}))

const chartOptions = computed<ChartOptions<'bar'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: props.compact ? animationDuration.value * 2 : animationDuration.value },
  // The compact sparkline is a glance; its numbers live in the text alternative below.
  events: props.compact ? [] : undefined,
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      enabled: !props.compact,
      backgroundColor: palette.value.surfaceDeep,
      titleColor: palette.value.title,
      bodyColor: palette.value.body,
      borderColor: palette.value.border,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      callbacks: {
        label: (ctx: TooltipItem<'bar'>) =>
          `${ctx.dataset.label}: ${formatCurrency(Number(ctx.parsed.y))}`,
      },
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { color: palette.value.muted, font: { size: 11 } },
      border: { color: palette.value.border, display: !props.compact },
    },
    y: {
      display: !props.compact,
      beginAtZero: true,
      grid: { color: palette.value.border },
      ticks: {
        color: palette.value.muted,
        font: { size: 11 },
        maxTicksLimit: 4,
        callback: (value: number | string) => formatCurrencyCompact(Number(value)),
      },
      border: { display: false },
    },
  },
}))

const heightPx = computed(() => `${props.height ?? 144}px`)
const chartSummary = computed(() => {
  const first = overview.value.labels[0]
  const last = overview.value.labels.at(-1)
  if (!first || !last) return ''

  return `${first} đến ${last}: các cột thể hiện tổng tiền hóa đơn của từng tháng.`
})
</script>

<template>
  <ClientOnly>
    <div v-if="hasData" class="w-full">
      <div aria-hidden="true" :style="{ height: heightPx }">
        <Bar :data="chartData" :options="chartOptions" />
      </div>
      <!-- A table ignores the 1px sr-only width and widens the scroll area, so clip it in a div. -->
      <div class="sr-only">
        <table>
          <caption data-test="chart-summary">{{ chartSummary }}</caption>
          <thead>
            <tr><th scope="col">Tháng</th><th scope="col">Tổng hóa đơn</th></tr>
          </thead>
          <tbody>
            <tr v-for="(label, index) in overview.labels" :key="label" data-test="chart-row">
              <th scope="row">{{ label }}</th>
              <td>{{ formatCurrency(overview.totalAmounts[index] ?? 0) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p v-else class="portal-type-caption py-4 text-center text-portal-body">Chưa có dữ liệu</p>
    <template #fallback>
      <div class="w-full animate-pulse rounded-xl bg-portal-surface-muted motion-reduce:animate-none" aria-hidden="true" :style="{ height: heightPx }" />
    </template>
  </ClientOnly>
</template>
