import type { ApiSuccess } from '~/types/api'
import type { InvoiceStatus } from '~/utils/constants/billing'
import type { InvoiceListItem, InvoiceListMeta } from '~/utils/validators/invoices'
import { useRouteListQuerySync, readQueryEnumArray, readQueryString } from '~/composables/useRouteListQuerySync'
import { getApiErrorCode, getApiErrorMessage } from '~/utils/api-error'
import { LIST_PAGE_SIZE } from '~/utils/constants/pagination'

/** URL token for "every year"; the API simply omits the period filters. */
const ALL_YEARS = 'all'
const LIST_STATUSES: InvoiceStatus[] = ['issued', 'partial', 'paid', 'overdue', 'void']
const DEFAULT_STATUSES: InvoiceStatus[] = ['issued', 'partial', 'paid', 'overdue']

function isDefaultStatuses(s: InvoiceStatus[]): boolean {
  return s.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every(x => s.includes(x))
}

function currentDateInHoChiMinh(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  return {
    year: Number(parts.find(part => part.type === 'year')?.value ?? new Date().getFullYear()),
    month: Number(parts.find(part => part.type === 'month')?.value ?? new Date().getMonth() + 1),
  }
}

function readNumber(raw: unknown): number | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function useInvoiceList() {
  const route = useRoute()
  const today = currentDateInHoChiMinh()

  const buildingId = ref(readQueryString(route.query.building_id))
  const allYears = ref(route.query.period_year === ALL_YEARS)
  const periodYear = ref(readNumber(route.query.period_year) ?? today.year)
  const periodMonth = ref<number | undefined>(
    allYears.value ? today.month : readNumber(route.query.period_month) ?? today.month,
  )
  const allMonths = ref(allYears.value || route.query.period_month === undefined ? false : periodMonth.value === undefined)
  const initStatus = readQueryEnumArray(route.query.status, LIST_STATUSES)
  const status = ref<InvoiceStatus[]>(initStatus.length > 0 ? initStatus : [...DEFAULT_STATUSES])
  const tenantSearchInput = ref(readQueryString(route.query.tenant_search))
  const page = ref(readNumber(route.query.page) ?? 1)
  const pageSize = ref(LIST_PAGE_SIZE)
  const tenantSearch = computed(() => tenantSearchInput.value.trim())

  const apiQuery = computed(() => ({
    building_id: buildingId.value || undefined,
    period_year: allYears.value ? undefined : periodYear.value,
    period_month: allYears.value || allMonths.value ? undefined : periodMonth.value,
    status: status.value.length > 0 ? status.value : undefined,
    tenant_search: tenantSearch.value || undefined,
    page: page.value,
    page_size: pageSize.value,
  }))

  const { replaceRoute } = useRouteListQuerySync({
    page,
    resetPageOn: [buildingId, allYears, periodYear, periodMonth, allMonths, status, tenantSearchInput],
    syncOn: [page],
    parseRoute(query) {
      buildingId.value = readQueryString(query.building_id)
      allYears.value = query.period_year === ALL_YEARS
      periodYear.value = readNumber(query.period_year) ?? today.year
      periodMonth.value = allYears.value ? undefined : readNumber(query.period_month)
      allMonths.value = allYears.value || query.period_month === undefined ? false : periodMonth.value === undefined
      if (!allMonths.value && periodMonth.value === undefined) periodMonth.value = today.month
      const parsedStatus = readQueryEnumArray(query.status, LIST_STATUSES)
      status.value = parsedStatus.length > 0 ? parsedStatus : [...DEFAULT_STATUSES]
      tenantSearchInput.value = readQueryString(query.tenant_search)
      page.value = readNumber(query.page) ?? 1
    },
    buildQuery() {
      const next: Record<string, string | string[] | undefined> = {}
      next.building_id = buildingId.value || undefined
      next.period_year = allYears.value
        ? ALL_YEARS
        : periodYear.value && (periodYear.value !== today.year || allMonths.value)
          ? String(periodYear.value)
          : undefined
      next.period_month = !allYears.value && !allMonths.value && periodMonth.value && (
        periodYear.value !== today.year || periodMonth.value !== today.month
      )
        ? String(periodMonth.value)
        : undefined
      next.status = !isDefaultStatuses(status.value) ? status.value : undefined
      next.tenant_search = tenantSearch.value || undefined
      next.page = page.value > 1 ? String(page.value) : undefined
      return next
    },
  })

  const { data, status: fetchStatus, error, refresh } = useFetch<
    ApiSuccess<InvoiceListItem[]> & { meta: InvoiceListMeta }
  >('/api/invoices', {
    query: apiQuery,
    watch: [apiQuery],
  })

  const invoices = computed(() => data.value?.data ?? [])
  const meta = computed<InvoiceListMeta>(() =>
    data.value?.meta ?? {
      page: page.value,
      page_size: pageSize.value,
      total: 0,
      total_pages: 1,
    },
  )
  const isLoading = computed(() => fetchStatus.value === 'pending')
  const isInitialLoading = computed(() => isLoading.value && !data.value)
  const errorMessage = computed(() => getApiErrorMessage(error.value, '') || null)
  const errorCode = computed(() => getApiErrorCode(error.value) ?? null)

  function nextPage() {
    if (page.value < meta.value.total_pages) page.value++
  }

  function previousPage() {
    if (page.value > 1) page.value--
  }

  const hasActiveFilters = computed(() =>
    Boolean(buildingId.value)
    || allYears.value
    || periodYear.value !== today.year
    || periodMonth.value !== today.month
    || allMonths.value
    || !isDefaultStatuses(status.value)
    || Boolean(tenantSearchInput.value),
  )

  function resetFilters() {
    buildingId.value = ''
    allYears.value = false
    periodYear.value = today.year
    periodMonth.value = today.month
    allMonths.value = false
    status.value = [...DEFAULT_STATUSES]
    tenantSearchInput.value = ''
    page.value = 1
    replaceRoute()
  }

  return {
    buildingId,
    allYears,
    periodYear,
    periodMonth,
    allMonths,
    status,
    tenantSearchInput,
    page,
    pageSize,
    invoices,
    meta,
    isLoading,
    isInitialLoading,
    errorMessage,
    errorCode,
    hasActiveFilters,
    refresh,
    nextPage,
    previousPage,
    resetFilters,
  }
}
