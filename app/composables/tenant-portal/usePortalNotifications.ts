import type { InjectionKey, MaybeRefOrGetter, Ref } from 'vue'
import { getCurrentScope, onScopeDispose } from 'vue'
import type { ApiSuccess } from '~/types/api'
import type { TenantNotificationSummary } from '~/types/tenant-notifications'
import { portalSessionIdentity } from '~/utils/tenant-portal/session'
import {
  TENANT_PUSH_INVALIDATE_MESSAGE,
  TENANT_PUSH_OPEN_MESSAGE,
  resolveTenantNotificationPath,
} from '~/utils/pwa/tenant-push'

/** Target cadence for a visible, online tab; browsers may throttle or suspend it. */
export const PORTAL_NOTIFICATION_POLL_MS = 30_000
export const PORTAL_NOTIFICATION_MAX_BACKOFF_MS = 5 * 60_000

export interface PortalNotificationCoordinator {
  /** Server-owned unread count; kept (never reset to 0) when a refresh fails. */
  unreadCount: Readonly<Ref<number>>
  /** Server revision; `null` until the current session's first summary arrives. */
  revision: Readonly<Ref<string | null>>
  /** True when the latest summary request failed and the shown count may be old. */
  stale: Readonly<Ref<boolean>>
  /**
   * Request an immediate summary refresh. Bursts coalesce into one request; a call
   * during an in-flight request schedules one follow-up. While hidden, offline or
   * signed out it is a no-op: the coordinator refetches when it becomes active again.
   * Used by inbox entry, mark-read success and (V1b) service-worker messages.
   */
  invalidate: () => void
  start: () => void
  dispose: () => void
}

export interface PortalNotificationCoordinatorOptions {
  fetchSummary: (signal: AbortSignal) => Promise<TenantNotificationSummary>
  sessionKey: MaybeRefOrGetter<string>
  authenticated: MaybeRefOrGetter<boolean>
  online: MaybeRefOrGetter<boolean>
}

function backoffDelay(failures: number): number {
  return Math.min(PORTAL_NOTIFICATION_POLL_MS * 2 ** failures, PORTAL_NOTIFICATION_MAX_BACKOFF_MS)
}

