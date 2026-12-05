<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProfitShareholder, ProfitSharePlan } from '~/types/profit-sharing'
import { defaultPlanStart, type YearMonth } from '~/utils/profit-sharing/period'
import { defaultRemainderIndex, formatBpPercent, percentToBp, RATIO_TOTAL_BP } from '~/utils/profit-sharing/split'
import { profitSharePlanSaveSchema, type ProfitSharePlanSaveInput } from '~/utils/validators/profit-sharing'

interface PlanLine { key: string, shareholderId: string | null, isNew: boolean, displayName: string, percent: string }

const NEW_PERSON = '__new__'

const props = defineProps<{
  open: boolean
  buildingId: string
  periodYear: number
  periodMonth: number
  plan: ProfitSharePlan | null
  shareholders: ProfitShareholder[]
  busy: boolean
  error: string | null
  /** The viewed month already has a locked allocation, so a new ratio can only start later. */
  latestAllocatedPeriod?: YearMonth | null
}>()
const emit = defineEmits<{ save: [input: ProfitSharePlanSaveInput], close: [] }>()

const operationId = ref('')
const lines = ref<PlanLine[]>([])
const remainderKey = ref<string | null>(null)
const effectiveYear = ref(props.periodYear)
const effectiveMonth = ref(props.periodMonth)
const note = ref('')
let nextKey = 0

function newLine(shareholderId: string | null = null, isNew = false, displayName = '', percent = ''): PlanLine {
  nextKey += 1
  return { key: `line-${nextKey}`, shareholderId, isNew, displayName, percent }
}

const start = computed(() => defaultPlanStart({ year: props.periodYear, month: props.periodMonth }, props.latestAllocatedPeriod ?? null))
const startMoved = computed(() => start.value.year !== props.periodYear || start.value.month !== props.periodMonth)

function seed() {
  operationId.value = crypto.randomUUID()
  effectiveYear.value = start.value.year
  effectiveMonth.value = start.value.month
  note.value = ''
  const planLines = props.plan?.lines ?? []
  lines.value = planLines.length
    ? planLines.map(line => newLine(line.shareholderId, false, '', String(line.ratioBp / 100)))
    : [newLine(null, activeShareholders.value.length === 0)]
  const remainder = planLines.findIndex(line => line.isRemainderRecipient)
  remainderKey.value = remainder >= 0 ? lines.value[remainder]!.key : null
}

const activeShareholders = computed(() => props.shareholders.filter(item => !item.archived))

watch(() => props.open, (open) => {
  if (open) seed()
}, { immediate: true })

function optionsFor(line: PlanLine) {
  const taken = new Set(lines.value.filter(item => item.key !== line.key).map(item => item.shareholderId))
  const known = props.shareholders.filter(item => !item.archived || item.id === line.shareholderId)
  return [
    ...known.map(item => ({ value: item.id, label: item.displayName, disabled: taken.has(item.id) })),
    { value: NEW_PERSON, label: 'Người mới…' },
  ]
}

function selectedValue(line: PlanLine) {
  return line.isNew ? NEW_PERSON : line.shareholderId
}

function choose(line: PlanLine, value: string | number | null) {
  if (value === NEW_PERSON) {
    line.isNew = true
    line.shareholderId = null
  }
  else {
    line.isNew = false
    line.shareholderId = value ? String(value) : null
    line.displayName = ''
  }
}

const ratios = computed(() => lines.value.map(line => percentToBp(line.percent) ?? 0))
const totalBp = computed(() => ratios.value.reduce((sum, bp) => sum + bp, 0))
const remainderIndex = computed(() => {
  const picked = lines.value.findIndex(line => line.key === remainderKey.value)
  return picked >= 0 ? picked : defaultRemainderIndex(ratios.value.map(ratioBp => ({ ratioBp })))
})

function addLine() {
  lines.value.push(newLine(null, activeShareholders.value.length === 0))
}

function removeLine(index: number) {
  const [removed] = lines.value.splice(index, 1)
  if (removed?.key === remainderKey.value) remainderKey.value = null
}

const remainderOptions = computed(() => lines.value.map((line, index) => ({
  value: line.key,
  label: (line.isNew
    ? line.displayName.trim()
    : props.shareholders.find(item => item.id === line.shareholderId)?.displayName) || `Dòng ${index + 1}`,
})))

