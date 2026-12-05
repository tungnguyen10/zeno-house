import type { ApiSuccess } from '~/types/api'
import type { DepositReconciliationRow, DepositReconciliationSubmitResult } from '~/types/deposit-reconciliation'
import { getApiErrorMessage } from '~/utils/api-error'
import { vietnamToday } from '~/utils/validators/deposit-reconciliation'
import { createRetryOperation } from '~/utils/retry-operation'

const ENDPOINT = '/api/contracts/deposit-reconciliation'

export function useDepositReconciliation(buildingId: MaybeRef<string> = '') {
  const rows = ref<DepositReconciliationRow[]>([])
  const isLoading = ref(true)
  const loadError = ref<string | null>(null)
  const submitError = ref<string | null>(null)
  const isSubmitting = ref(false)
  const selected = ref<Record<string, boolean>>({})
  const amounts = ref<Record<string, string>>({})
  const paidAt = ref<Record<string, string>>({})
  const operation = createRetryOperation()
  let loadToken = 0

  function applyRows(next: DepositReconciliationRow[]) {
    rows.value = next
    selected.value = Object.fromEntries(next.map(row => [row.contractId, true]))
    amounts.value = Object.fromEntries(next.map(row => [row.contractId, String(row.shortfall)]))
    paidAt.value = Object.fromEntries(next.map(row => [row.contractId, row.startDate]))
  }

  async function load() {
    const token = ++loadToken
    isLoading.value = true
    loadError.value = null
    try {
      const id = toValue(buildingId)
      const response = await apiFetch<ApiSuccess<DepositReconciliationRow[]>>(ENDPOINT, {
        query: id ? { building_id: id } : undefined,
      })
      if (token !== loadToken) return
      applyRows(response.data)
    }
    catch (err) {
      if (token !== loadToken) return
      loadError.value = getApiErrorMessage(err, 'Không thể tải danh sách đối soát cọc. Vui lòng thử lại.')
    }
    finally {
      if (token === loadToken) isLoading.value = false
    }
  }

  function amountOf(row: DepositReconciliationRow): number {
    const raw = (amounts.value[row.contractId] ?? '').trim()
    return raw === '' ? Number.NaN : Number(raw)
  }

  function amountError(row: DepositReconciliationRow): string | undefined {
    const amount = amountOf(row)
    if (!Number.isInteger(amount) || amount < 1) return 'Nhập số tiền lớn hơn 0.'
    if (amount > row.shortfall) return 'Không vượt quá số còn thiếu.'
    return undefined
  }

  function dateError(row: DepositReconciliationRow): string | undefined {
    const value = paidAt.value[row.contractId] ?? ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Chọn ngày thu.'
    return value > vietnamToday() ? 'Ngày thu không được sau hôm nay' : undefined
  }

  const selectedRows = computed(() => rows.value.filter(row => selected.value[row.contractId]))
  const selectedCount = computed(() => selectedRows.value.length)
  const total = computed(() =>
    selectedRows.value.reduce((sum, row) => {
      const amount = amountOf(row)
      return Number.isFinite(amount) ? sum + amount : sum
    }, 0),
  )
  const hasInvalidSelection = computed(() =>
    selectedRows.value.some(row => amountError(row) || dateError(row)),
  )
  const canSubmit = computed(() => selectedCount.value > 0 && !hasInvalidSelection.value && !isSubmitting.value)
  const allSelected = computed(() => rows.value.length > 0 && selectedCount.value === rows.value.length)
  const someSelected = computed(() => selectedCount.value > 0 && !allSelected.value)

  function toggleAll(value: boolean) {
    selected.value = Object.fromEntries(rows.value.map(row => [row.contractId, value]))
  }

  function buildItems() {
    return selectedRows.value.map(row => ({
      contract_id: row.contractId,
      amount: amountOf(row),
      paid_at: paidAt.value[row.contractId]!,
    }))
  }

  // Returns the created count on success, or null when blocked or failed.
  async function submit(): Promise<number | null> {
    if (!canSubmit.value) return null
    const items = buildItems()
    const key = items.map(item => `${item.contract_id}:${item.amount}:${item.paid_at}`).sort().join('|')
    const operationId = operation.idFor(key)
    isSubmitting.value = true
    submitError.value = null
    try {
      await apiFetch<ApiSuccess<DepositReconciliationSubmitResult>>(ENDPOINT, {
        method: 'POST',
        body: { operation_id: operationId, items },
      })
      operation.settle()
      const count = items.length
      await load()
      return count
    }
    catch (err) {
      submitError.value = getApiErrorMessage(err, 'Không thể ghi nhận cọc. Vui lòng thử lại.')
      return null
    }
    finally {
      isSubmitting.value = false
    }
  }

  return {
    rows, isLoading, loadError, submitError, isSubmitting,
    selected, amounts, paidAt,
    selectedCount, total, hasInvalidSelection, canSubmit, allSelected, someSelected,
    load, toggleAll, amountError, dateError, submit,
  }
}

/** Lazy count of contracts awaiting deposit reconciliation, for the contracts list notice. */
export function useDepositReconciliationNotice(buildingId: MaybeRef<string>) {
  const count = ref(0)
  let token = 0

  async function refresh() {
    const current = ++token
    try {
      const id = toValue(buildingId)
      const response = await apiFetch<ApiSuccess<DepositReconciliationRow[]>>(ENDPOINT, {
        query: id ? { building_id: id } : undefined,
      })
      if (current === token) count.value = response.data.length
    }
    catch {
      if (current === token) count.value = 0
    }
  }

  return { count, refresh }
}
