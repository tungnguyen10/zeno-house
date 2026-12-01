import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import {
  PORTAL_NOTIFICATION_POLL_MS,
  createPortalNotificationCoordinator,
  listenPortalWorkerMessages,
} from '~/composables/tenant-portal/usePortalNotifications'
import type { TenantNotificationSummary } from '~/types/tenant-notifications'

const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')

function visibility(value: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}

type Pending = { resolve: (value: TenantNotificationSummary) => void; reject: (reason: unknown) => void; signal: AbortSignal }

const scopes: ReturnType<typeof effectScope>[] = []
let pending: Pending[] = []
let inFlight = 0
let maxInFlight = 0

const fetchSummary = vi.fn((signal: AbortSignal) => new Promise<TenantNotificationSummary>((resolve, reject) => {
  inFlight++
  maxInFlight = Math.max(maxInFlight, inFlight)
  const done = () => { inFlight-- }
  pending.push({
    resolve: value => { done(); resolve(value) },
    reject: reason => { done(); reject(reason) },
    signal,
  })
}))

function setup(options: { online?: boolean; authenticated?: boolean; session?: string } = {}) {
  const online = ref(options.online ?? true)
  const authenticated = ref(options.authenticated ?? true)
  const sessionKey = ref(options.session ?? 'portal-a-notifications')
  const scope = effectScope()
  scopes.push(scope)
  const coordinator = scope.run(() => createPortalNotificationCoordinator({
    fetchSummary,
    sessionKey,
    authenticated,
    online,
  }))!
  coordinator.start()
  return { coordinator, online, authenticated, sessionKey }
}

async function settle(index: number, summary: TenantNotificationSummary) {
  pending[index]!.resolve(summary)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  pending = []
  inFlight = 0
  maxInFlight = 0
  visibility('visible')
})

afterEach(() => {
  scopes.forEach(scope => scope.stop())
  scopes.length = 0
  vi.clearAllMocks()
  vi.useRealTimers()
  if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility)
  else Reflect.deleteProperty(document, 'visibilityState')
})

describe('portal notification coordinator', () => {
  it('fetches immediately on entry and then every 30 s only after the previous request finished', async () => {
    const { coordinator } = setup()
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledOnce()

    // Slow response: no second request while the first is still pending.
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 2)
    expect(fetchSummary).toHaveBeenCalledOnce()

    await settle(0, { unreadCount: 2, revision: 'r1' })
    expect(coordinator.unreadCount.value).toBe(2)
    expect(coordinator.revision.value).toBe('r1')

    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS - 1)
    expect(fetchSummary).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    expect(maxInFlight).toBe(1)
  })

  it('does not poll while offline and refreshes immediately when the connection returns', async () => {
    const { online } = setup({ online: false })
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 3)
    expect(fetchSummary).not.toHaveBeenCalled()

    online.value = true
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledOnce()
  })

  it('does not fetch for a signed-out shell', async () => {
    const { coordinator } = setup({ authenticated: false })
    coordinator.invalidate()
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 2)
    expect(fetchSummary).not.toHaveBeenCalled()
  })

  it('coalesces a poll tick, focus, visibility and online firing together into exactly one fetch', async () => {
    const { coordinator } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 1, revision: 'r1' })
    expect(fetchSummary).toHaveBeenCalledOnce()

    vi.advanceTimersByTime(PORTAL_NOTIFICATION_POLL_MS)
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('online'))
    visibility('visible')
    coordinator.invalidate()
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    expect(maxInFlight).toBe(1)
  })

  it('runs one follow-up after the in-flight request when invalidated mid-flight, never overlapping', async () => {
    const { coordinator } = setup()
    await flushPromises()
    coordinator.invalidate()
    coordinator.invalidate()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledOnce()

    await settle(0, { unreadCount: 3, revision: 'r1' })
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    await settle(1, { unreadCount: 2, revision: 'r2' })
    expect(coordinator.unreadCount.value).toBe(2)
    expect(maxInFlight).toBe(1)
  })

  it('drops passive focus/visibility signals that arrive while a request is already in flight', async () => {
    setup()
    await flushPromises()
    window.dispatchEvent(new Event('focus'))
    visibility('visible')
    await flushPromises()
    await settle(0, { unreadCount: 1, revision: 'r1' })
    expect(fetchSummary).toHaveBeenCalledOnce()
  })

  it('keeps the last count on error and backs off exponentially', async () => {
    const { coordinator } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 4, revision: 'r1' })

    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    pending[1]!.reject(new Error('network'))
    await flushPromises()
    expect(coordinator.unreadCount.value).toBe(4)
    expect(coordinator.stale.value).toBe(true)

    // First failure waits longer than the regular cadence.
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    expect(fetchSummary).toHaveBeenCalledTimes(3)

    pending[2]!.reject(new Error('network'))
    await flushPromises()
    expect(coordinator.unreadCount.value).toBe(4)
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 4 - 1)
    expect(fetchSummary).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchSummary).toHaveBeenCalledTimes(4)

    await settle(3, { unreadCount: 1, revision: 'r2' })
    expect(coordinator.stale.value).toBe(false)
    expect(coordinator.unreadCount.value).toBe(1)
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    expect(fetchSummary).toHaveBeenCalledTimes(5)
  })

  it('stops while hidden, aborts the in-flight request, and fetches immediately when visible again', async () => {
    const { coordinator } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 2, revision: 'r1' })

    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    visibility('hidden')
    expect(pending[1]!.signal.aborted).toBe(true)
    pending[1]!.resolve({ unreadCount: 9, revision: 'late' })
    await flushPromises()
    expect(coordinator.unreadCount.value).toBe(2)

    coordinator.invalidate()
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 4)
    expect(fetchSummary).toHaveBeenCalledTimes(2)

    visibility('visible')
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(3)
  })

  it('discards a stale response across A→B→A and never shows A\'s count to B', async () => {
    const { coordinator, sessionKey } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 5, revision: 'a1' })

    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS)
    expect(fetchSummary).toHaveBeenCalledTimes(2)

    sessionKey.value = 'portal-b-notifications'
    expect(coordinator.unreadCount.value).toBe(0)
    expect(coordinator.revision.value).toBeNull()
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(3)

    sessionKey.value = 'portal-a-notifications'
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(4)

    // Old A and B responses arrive after the switch back: both ignored.
    pending[1]!.resolve({ unreadCount: 7, revision: 'a-old' })
    pending[2]!.resolve({ unreadCount: 1, revision: 'b1' })
    await flushPromises()
    expect(coordinator.unreadCount.value).toBe(0)
    expect(coordinator.revision.value).toBeNull()

    await settle(3, { unreadCount: 3, revision: 'a2' })
    expect(coordinator.unreadCount.value).toBe(3)
    expect(coordinator.revision.value).toBe('a2')
  })

  it('stops polling after logout and dispose', async () => {
    const { coordinator, authenticated } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 1, revision: 'r1' })
    authenticated.value = false
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 2)
    expect(fetchSummary).toHaveBeenCalledOnce()

    authenticated.value = true
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    coordinator.dispose()
    expect(pending[1]!.signal.aborted).toBe(true)
    window.dispatchEvent(new Event('focus'))
    coordinator.invalidate()
    await vi.advanceTimersByTimeAsync(PORTAL_NOTIFICATION_POLL_MS * 2)
    expect(fetchSummary).toHaveBeenCalledTimes(2)
  })
})

