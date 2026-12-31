<script setup lang="ts">
import type { BuildingFinance } from '~/types/finance'
import { formatCurrency } from '~/utils/format/currency'

const props = defineProps<{
  finance: Pick<BuildingFinance, 'openingBalanceVnd' | 'netBilledVnd' | 'netCollectedVnd' | 'closingBalanceVnd'>
  /** YYYY-MM. */
  period: string
}>()

const month = computed(() => Number(props.period.slice(5, 7)))
const reconciles = computed(() => props.finance.closingBalanceVnd
  === props.finance.openingBalanceVnd + props.finance.netBilledVnd - props.finance.netCollectedVnd)
</script>

<template>
  <div>
    <dl class="divide-y divide-ui-border border-t border-ui-border text-sm">
      <div class="flex items-baseline justify-between gap-3 py-2">
        <dt class="text-ui-muted">Nợ từ kỳ trước</dt>
        <dd class="whitespace-nowrap tabular-nums text-ui-primary">{{ formatCurrency(finance.openingBalanceVnd) }}</dd>
      </div>
      <div class="flex items-baseline justify-between gap-3 py-2">
        <dt class="text-ui-muted">+ Phát sinh tháng {{ month }}</dt>
        <dd class="whitespace-nowrap tabular-nums text-ui-primary">{{ formatCurrency(finance.netBilledVnd) }}</dd>
      </div>
      <div class="flex items-baseline justify-between gap-3 py-2">
        <dt class="text-ui-muted">− Đã thu trong tháng {{ month }}</dt>
        <dd class="whitespace-nowrap tabular-nums text-ui-primary">{{ formatCurrency(finance.netCollectedVnd) }}</dd>
      </div>
      <div class="flex items-baseline justify-between gap-3 py-2 font-semibold text-ui-primary">
        <dt>= Còn phải thu</dt>
        <dd class="whitespace-nowrap tabular-nums">{{ formatCurrency(finance.closingBalanceVnd) }}</dd>
      </div>
    </dl>
    <p v-if="!reconciles" class="mt-1 text-xs text-status-warning" data-test="ledger-mismatch">
      Các dòng trên chưa khớp nhau. Số còn phải thu được cộng từ hóa đơn.
    </p>
  </div>
</template>
