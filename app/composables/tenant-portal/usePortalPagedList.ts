import type { Ref } from 'vue'
import type { ApiSuccess } from '~/types/api'
import { getApiErrorMessage } from '~/utils/api-error'

export interface PortalPageMeta extends Record<string, unknown> {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface PortalPagedListOptions {
  key: MaybeRefOrGetter<string>
  url: string
  query?: Record<string, string | number>
  pageSize: number
  errorMessage: string
  /** Query param carrying the page size: `page_size` for invoices, `limit` for requests. */
  pageSizeParam?: 'page_size' | 'limit'
}

type PortalPage<T> = ApiSuccess<T[], PortalPageMeta>

/** Account-scoped paged list: page one via useFetch, later pages appended through apiFetch. */
export function usePortalPagedList<T extends { id: string }>(options: PortalPagedListOptions) {
  const sizeParam = options.pageSizeParam ?? 'page_size'
  const baseQuery = options.query ?? {}
  const { data, status, error, refresh: refreshFirstPage } = useFetch<PortalPage<T>>(options.url, {
    key: options.key,
    query: { ...baseQuery, page: 1, [sizeParam]: options.pageSize },
    default: () => ({ data: [], meta: { total: 0, page: 1, limit: options.pageSize, totalPages: 0 } }),
  })

  const extraItems = ref<T[]>([]) as Ref<T[]>
  const currentPage = ref(1)
  const loadingMore = ref(false)
  const loadMoreError = ref<string | null>(null)
  let listVersion = 0

  function resetPages() {
    listVersion += 1
    extraItems.value = []
    currentPage.value = 1
    loadingMore.value = false
    loadMoreError.value = null
  }
  watch(() => toValue(options.key), resetPages, { flush: 'sync' })
  watch(() => data.value?.data, resetPages, { flush: 'sync' })

  const items = computed<T[]>(() => {
    const merged = new Map<string, T>()
    for (const item of [...(data.value?.data ?? []), ...extraItems.value]) {
      if (!merged.has(item.id)) merged.set(item.id, item)
    }
    return [...merged.values()]
  })
  const total = computed(() => data.value?.meta?.total ?? items.value.length)
  const totalPages = computed(() => data.value?.meta?.totalPages ?? 1)
  const hasMore = computed(() => currentPage.value < totalPages.value)

  async function refresh(): Promise<void> {
    resetPages()
    await refreshFirstPage()
  }

  async function loadMore(): Promise<void> {
    if (!hasMore.value || loadingMore.value) return
    loadingMore.value = true
    loadMoreError.value = null
    const nextPage = currentPage.value + 1
    const version = listVersion
    const actor = toValue(options.key)
    const isCurrent = () => version === listVersion && actor === toValue(options.key)
    try {
      const response = await apiFetch<PortalPage<T>>(options.url, {
        query: { ...baseQuery, page: nextPage, [sizeParam]: options.pageSize },
      })
      if (!isCurrent()) return
      const known = new Set(items.value.map(item => item.id))
      extraItems.value.push(...response.data.filter(item => !known.has(item.id)))
      currentPage.value = response.meta?.page ?? nextPage
    }
    catch (caught) {
      if (isCurrent()) loadMoreError.value = getApiErrorMessage(caught, options.errorMessage)
    }
    finally {
      if (isCurrent()) loadingMore.value = false
    }
  }

  return { items, total, status, error, hasMore, loadMore, loadingMore, loadMoreError, refresh }
}
