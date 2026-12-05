<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ProfitShareholderBalance } from '~/types/profit-sharing'
import { getApiErrorDetails, getApiErrorMessage } from '~/utils/api-error'
import { formatCurrency } from '~/utils/format/currency'
import { formatDateOnlyVi } from '~/utils/format/date-only'
import { formatBpPercent } from '~/utils/profit-sharing/split'
import type { ProfitDistributionCreateInput, ProfitSharePlanSaveInput } from '~/utils/validators/profit-sharing'

const props = defineProps<{ buildingId: string, periodYear: number, periodMonth: number }>()

const toast = useToast()
const context = computed(() => ({
  buildingId: props.buildingId, periodYear: props.periodYear, periodMonth: props.periodMonth,
}))
const {
  canRead, canManage, canLock, canRecord, view, isLoading, errorMessage, busy,
  refresh, savePlan, lockAllocation, recordDistribution, voidDistribution,
} = useProfitSharing(context)

const planOpen = ref(false)
const distributionFor = ref<ProfitShareholderBalance | null>(null)
const lockMode = ref<'lock' | 'relock' | null>(null)
const lockOperationId = ref('')
const lockReason = ref('')
const voidTarget = ref<string | null>(null)
const voidReason = ref('')
const actionError = ref<string | null>(null)
const reasonAttempted = ref(false)

const voidItem = computed(() => view.value?.distributions.find(item => item.id === voidTarget.value) ?? null)
const sharesToLock = computed(() => view.value?.preview ?? null)
const lockNeedsReason = computed(() => lockMode.value === 'relock' && !lockReason.value.trim())
const voidNeedsReason = computed(() => !voidReason.value.trim())
const REASON_REQUIRED = 'Nhập lý do'
const lockReasonError = computed(() => reasonAttempted.value && lockNeedsReason.value ? REASON_REQUIRED : undefined)
const voidReasonError = computed(() => reasonAttempted.value && voidNeedsReason.value ? REASON_REQUIRED : undefined)

// A report that changed under the dialog makes the shown figures stale, so reload them while the error stays visible.
const conflictReason = (error: unknown) => getApiErrorDetails<{ reason?: string }>(error)?.reason
const STALE_CODES = ['PROFIT_SHARE_REPORT_OPEN', 'PROFIT_SHARE_REPORT_CHANGED']

function fail(error: unknown) {
  actionError.value = getApiErrorMessage(error)
  if (STALE_CODES.includes(conflictReason(error) ?? '')) void refresh()
}

function openPlan() {
  if (!canManage.value) return
  actionError.value = null
  planOpen.value = true
}

function openRecord(shareholderId: string) {
  if (!canRecord.value) return
  const balance = view.value?.balances.find(item => item.shareholderId === shareholderId)
  if (!balance) return
  actionError.value = null
  distributionFor.value = balance
}

function openLock(mode: 'lock' | 'relock') {
  if (!canLock.value) return
  actionError.value = null
  reasonAttempted.value = false
  lockReason.value = ''
  lockOperationId.value = crypto.randomUUID()
  lockMode.value = mode
}

function openVoid(distributionId: string) {
  if (!canRecord.value) return
  actionError.value = null
  reasonAttempted.value = false
  voidReason.value = ''
  voidTarget.value = distributionId
}

function closeAll() {
  planOpen.value = false
  distributionFor.value = null
  lockMode.value = null
  voidTarget.value = null
  actionError.value = null
}

async function onSavePlan(input: ProfitSharePlanSaveInput) {
  actionError.value = null
  try {
    await savePlan(input)
    closeAll()
    toast.success('Đã lưu tỷ lệ chia')
  }
  catch (error) { fail(error) }
}

async function onRecord(input: ProfitDistributionCreateInput) {
  actionError.value = null
  try {
    await recordDistribution(input)
    closeAll()
    toast.success('Đã ghi nhận khoản chi')
  }
  catch (error) { fail(error) }
}

async function onLock() {
  if (!lockMode.value) return
  if (lockNeedsReason.value) {
    reasonAttempted.value = true
    return
  }
  actionError.value = null
  try {
    await lockAllocation({
      building_id: props.buildingId,
      period_year: props.periodYear,
      period_month: props.periodMonth,
      operation_id: lockOperationId.value,
      supersede_reason: lockMode.value === 'relock' ? lockReason.value.trim() : undefined,
    })
    closeAll()
    toast.success('Đã chốt số chia')
  }
  catch (error) { fail(error) }
}

