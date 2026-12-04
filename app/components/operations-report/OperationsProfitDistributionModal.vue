<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProfitShareholderBalance } from '~/types/profit-sharing'
import { formatCurrency } from '~/utils/format/currency'
import { todayInVietnam } from '~/utils/format/date-only'
import { profitDistributionCreateSchema, type ProfitDistributionCreateInput } from '~/utils/validators/profit-sharing'

const props = defineProps<{
  open: boolean
  buildingId: string
  periodYear: number
  periodMonth: number
  balance: ProfitShareholderBalance | null
  busy: boolean
  error: string | null
}>()
const emit = defineEmits<{ submit: [input: ProfitDistributionCreateInput], close: [] }>()

const operationId = ref('')
const amountText = ref('')
const paidDate = ref('')
const method = ref('')
const reference = ref('')
const note = ref('')

watch(() => props.open, (open) => {
  if (!open) return
  operationId.value = crypto.randomUUID()
  amountText.value = props.balance ? String(props.balance.remaining) : ''
  paidDate.value = todayInVietnam()
  method.value = ''
  reference.value = ''
  note.value = ''
}, { immediate: true })

const amount = computed(() => {
  const digits = String(amountText.value ?? '').replace(/[\s.,]/g, '')
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN
})
const exceeds = computed(() => !!props.balance && amount.value > props.balance.remaining)

const parsed = computed(() => profitDistributionCreateSchema.safeParse({
  building_id: props.buildingId,
  period_year: props.periodYear,
  period_month: props.periodMonth,
  shareholder_id: props.balance?.shareholderId,
  operation_id: operationId.value,
  amount: amount.value,
  paid_date: paidDate.value,
  method: method.value,
  reference: reference.value,
  note: note.value,
}))
const amountError = computed(() => {
  if (exceeds.value) return 'Số tiền vượt phần còn lại'
  if (amountText.value && !Number.isInteger(amount.value)) return 'Số tiền phải là số nguyên'
  return undefined
})

function submit() {
  if (props.busy || exceeds.value || !parsed.value.success) return
  emit('submit', parsed.value.data)
}
</script>

<template>
  <UiModal :open="open" title="Ghi nhận đã chi" size="md" @close="!busy && emit('close')">
    <form class="min-w-0 space-y-4" novalidate @submit.prevent="submit">
      <p v-if="balance" class="break-words text-sm text-ui-muted">
        <span class="font-medium text-ui-primary">{{ balance.displayName }}</span>
        · còn lại <span class="tabular-nums">{{ formatCurrency(balance.remaining) }}</span>
      </p>
      <fieldset class="min-w-0 space-y-4" :disabled="busy">
        <UiInput
          v-model="amountText" label="Số tiền đã chi" inputmode="numeric" placeholder="0"
          input-class="text-lg font-semibold tabular-nums" required
        />
        <p v-if="amountError" aria-live="polite" class="-mt-3 text-xs text-status-danger">{{ amountError }}</p>
        <UiDatePicker v-model="paidDate" label="Ngày chi" date-mode="payment" typeable required />
        <UiInput v-model="method" label="Phương thức" placeholder="Chuyển khoản, tiền mặt…" maxlength="100" />
        <UiInput v-model="reference" label="Mã giao dịch" maxlength="100" />
        <UiTextarea v-model="note" label="Ghi chú" maxlength="500" :rows="2" />
      </fieldset>
      <p class="text-xs text-ui-muted">Chỉ ghi nhận tiền đã chi ngoài ứng dụng. Ứng dụng không chuyển tiền.</p>
      <UiAlert v-if="error" severity="danger">{{ error }}</UiAlert>
    </form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" :disabled="busy" @click="emit('close')">Hủy</UiButton>
        <UiButton
          data-test="distribution-submit" :loading="busy"
          :disabled="busy || exceeds || !parsed.success" @click="submit"
        >
          Ghi nhận đã chi
        </UiButton>
      </div>
    </template>
  </UiModal>
</template>
