import type { MaybeRefOrGetter } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { ReceivablesOverview } from '~/types/finance'

/** `off`: not allowed, not enabled, or the server flag is off. The screen then shows no finance block at all. */
export type ReceivablesState = 'off' | 'loading' | 'error' | 'ready'

/** Receivables endpoint of the Dashboard or of one building. Disabled = no request is ever made. */
export function useReceivables(url: MaybeRefOrGetter<string>, enabled: boolean) {
  const { data, status, error, refresh: refetch } = useFetch<ApiSuccess<ReceivablesOverview | null>>(
    () => toValue(url),
    // The URL is the key: after a scope change, figures of the old scope are never shown.
    { key: computed(() => `receivables:${toValue(url)}`), lazy: true, server: false, immediate: enabled, watch: enabled ? undefined : false },
  )

  const overview = computed<ReceivablesOverview | null>(() => (enabled ? data.value?.data ?? null : null))
  const state = computed<ReceivablesState>(() => {
    if (!enabled) return 'off'
    if (overview.value && !error.value) return 'ready'
    // The server already said the feature is off: no skeleton while asking again.
    if (data.value?.data === null && !error.value) return 'off'
    if (status.value === 'idle' || status.value === 'pending') return 'loading'
    return error.value ? 'error' : 'off'
  })

  async function refresh() {
    if (enabled) await refetch()
  }

  return { overview, state, refresh }
}
