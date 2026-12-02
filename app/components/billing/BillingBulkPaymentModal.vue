<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { UiTableColumn } from '~/components/ui/UiTable.vue'
import type { Invoice } from '~/types/billing'
import type { BulkPaymentItemInput } from '~/utils/validators/billing'
import { formatCurrency } from '~/utils/format/currency'
import { BILLING_PAYMENT_METHODS, BILLING_PAYMENT_METHOD_LABELS } from '~/utils/constants/billing'

interface RowState {
  invoiceId: string
  enabled: boolean
  amount: number
}

const props = defineProps<{
  open: boolean
  invoices: Invoice[]
  /** id of the failing row when the server returns 409 with details */
  failedInvoiceId?: string | null
  errorMessage?: string | null
  submitting?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'submit', payload: BulkPaymentItemInput[]): void
}>()

const today = new Date().toISOString().slice(0, 10)
const form = reactive({
  payment_method: 'cash',
  payment_date: today,
  note: '',
})
const rows = ref<RowState[]>([])

watch(
  () => props.open,
  (open) => {
    if (!open) return
    form.payment_method = 'cash'
    form.payment_date = today
    form.note = ''
    rows.value = props.invoices.map(inv => ({
      invoiceId: inv.id,
      enabled: true,
      amount: inv.balanceAmount,
    }))
  },
  { immediate: true },
)

const invoiceById = computed(() => new Map(props.invoices.map(i => [i.id, i])))

const columns: UiTableColumn<RowState>[] = [
  { key: 'enabled', label: 'Chọn', width: 'w-10' },
  { key: 'invoice', label: 'Hoá đơn' },
  { key: 'balance', label: 'Công nợ', numeric: true, width: 'w-32' },
  { key: 'amount', label: 'Số thu', numeric: true, width: 'w-32' },
]

const totalAmount = computed(() =>
  rows.value.reduce((s, r) => (r.enabled ? s + (Number.isFinite(r.amount) ? r.amount : 0) : s), 0),
)
const enabledCount = computed(() => rows.value.filter(r => r.enabled).length)

const validationError = computed<string | null>(() => {
  if (enabledCount.value === 0) return 'Hãy chọn ít nhất 1 hoá đơn'
  if (!form.payment_date) return 'Cần chọn ngày thanh toán'
  for (const r of rows.value) {
    if (!r.enabled) continue
    const inv = invoiceById.value.get(r.invoiceId)
    if (!inv) continue
    if (!Number.isFinite(r.amount) || r.amount <= 0) {
      return `Số tiền cho phòng ${inv.roomNumber ?? inv.id.slice(0, 6)} không hợp lệ`
    }
    if (r.amount > inv.balanceAmount) {
      return `Số tiền cho phòng ${inv.roomNumber ?? inv.id.slice(0, 6)} vượt quá công nợ ${formatCurrency(inv.balanceAmount)}`
    }
  }
  return null
})

function close() {
  emit('close')
}

function submit() {
  if (validationError.value) return
  const payload: BulkPaymentItemInput[] = rows.value
    .filter(r => r.enabled)
    .map(r => ({
      invoice_id: r.invoiceId,
      amount: Math.trunc(r.amount),
      payment_method: form.payment_method.trim() || null,
      payment_date: form.payment_date,
      note: form.note.trim() || null,
    }))
  emit('submit', payload)
}
</script>

<template>
  <UiModal :open="open" title="Ghi thu hàng loạt" size="lg" @close="close">
    <div class="space-y-4">
      <UiAlert v-if="errorMessage" severity="danger">{{ errorMessage }}</UiAlert>
      <UiAlert v-else-if="validationError" severity="warning">{{ validationError }}</UiAlert>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
        <UiSection title="Hình thức">
          <UiCombobox
            :model-value="form.payment_method"
            :options="BILLING_PAYMENT_METHODS"
            :option-key="method => method"
            :option-label="method => BILLING_PAYMENT_METHOD_LABELS[method] ?? method"
            :create-option="method => method"
            allow-custom
            aria-label="Hình thức"
            placeholder="Chọn hình thức"
            search-placeholder="Tìm hoặc nhập hình thức khác"
            :disabled="submitting"
            class="w-full"
            @update:model-value="form.payment_method = $event ?? ''"
          />
        </UiSection>
        <UiSection title="Ngày thanh toán">
          <UiDatePicker v-model="form.payment_date" date-mode="payment" class="w-full" />
        </UiSection>
        <UiSection title="Ghi chú chung">
          <UiInput v-model="form.note" placeholder="Tuỳ chọn" class="w-full" />
        </UiSection>
      </div>

      <div class="space-y-2">
        <UiTable
          :rows="rows"
          :columns="columns"
          row-key="invoiceId"
          empty-title="Chưa có hoá đơn còn công nợ"
        >
          <template #cell-enabled="{ row }">
            <UiCheckbox v-model="row.enabled" />
          </template>
          <template #cell-invoice="{ row }">
            <span class="block text-ui-primary text-sm">
              {{ invoiceById.get(row.invoiceId)?.tenantName ?? '---' }}
              <template v-if="invoiceById.get(row.invoiceId)?.roomNumber">
                <span class="text-ui-muted">·</span>
                {{ invoiceById.get(row.invoiceId)!.roomNumber }}
              </template>
            </span>
            <span class="block text-xs text-ui-muted">
              {{ invoiceById.get(row.invoiceId)?.contractCode ?? row.invoiceId.slice(0, 8) }}
            </span>
          </template>
          <template #cell-balance="{ row }">
            <span class="text-ui-muted">{{ formatCurrency(invoiceById.get(row.invoiceId)?.balanceAmount ?? 0) }}</span>
          </template>
          <template #cell-amount="{ row }">
            <UiInput
              v-model.number="row.amount"
              type="number"
              number-mode="currency"
              min="0"
              density="compact"
              class="w-28 text-right"
              :disabled="!row.enabled"
            />
          </template>
        </UiTable>
        <div class="flex items-center justify-between rounded-md bg-ui-chrome px-3 py-2 text-sm">
          <span class="text-ui-muted">{{ enabledCount }} hoá đơn được chọn</span>
          <span class="tabular-nums font-semibold text-ui-primary">{{ formatCurrency(totalAmount) }}</span>
        </div>
      </div>
    </div>
    <template #footer>
      <UiButton variant="secondary" :disabled="submitting" @click="close">Đóng</UiButton>
      <UiButton
        variant="primary"
        :disabled="!!validationError || !!submitting"
        @click="submit"
      >
        {{ submitting ? 'Đang ghi...' : `Ghi thu ${formatCurrency(totalAmount)}` }}
      </UiButton>
    </template>
  </UiModal>
</template>
