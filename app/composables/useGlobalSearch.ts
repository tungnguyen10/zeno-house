import { useDebounceFn } from '@vueuse/core'
import type { ApiSuccess } from '~/types/api'
import type { GlobalSearchItem, GlobalSearchResponse } from '~/types/search'
import { SEARCH_MIN_LENGTH } from '~/utils/constants/search'
import { createLatestGuard } from '~/utils/contracts/latest-guard'

export function useGlobalSearch(options: { debounceMs?: number } = {}) {
  const term = ref('')
  const result = ref<GlobalSearchResponse | null>(null)
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const guard = createLatestGuard()

  async function run(value: string) {
    // A debounced call outlives reset() or a shortened term, so re-check the current term.
    if (value !== term.value.trim()) return
    const isCurrent = guard()
    try {
      const res = await apiFetch<ApiSuccess<GlobalSearchResponse>>('/api/search', { query: { q: value } })
      if (!isCurrent()) return
      result.value = res.data
      status.value = 'ready'
    }
    catch {
      if (!isCurrent()) return
      result.value = null
      status.value = 'error'
    }
  }

  const debounced = useDebounceFn(run, options.debounceMs ?? 250)

  watch(term, (value) => {
    const trimmed = value.trim()
    if (trimmed.length < SEARCH_MIN_LENGTH) {
      guard()
      result.value = null
      status.value = 'idle'
      return
    }
    status.value = 'loading'
    void debounced(trimmed)
  })

  const flatItems = computed<GlobalSearchItem[]>(() => result.value?.groups.flatMap(group => group.items) ?? [])

  function reset() {
    guard()
    term.value = ''
    result.value = null
    status.value = 'idle'
  }

  return { term, result, status, flatItems, reset }
}
