import type { ApiSuccess } from '~/types/api'
import type { BuildingSummary } from '~/types/property'

/**
 * Occupancy summary for one building (`GET /api/buildings/[id]/summary`).
 * When `enabled` is false (flag `propertySummaryV2` off) no request is ever made.
 */
export function useBuildingSummary(id: MaybeRef<string>, enabled: MaybeRef<boolean>, includeRooms = false) {
  const { data, status, error, refresh: refetch } = useFetch<ApiSuccess<BuildingSummary>>(
    () => `/api/buildings/${encodeURIComponent(toValue(id))}/summary${includeRooms ? '?include=rooms' : ''}`,
    { lazy: true, server: false, immediate: toValue(enabled), watch: false },
  )

  watch([() => toValue(id), () => toValue(enabled)], () => {
    if (toValue(enabled)) void refetch()
  })

  const summary = computed<BuildingSummary | null>(() => (toValue(enabled) ? data.value?.data ?? null : null))
  const isLoading = computed(() => toValue(enabled) && (status.value === 'idle' || status.value === 'pending'))

  // Skeleton only on the initial load: a refresh keeps showing the previous value.
  const occupancyState = computed<'legacy' | 'loading' | 'error' | 'ready'>(() => {
    if (!toValue(enabled)) return 'legacy'
    if (isLoading.value && !summary.value) return 'loading'
    if (error.value) return 'error'
    return 'ready'
  })

  async function refresh() {
    if (!toValue(enabled)) return
    await refetch()
  }

  return { summary, isLoading, error, occupancyState, refresh }
}
