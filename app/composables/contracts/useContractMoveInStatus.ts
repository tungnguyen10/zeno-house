import type { ApiSuccess } from '~/types/api'
import type { ContractMoveInStatus } from '~/types/contract-move-in'
import { getApiErrorMessage } from '~/utils/api-error'

/** Server-derived move-in status for one contract; never keeps another contract's state. */
export function useContractMoveInStatus(contractId: MaybeRefOrGetter<string | null>) {
  const status = ref<ContractMoveInStatus | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function refresh() {
    const id = toValue(contractId)
    status.value = null
    error.value = null
    if (!id) {
      loading.value = false
      return
    }
    loading.value = true
    try {
      const res = await apiFetch<ApiSuccess<ContractMoveInStatus>>(`/api/contracts/${encodeURIComponent(id)}/move-in-status`)
      if (toValue(contractId) === id) status.value = res.data
    }
    catch (cause) {
      if (toValue(contractId) === id) error.value = getApiErrorMessage(cause, 'Không tải được trạng thái việc cần làm. Hãy thử lại.')
    }
    finally {
      if (toValue(contractId) === id) loading.value = false
    }
  }

  return { status, loading, error, refresh }
}
