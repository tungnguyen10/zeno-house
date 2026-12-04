<script setup lang="ts">
import type { OperationsFinanceMetrics } from '~/types/operations-report'
import { formatCurrency } from '~/utils/format/currency'
import { formatDateTimeShort, formatTimeHHmm } from '~/utils/format/time'

const props = defineProps<{
  finance: OperationsFinanceMetrics | null
}>()

const heldAsOfCaption = computed(() => {
  const asOf = props.finance?.deposit.heldAsOf
  if (!asOf) return undefined
  const day = formatDateTimeShort(asOf).split(' ')[0]
  return `Tính đến ${formatTimeHHmm(asOf)} ${day}`
})

const otherReceipts = computed(() =>
  props.finance ? props.finance.cashFlow.otherContractReceipts + props.finance.cashFlow.otherIncome : 0,
)
</script>

<template>
  <UiSection title="Thu tiền, dòng tiền và tiền cọc" class="mt-4">
    <UiAlert v-if="!finance" severity="info">
      Chỉ số dòng tiền đang được cập nhật.
    </UiAlert>

    <template v-else>
      <UiAlert v-if="!finance.collection.reconciles" severity="warning">
        Tổng đã thu, cấn trừ và còn nợ chưa khớp doanh thu phát hành của kỳ. Kiểm tra lại thanh toán hóa đơn.
      </UiAlert>

      <div class="space-y-1.5">
        <p class="text-xs font-medium text-ui-muted">Thu theo kỳ hóa đơn</p>
        <UiMetricGrid :cols="4">
          <UiMetric
            label="Đã thu tiền"
            :value="formatCurrency(finance.collection.cash)"
            tone="accent"
            hint="Chỉ tiền mặt hoặc chuyển khoản của hóa đơn kỳ này, chưa gồm thu nhập khác nên có thể thấp hơn Tổng đã thu của kỳ"
          />
          <UiMetric
            label="Cấn trừ từ cọc"
            :value="formatCurrency(finance.collection.depositOffset)"
            hint="Tổng thanh toán từ tiền cọc của hóa đơn kỳ này, không phải tiền thu mới"
          />
          <UiMetric
            label="Cấn trừ tiền có sẵn khác"
            :value="formatCurrency(finance.collection.creditOffset)"
            hint="Tổng thanh toán từ số dư có sẵn của hóa đơn kỳ này, không phải tiền thu mới"
          />
          <UiMetric
            label="Còn nợ"
            :value="formatCurrency(finance.collection.outstanding)"
            :tone="finance.collection.outstanding > 0 ? 'warning' : 'default'"
            hint="Cùng số với Công nợ ở trên: tổng số dư còn phải thu của hóa đơn kỳ này"
          />
        </UiMetricGrid>
      </div>

      <div class="space-y-1.5">
        <p class="text-xs font-medium text-ui-muted">
          Dòng tiền trong tháng
          <span class="font-normal"> · Theo ngày giao dịch, chưa trừ chi phí</span>
        </p>
        <UiMetricGrid :cols="3">
          <UiMetric
            label="Thu hóa đơn"
            :value="formatCurrency(finance.cashFlow.invoiceCash)"
            hint="Tiền hóa đơn thu được trong tháng, kể cả hóa đơn của kỳ khác"
          />
          <UiMetric
            label="Thu tiền cọc"
            :value="formatCurrency(finance.cashFlow.depositReceipts)"
            hint="Tiền cọc hợp đồng nhận trong tháng"
          />
          <UiMetric
            label="Thu khác"
            :value="formatCurrency(otherReceipts)"
            :hint="`Thu hợp đồng khác ${formatCurrency(finance.cashFlow.otherContractReceipts)} + thu nhập khác ${formatCurrency(finance.cashFlow.otherIncome)}`"
          />
          <UiMetric
            label="Đã hoàn tiền"
            :value="formatCurrency(finance.cashFlow.refunds)"
            hint="Tiền hoàn cho khách khi tất toán hợp đồng trong tháng"
          />
          <UiMetric
            label="Dòng tiền ròng"
            :value="formatCurrency(finance.cashFlow.net)"
            :tone="finance.cashFlow.net >= 0 ? 'success' : 'danger'"
            hint="Tổng thu trong tháng − tiền hoàn"
          />
        </UiMetricGrid>
      </div>

      <div class="space-y-1.5">
        <p class="text-xs font-medium text-ui-muted">Tiền cọc</p>
        <UiMetricGrid :cols="4">
          <UiMetric
            label="Cọc nhận trong tháng"
            :value="formatCurrency(finance.deposit.received)"
            hint="Tiền cọc hợp đồng nhận trong tháng"
          />
          <UiMetric
            label="Cọc cấn trừ vào hóa đơn"
            :value="formatCurrency(finance.deposit.appliedToCharges)"
            hint="Thanh toán từ tiền cọc phát sinh trong tháng"
          />
          <UiMetric
            label="Cọc đã hoàn"
            :value="formatCurrency(finance.deposit.refunded)"
            hint="Tiền cọc hoàn cho khách trong tháng"
          />
          <UiMetric
            label="Cọc đang giữ"
            :value="formatCurrency(finance.deposit.heldNow)"
            :caption="heldAsOfCaption"
            hint="Số cọc còn giữ của các hợp đồng tại thời điểm hiện tại"
          />
        </UiMetricGrid>
      </div>
    </template>
  </UiSection>
</template>