async function onVoid() {
  if (!voidTarget.value) return
  if (voidNeedsReason.value) {
    reasonAttempted.value = true
    return
  }
  actionError.value = null
  try {
    await voidDistribution(voidTarget.value, { void_reason: voidReason.value.trim() })
    closeAll()
    toast.success('Đã hủy khoản chi')
  }
  catch (error) {
    if (conflictReason(error) === 'PROFIT_SHARE_VOIDED') {
      closeAll()
      void refresh()
      toast.info('Khoản chi này đã được hủy trước đó.')
      return
    }
    fail(error)
  }
}
</script>

<template>
  <template v-if="canRead">
    <OperationsProfitShareSection
      :view="view" :loading="isLoading" :error="errorMessage"
      :can-manage="canManage" :can-lock="canLock" :can-record="canRecord" :busy="busy"
      @edit-plan="openPlan" @lock="openLock('lock')" @relock="openLock('relock')"
      @record="openRecord" @void="openVoid" @retry="refresh"
    />

    <OperationsProfitSharePlanModal
      :open="planOpen" :building-id="buildingId" :period-year="periodYear" :period-month="periodMonth"
      :plan="view?.plan ?? null" :latest-allocated-period="view?.latestAllocatedPeriod ?? null" :shareholders="view?.shareholders ?? []" :busy="busy" :error="actionError"
      @save="onSavePlan" @close="closeAll"
    />

    <OperationsProfitDistributionModal
      :open="distributionFor !== null" :building-id="buildingId" :period-year="periodYear" :period-month="periodMonth"
      :balance="distributionFor" :busy="busy" :error="actionError"
      @submit="onRecord" @close="closeAll"
    />

    <UiConfirmModal
      :open="lockMode !== null" :loading="busy"
      :title="lockMode === 'relock' ? 'Chốt lại số chia' : 'Chốt số chia'"
      message="Số chia được cố định theo báo cáo tháng hiện tại."
      confirm-label="Chốt số chia" confirm-variant="primary"
      @confirm="onLock" @cancel="closeAll"
    >
      <div class="min-w-0 space-y-3">
        <p v-if="sharesToLock" class="text-sm text-ui-muted">
          Lợi nhuận được chia:
          <span class="font-semibold tabular-nums text-ui-primary">{{ formatCurrency(sharesToLock.distributable) }}</span>
        </p>
        <ul v-if="sharesToLock?.lines.length" class="divide-y divide-ui-border rounded-xl border border-ui-border">
          <li v-for="line in sharesToLock.lines" :key="line.shareholderId" class="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
            <span class="min-w-0 break-words text-ui-primary">
              {{ line.displayName }} <span class="text-xs text-ui-muted">· {{ formatBpPercent(line.ratioBp) }}</span>
            </span>
            <span class="shrink-0 tabular-nums text-ui-primary">{{ formatCurrency(line.amount) }}</span>
          </li>
        </ul>
        <template v-if="lockMode === 'relock'">
          <p class="text-sm text-ui-muted">Số chia cũ được giữ trong lịch sử. Nhập lý do chốt lại.</p>
          <UiTextarea v-model="lockReason" label="Lý do chốt lại" :error="lockReasonError" maxlength="500" :rows="2" required />
        </template>
        <UiAlert v-if="actionError && lockMode" severity="danger">{{ actionError }}</UiAlert>
      </div>
    </UiConfirmModal>

    <UiConfirmModal
      :open="voidTarget !== null" :loading="busy"
      title="Hủy khoản chi" message="Khoản chi sẽ được đánh dấu đã hủy và không bị xóa."
      confirm-label="Hủy khoản chi"
      @confirm="onVoid" @cancel="closeAll"
    >
      <div class="min-w-0 space-y-3">
        <p v-if="voidItem" class="break-words text-sm text-ui-muted">
          <span class="font-medium text-ui-primary">{{ voidItem.displayName }}</span>
          · <span class="tabular-nums">{{ formatCurrency(voidItem.amount) }}</span>
          · {{ formatDateOnlyVi(voidItem.paidDate) }}
        </p>
        <p class="text-sm text-ui-muted">Khoản chi đã hủy được giữ trong lịch sử. Nhập lý do hủy.</p>
        <UiTextarea v-model="voidReason" label="Lý do hủy" :error="voidReasonError" maxlength="500" :rows="2" required />
        <UiAlert v-if="actionError && voidTarget" severity="danger">{{ actionError }}</UiAlert>
      </div>
    </UiConfirmModal>
  </template>
</template>