const monthOptions = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Tháng ${i + 1}` }))
const yearOptions = computed(() =>
  [...new Set([props.periodYear - 1, props.periodYear, props.periodYear + 1, start.value.year])].sort((a, b) => a - b).map(year => ({ value: year, label: String(year) })),
)

const parsed = computed(() => profitSharePlanSaveSchema.safeParse({
  building_id: props.buildingId,
  effective_year: effectiveYear.value,
  effective_month: effectiveMonth.value,
  operation_id: operationId.value,
  note: note.value,
  lines: lines.value.map((line, index) => ({
    ...(line.isNew ? { display_name: line.displayName } : { shareholder_id: line.shareholderId ?? undefined }),
    ratio_bp: ratios.value[index]!,
    is_remainder_recipient: index === remainderIndex.value,
  })),
}))
const issue = computed(() => (!parsed.value.success && totalBp.value > 0 ? parsed.value.error.issues[0]?.message : null))
const totalOk = computed(() => totalBp.value === RATIO_TOTAL_BP)

function submit() {
  if (props.busy || !parsed.value.success) return
  emit('save', parsed.value.data)
}
</script>

<template>
  <UiModal :open="open" title="Tỷ lệ chia lợi nhuận" size="lg" @close="!busy && emit('close')">
    <form class="min-w-0 space-y-4" novalidate @submit.prevent="submit">
      <div class="grid grid-cols-2 gap-3">
        <UiSelect
          label="Áp dụng từ tháng" :model-value="effectiveMonth"
          :options="monthOptions" :disabled="busy"
          @update:model-value="effectiveMonth = Number($event)"
        />
        <UiSelect
          label="Năm" :model-value="effectiveYear"
          :options="yearOptions" :disabled="busy"
          @update:model-value="effectiveYear = Number($event)"
        />
      </div>
      <p class="-mt-2 text-xs text-ui-muted">
        Áp dụng từ tháng này cho đến khi có tỷ lệ mới.
        <template v-if="startMoved && latestAllocatedPeriod">Đã chốt số chia đến tháng {{ latestAllocatedPeriod.month }}/{{ latestAllocatedPeriod.year }} nên tỷ lệ mới bắt đầu từ tháng {{ start.month }}/{{ start.year }}.</template>
      </p>

      <fieldset class="min-w-0 space-y-3" :disabled="busy">
        <legend class="mb-1 text-sm font-medium text-ui-primary">Người nhận</legend>
        <div
          v-for="(line, index) in lines" :key="line.key"
          class="grid min-w-0 grid-cols-[minmax(0,1fr)_6rem] gap-x-3 gap-y-2 rounded-xl border border-ui-border bg-ui-surface p-3"
        >
          <div class="min-w-0 space-y-2">
            <UiSelect
              :model-value="selectedValue(line)" label="Cổ đông" placeholder="Chọn người nhận"
              :options="optionsFor(line)"
              @update:model-value="choose(line, $event)"
            />
            <UiInput v-if="line.isNew" v-model="line.displayName" label="Tên người nhận" maxlength="120" />
          </div>
          <UiInput
            v-model="line.percent" label="Tỷ lệ (%)" inputmode="decimal" placeholder="0"
            input-class="text-right tabular-nums"
          />
          <div v-if="lines.length > 1" class="col-span-2 flex justify-end">
            <UiButton
              size="sm" variant="ghost" type="button"
              :aria-label="`Xóa dòng ${index + 1}`" @click="removeLine(index)"
            >
              Xóa
            </UiButton>
          </div>
        </div>
        <UiButton size="sm" variant="secondary" type="button" data-test="plan-add-line" @click="addLine">
          Thêm người nhận
        </UiButton>
      </fieldset>

      <UiSelect
        label="Người nhận phần lẻ" hint="Phần lẻ sau khi làm tròn xuống được cộng cho người này."
        :model-value="lines[remainderIndex]?.key ?? null" :options="remainderOptions" :disabled="busy"
        @update:model-value="remainderKey = String($event)"
      />

      <div aria-live="polite" class="space-y-1">
        <p class="text-sm font-medium tabular-nums" :class="totalOk ? 'text-ui-primary' : 'text-status-danger'">
          Tổng: {{ formatBpPercent(totalBp) }}
        </p>
        <p v-if="issue" class="text-xs text-status-danger">{{ issue }}</p>
      </div>

      <UiTextarea v-model="note" label="Ghi chú" maxlength="500" :rows="2" />
      <UiAlert v-if="error" severity="danger">{{ error }}</UiAlert>
    </form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" :disabled="busy" @click="emit('close')">Hủy</UiButton>
        <UiButton data-test="plan-save" :loading="busy" :disabled="busy || !parsed.success" @click="submit">
          Lưu tỷ lệ
        </UiButton>
      </div>
    </template>
  </UiModal>
</template>
