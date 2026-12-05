import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { ProfitAllocation, ProfitDistribution, ProfitSharePlan, ProfitSharingPeriod } from '~/types/profit-sharing'
import type {
  ProfitAllocationLockInput,
  ProfitDistributionCreateInput,
  ProfitDistributionVoidInput,
  ProfitSharePlanSaveInput,
} from '~/utils/validators/profit-sharing'
import { getApiErrorMessage } from '~/utils/api-error'

export interface ProfitSharingContext { buildingId: string | null, periodYear: number, periodMonth: number }

export function useProfitSharing(context: Ref<ProfitSharingContext>) {
  const auth = useAuthStore()
  const canRead = computed(() => auth.can('profit-sharing.read'))
  const canManage = computed(() => auth.can('profit-sharing.manage'))
  const canLock = computed(() => auth.can('profit-sharing.lock'))
  const canRecord = computed(() => auth.can('profit-sharing.record'))

  const query = computed(() => ({
    building_id: context.value.buildingId ?? '',
    period_year: context.value.periodYear,
    period_month: context.value.periodMonth,
  }))
  const { data, status, error, refresh } = useFetch<ApiSuccess<ProfitSharingPeriod>>('/api/profit-sharing', {
    query, immediate: false, watch: false,
  })
  watch(query, () => {
    if (!canRead.value || !context.value.buildingId) {
      data.value = undefined
      return
    }
    void refresh()
  }, { immediate: true })

  const view = computed(() => data.value?.data ?? null)
  const isLoading = computed(() => status.value === 'pending')
  const errorMessage = computed(() => (error.value ? getApiErrorMessage(error.value, 'Không tải được phần chia lợi nhuận.') : null))
  const pending = ref(0)
  const busy = computed(() => pending.value > 0)

  async function run<T>(request: () => Promise<ApiSuccess<T>>): Promise<T> {
    pending.value += 1
    try {
      const res = await request()
      await refresh()
      return res.data
    }
    finally {
      pending.value -= 1
    }
  }

  return {
    canRead, canManage, canLock, canRecord, view, isLoading, errorMessage, busy, refresh,
    savePlan: (input: ProfitSharePlanSaveInput) =>
      run<ProfitSharePlan>(() => apiFetch('/api/profit-sharing/plans', { method: 'POST', body: input })),
    lockAllocation: (input: ProfitAllocationLockInput) =>
      run<ProfitAllocation>(() => apiFetch('/api/profit-sharing/allocations', { method: 'POST', body: input })),
    recordDistribution: (input: ProfitDistributionCreateInput) =>
      run<ProfitDistribution>(() => apiFetch('/api/profit-sharing/distributions', { method: 'POST', body: input })),
    voidDistribution: (id: string, input: ProfitDistributionVoidInput) =>
      run<ProfitDistribution>(() => apiFetch(`/api/profit-sharing/distributions/${encodeURIComponent(id)}/void`, { method: 'POST', body: input })),
  }
}