export function createPortalNotificationCoordinator(
  options: PortalNotificationCoordinatorOptions,
): PortalNotificationCoordinator {
  const unreadCount = ref(0)
  const revision = ref<string | null>(null)
  const stale = ref(false)

  let started = false
  let disposed = false
  let generation = 0
  let controller: AbortController | null = null
  let inFlight = false
  let followUp = false
  let queued = false
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function isActive(): boolean {
    return started && !disposed
      && toValue(options.authenticated)
      && toValue(options.online)
      && document.visibilityState !== 'hidden'
  }

  function clearTimer() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  /** Abandon the current request and timer; any late settlement is ignored. */
  function halt() {
    generation++
    clearTimer()
    controller?.abort()
    controller = null
    inFlight = false
    followUp = false
  }

  function schedule(delay: number) {
    clearTimer()
    if (!isActive()) return
    timer = setTimeout(() => {
      timer = undefined
      request()
    }, delay)
  }

  /**
   * `changed` marks a known server-side change (mark-read, worker message) that the
   * in-flight request may predate; passive signals (timer, focus, visibility) are
   * already answered by the in-flight request.
   */
  function request(changed = false) {
    if (!isActive()) return
    if (inFlight) {
      if (changed) followUp = true
      return
    }
    if (queued) return
    // Signals fired in the same task (timer, focus, visibility, online) share one run.
    queued = true
    queueMicrotask(() => {
      queued = false
      void run()
    })
  }

  async function run() {
    if (!isActive() || inFlight) return
    clearTimer()
    const version = generation
    const current = new AbortController()
    controller = current
    inFlight = true
    followUp = false
    try {
      const summary = await options.fetchSummary(current.signal)
      if (version !== generation) return
      unreadCount.value = summary.unreadCount
      revision.value = summary.revision
      stale.value = false
      failures = 0
    }
    catch {
      if (version !== generation) return
      stale.value = true
      failures++
    }
    finally {
      if (version === generation) {
        inFlight = false
        controller = null
        if (followUp) {
          followUp = false
          request(true)
        }
        else {
          schedule(failures ? backoffDelay(failures) : PORTAL_NOTIFICATION_POLL_MS)
        }
      }
    }
  }

  function onActivityChange() {
    if (isActive()) request()
    else halt()
  }

  function onVisibilityChange() { onActivityChange() }
  function onFocus() { request() }
  function onPageShow(event: PageTransitionEvent) { if (event.persisted) request() }

  const stopSession = watch(() => toValue(options.sessionKey), () => {
    halt()
    unreadCount.value = 0
    revision.value = null
    stale.value = false
    failures = 0
    request()
  }, { flush: 'sync' })
  const stopActivity = watch(
    [() => toValue(options.authenticated), () => toValue(options.online)],
    onActivityChange,
    { flush: 'sync' },
  )

  function start() {
    if (started || disposed) return
    started = true
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', onFocus)
    window.addEventListener('pageshow', onPageShow)
    request()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    halt()
    stopSession()
    stopActivity()
    if (!started) return
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('pageshow', onPageShow)
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return {
    unreadCount: readonly(unreadCount),
    revision: readonly(revision),
    stale: readonly(stale),
    invalidate: () => request(true),
    start,
    dispose,
  }
}

export interface PortalWorkerMessageHandlers {
  invalidate: () => void
  /** Navigate through the router so route and unsaved-changes guards still apply. */
  open: (path: string) => void
  origin: string
}

/**
 * Listen to tenant-notification messages from the service worker. An invalidation
 * maps to `coordinator.invalidate()`, which is a no-op while hidden; the coordinator
 * already refetches when the tab becomes visible again.
 */
export function listenPortalWorkerMessages(target: EventTarget, handlers: PortalWorkerMessageHandlers): () => void {
  function onMessage(event: Event) {
    const data = (event as MessageEvent).data as { type?: unknown; url?: unknown } | null
    if (!data || typeof data !== 'object') return
    if (data.type === TENANT_PUSH_INVALIDATE_MESSAGE) handlers.invalidate()
    else if (data.type === TENANT_PUSH_OPEN_MESSAGE) handlers.open(resolveTenantNotificationPath(data.url, handlers.origin))
  }
  target.addEventListener('message', onMessage)
  return () => target.removeEventListener('message', onMessage)
}

const PORTAL_NOTIFICATIONS_KEY: InjectionKey<PortalNotificationCoordinator> = Symbol('portal-notifications')

/**
 * Create the single notification coordinator for the portal shell. Call once in
 * the tenant layout; header and inbox pages read it with `usePortalNotifications()`.
 * `online` should be the shell's `usePortalConnection().online`.
 */
export function providePortalNotifications(online: MaybeRefOrGetter<boolean>): PortalNotificationCoordinator {
  const user = useSupabaseUser()
  const coordinator = createPortalNotificationCoordinator({
    sessionKey: usePortalSessionKey('notifications'),
    authenticated: () => portalSessionIdentity(user.value) !== null,
    online,
    fetchSummary: async signal => (await apiFetch<ApiSuccess<TenantNotificationSummary>>(
      '/api/tenant/notifications/summary',
      { signal },
    )).data,
  })
  provide(PORTAL_NOTIFICATIONS_KEY, coordinator)
  const router = useRouter()
  let stopWorkerMessages = () => {}
  onMounted(() => {
    coordinator.start()
    if (!('serviceWorker' in navigator)) return
    stopWorkerMessages = listenPortalWorkerMessages(navigator.serviceWorker, {
      invalidate: coordinator.invalidate,
      open: path => { void router.push(path).catch(() => undefined) },
      origin: window.location.origin,
    })
  })
  onBeforeUnmount(() => {
    stopWorkerMessages()
    coordinator.dispose()
  })
  return coordinator
}

export function usePortalNotifications(): PortalNotificationCoordinator {
  const coordinator = inject(PORTAL_NOTIFICATIONS_KEY, null)
  if (!coordinator) throw new Error('usePortalNotifications() requires providePortalNotifications() in the tenant layout')
  return coordinator
}
