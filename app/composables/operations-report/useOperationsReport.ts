import type { ApiSuccess } from '~/types/api'
import type { Building } from '~/types/buildings'
import type { DataScope } from '~/utils/constants/data-scope'
import { filterByDataScope, nextBuildingForScope } from '~/utils/data-scope'
import { currentVietnamPeriod, parsePeriodString } from '~/utils/format/period'
import type {
  BuildingExpense,
  BuildingFixedCost,
  OperationsReport,
  OperationsReportClosure,
  ReserveFundTransaction,
} from '~/types/operations-report'
import type { ApiErrorLike } from '~/utils/api-error'
import type { RouteContext } from '~/utils/routes/context'

const GENERIC_ERROR = 'Không tải được báo cáo vận hành. Vui lòng thử lại.'

function extractError(raw: unknown): { code: string | null, message: string | null } {
  const body = (raw as ApiErrorLike).data
  return { code: body?.error?.code ?? null, message: body?.error?.message ?? null }
}

export function useOperationsReport(initial: RouteContext = {}) {
  const authStore = useAuthStore()
  // Pinned to Vietnam time: `getFullYear()`/`getMonth()` are local, so the server (UTC)
  // and the browser (UTC+7) picked different default periods and mismatched on hydration.
  const now = parsePeriodString(currentVietnamPeriod())!
  const requestedBuildingId = ref<string | null>(initial.buildingId ?? null)
  const periodYear = ref(initial.periodYear ?? now.year)
  const periodMonth = ref(initial.periodYear && initial.periodMonth ? initial.periodMonth : now.month)
  // A shared admin link must not make a non-admin request a scope the server rejects (D-12).
  const dataScope = ref<DataScope>(authStore.can('reporting.qa-scope') ? (initial.dataScope ?? 'real') : 'real')

  // --- Buildings (scoped by server) -------------------------------------
  const { data: buildingsData } = useFetch<ApiSuccess<Building[]>>('/api/buildings', {
    query: { page: 1, limit: 100, sort: 'name', order: 'asc' },
  })
  const buildings = computed(() => buildingsData.value?.data ?? [])

  const scopedBuildings = computed(() => filterByDataScope(buildings.value, dataScope.value))
  const hasQaBuildings = computed(() => authStore.can('reporting.qa-scope') && buildings.value.some(b => b.isQa))

  // A computed, not a watcher: SSR never re-runs watchers after `useFetch` resolves, so a watcher left the
  // server without a building while the hydrated client had one (header/selector hydration mismatch).
  // Keep a linked building until the list has loaded; then keep it while in scope, else fall back to the first.
  const buildingId = computed<string | null>({
    get: () => buildingsData.value
      ? nextBuildingForScope(requestedBuildingId.value, scopedBuildings.value)
      : requestedBuildingId.value,
    set: (value) => {
      requestedBuildingId.value = value
    },
  })

  // --- Report -----------------------------------------------------------
  const query = computed(() => ({
    building_id: buildingId.value ?? '',
    period_year: periodYear.value,
    period_month: periodMonth.value,
    data_scope: dataScope.value,
  }))

  const { data, status, error, refresh } = useFetch<ApiSuccess<OperationsReport>>(
    '/api/operations-report',
    { query, immediate: false, watch: false },
  )

  const report = computed(() => data.value?.data ?? null)
  // `idle` means the building-scoped fetch has not started yet. SSR stops there while the
  // client has already begun, so treat it as loading and let both render the skeleton.
  const isLoading = computed(() =>
    status.value === 'pending' || (status.value === 'idle' && scopedBuildings.value.length > 0),
  )
  const errorMessage = computed<string | null>(() => {
    if (!error.value) return null
    return extractError(error.value).message ?? GENERIC_ERROR
  })
  const errorCode = computed<string | null>(() => {
    if (!error.value) return null
    return extractError(error.value).code
  })
  const forbidden = computed(() => errorCode.value === 'FORBIDDEN')

  async function reload() {
    if (buildingId.value) await refresh()
  }

  async function exportXlsx(): Promise<{ blob: Blob, fileName: string }> {
    if (!buildingId.value) throw new Error('No building id')
    const params = new URLSearchParams({
      building_id: buildingId.value,
      period_year: String(periodYear.value),
      period_month: String(periodMonth.value),
      data_scope: dataScope.value,
    })
    return useExportDownload().downloadBlob(
      `/api/operations-report/export?${params.toString()}`,
      `bao-cao-van-hanh-${periodYear.value}-${String(periodMonth.value).padStart(2, '0')}.xlsx`,
    )
  }

  // Re-fetch whenever a complete filter set is available. A linked building is only
  // requested after the scoped list has loaded and validated it.
  const buildingsLoaded = computed(() => Boolean(buildingsData.value))
  watch([query, buildingsLoaded], () => {
    if (!buildingsLoaded.value) return
    if (!buildingId.value) {
      data.value = undefined
      return
    }
    void reload()
  }, { immediate: true })

  return {
    buildings,
    buildingId,
    periodYear,
    periodMonth,
    dataScope,
    scopedBuildings,
    hasQaBuildings,
    report,
    isLoading,
    errorMessage,
    errorCode,
    forbidden,
    reload,
    exportXlsx,
  }
}

