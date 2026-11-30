import { getCurrentScope, onScopeDispose, type MaybeRefOrGetter } from 'vue'

/** Refresh server-owned data after returning from a bank app; never change payment state locally. */
export function usePortalRefreshOnReturn(
  refresh: () => Promise<unknown>,
  sessionKey: MaybeRefOrGetter<string>,
) {
  let generation = 0
  let disposed = false
  let lastRefresh = -Infinity
  let refreshing = false
  let leftPage = false

  watch(() => toValue(sessionKey), () => {
    generation++
    lastRefresh = -Infinity
    refreshing = false
    // A return started by A is not a return for B. B's subsequent events work.
    leftPage = false
  }, { flush: 'sync' })

  async function refreshIfCurrent() {
    if (disposed || refreshing || document.visibilityState === 'hidden' || !navigator.onLine) return
    if (Date.now() - lastRefresh < 3_000) return
    const version = generation
    refreshing = true
    lastRefresh = Date.now()
    try {
      await refresh()
    }
    catch {
      // The consumer renders its useFetch error and an explicit retry action.
    }
    finally {
      if (version === generation && !disposed) refreshing = false
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      leftPage = true
      return
    }
    if (leftPage) {
      leftPage = false
      void refreshIfCurrent()
    }
  }

  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted) void refreshIfCurrent()
  }

  function onOnline() { void refreshIfCurrent() }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('online', onOnline)
  })
  function dispose() {
    disposed = true
    generation++
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pageshow', onPageShow)
    window.removeEventListener('online', onOnline)
  }
  if (getCurrentScope()) onScopeDispose(dispose)
}
