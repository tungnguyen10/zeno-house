import { onScopeDispose } from 'vue'
import { createLatestGuard } from '~/utils/contracts/latest-guard'
import { readHandoverSuggestions, type HandoverReadings } from '~/utils/contracts/handover-prefill'

export function useHandoverSuggestions({
  roomId, handoverDate, accountId = () => '',
}: {
  roomId: () => string
  handoverDate: () => string
  accountId?: () => string
}) {
  const result = shallowRef<{
    room: string
    date: string
    owner: string
    readings: HandoverReadings
  } | null>(null)
  const suggestions = computed(() => {
    const current = result.value
    return current?.room === roomId() && current.date === handoverDate() && current.owner === accountId()
      ? current.readings
      : null
  })
  const loading = ref(false)
  const failed = ref(false)
  const latest = createLatestGuard()

  watch([roomId, handoverDate, accountId], async ([room, date, owner]) => {
    const isLatest = latest()
    result.value = null
    loading.value = false
    failed.value = false

    if (!room || !date) return
    const isCurrent = () => isLatest() && room === roomId() && date === handoverDate() && owner === accountId()
    loading.value = true
    try {
      const readings = await readHandoverSuggestions(room, date)
      if (isCurrent()) result.value = { room, date, owner, readings }
    }
    catch { if (isCurrent()) failed.value = true }
    finally { if (isCurrent()) loading.value = false }
  }, { immediate: true })

  onScopeDispose(() => { latest() })
  return { suggestions, loading, failed }
}