/** Standalone helpers for expense/fixed-cost mutations used by the report page. */
export function useOperationsMutations() {
  async function createExpense(payload: Record<string, unknown>): Promise<BuildingExpense> {
    const res = await apiFetch<ApiSuccess<BuildingExpense>>('/api/building-expenses', {
      method: 'POST',
      body: payload,
    })
    return res.data
  }

  async function updateExpense(
    id: string,
    payload: Record<string, unknown>,
  ): Promise<BuildingExpense> {
    const res = await apiFetch<ApiSuccess<BuildingExpense>>(`/api/building-expenses/${id}`, {
      method: 'PATCH',
      body: payload,
    })
    return res.data
  }

  async function voidExpense(id: string, voidReason: string): Promise<BuildingExpense> {
    const res = await apiFetch<ApiSuccess<BuildingExpense>>(`/api/building-expenses/${id}`, {
      method: 'DELETE',
      body: { void_reason: voidReason },
    })
    return res.data
  }

  async function uploadExpenseReceipt(id: string, file: File): Promise<BuildingExpense> {
    const form = new FormData()
    form.append('receipt', file)
    const res = await apiFetch<ApiSuccess<BuildingExpense>>(`/api/building-expenses/${id}/receipt`, {
      method: 'POST',
      body: form,
    })
    return res.data
  }

  async function removeExpenseReceipt(id: string): Promise<BuildingExpense> {
    const res = await apiFetch<ApiSuccess<BuildingExpense>>(`/api/building-expenses/${id}/receipt`, {
      method: 'DELETE',
    })
    return res.data
  }

  async function createFixedCost(payload: Record<string, unknown>): Promise<BuildingFixedCost> {
    const res = await apiFetch<ApiSuccess<BuildingFixedCost>>('/api/building-fixed-costs', {
      method: 'POST',
      body: payload,
    })
    return res.data
  }

  async function closeReport(payload: {
    building_id: string
    period_year: number
    period_month: number
  }): Promise<OperationsReportClosure> {
    const res = await apiFetch<ApiSuccess<OperationsReportClosure>>('/api/operations-report/close', {
      method: 'POST',
      body: payload,
    })
    return res.data
  }

  async function reopenReport(payload: {
    building_id: string
    period_year: number
    period_month: number
    reason: string
  }): Promise<OperationsReportClosure> {
    const res = await apiFetch<ApiSuccess<OperationsReportClosure>>('/api/operations-report/reopen', {
      method: 'POST',
      body: payload,
    })
    return res.data
  }

  async function refreshReserveAccrual(payload: {
    building_id: string
    period_year: number
    period_month: number
  }): Promise<ReserveFundTransaction> {
    const res = await apiFetch<ApiSuccess<ReserveFundTransaction>>(
      `/api/reserve-funds/${payload.building_id}/refresh-accrual`,
      {
        method: 'POST',
        body: {
          period_year: payload.period_year,
          period_month: payload.period_month,
        },
      },
    )
    return res.data
  }

  return {
    createExpense,
    updateExpense,
    voidExpense,
    uploadExpenseReceipt,
    removeExpenseReceipt,
    createFixedCost,
    closeReport,
    reopenReport,
    refreshReserveAccrual,
  }
}