describe('service-worker messages', () => {
  const origin = 'https://zeno.example'

  function workerTarget() {
    const target = new EventTarget()
    const post = (data: unknown) => target.dispatchEvent(Object.assign(new Event('message'), { data }))
    return { target, post }
  }

  it('invalidates the coordinator exactly once per worker invalidation message', async () => {
    const { coordinator } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 0, revision: 'r0' })
    const { target, post } = workerTarget()
    const open = vi.fn()
    const invalidate = vi.fn(coordinator.invalidate)
    listenPortalWorkerMessages(target, { invalidate, open, origin })

    post({ type: 'tenant-notifications:invalidate' })
    await flushPromises()

    expect(invalidate).toHaveBeenCalledOnce()
    expect(fetchSummary).toHaveBeenCalledTimes(2)
    expect(open).not.toHaveBeenCalled()
  })

  it('defers a worker invalidation received while hidden until the tab is visible again', async () => {
    const { coordinator } = setup()
    await flushPromises()
    await settle(0, { unreadCount: 0, revision: 'r0' })
    const { target, post } = workerTarget()
    listenPortalWorkerMessages(target, { invalidate: coordinator.invalidate, open: vi.fn(), origin })

    visibility('hidden')
    post({ type: 'tenant-notifications:invalidate' })
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledOnce()

    visibility('visible')
    await flushPromises()
    expect(fetchSummary).toHaveBeenCalledTimes(2)
  })

  it('opens only sanitized inbox paths, ignores unknown messages, and stops after cleanup', () => {
    const { target, post } = workerTarget()
    const invalidate = vi.fn()
    const open = vi.fn()
    const stop = listenPortalWorkerMessages(target, { invalidate, open, origin })

    post({ type: 'tenant-notifications:open', url: '/portal/notifications/n_7' })
    post({ type: 'tenant-notifications:open', url: 'https://evil.example/x' })
    post({ type: 'SKIP_WAITING' })
    post('tenant-notifications:invalidate')
    post(null)
    expect(open.mock.calls).toEqual([['/portal/notifications/n_7'], ['/portal/notifications']])
    expect(invalidate).not.toHaveBeenCalled()

    stop()
    post({ type: 'tenant-notifications:invalidate' })
    expect(invalidate).not.toHaveBeenCalled()
  })
})
