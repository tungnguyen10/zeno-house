import type { MaybeRefOrGetter } from 'vue'
import { getCurrentScope, onScopeDispose } from 'vue'
import { detectPwaInstallEnvironment } from '~/utils/pwa/install-environment'
import { TENANT_PUSH_SUBSCRIPTIONS_API, sameKeyBytes, vapidKeyToBytes } from '~/utils/pwa/tenant-push'
import {
  tenantPushSubscriptionUpsertSchema,
  type TenantPushSubscriptionUpsertInput,
} from '~/utils/validators/tenant-push-subscriptions'

/**
 * Device state for tenant Web Push on this browser installation.
 * `needs-install`: iPhone/iPad outside the Home Screen app, where Safari has no push.
 */
export type PortalPushState = 'checking' | 'unsupported' | 'not-configured' | 'needs-install' | 'denied' | 'on' | 'off'
export type PortalPushEnableResult = 'on' | 'denied' | 'dismissed' | 'needs-install' | 'unavailable' | 'error' | 'cancelled'

/** Logout must never wait on push cleanup longer than this. */
export const PORTAL_PUSH_RELEASE_TIMEOUT_MS = 2000
const PORTAL_PUSH_RELEASE_REQUEST_TIMEOUT_MS = 1500
const PORTAL_PUSH_READY_TIMEOUT_MS = 10_000

/** Stores only a timestamp; no account or device data. */
export const PORTAL_PUSH_OPT_IN_SNOOZE_KEY = 'zeno:portal-push-opt-in-snoozed-until'
export const PORTAL_PUSH_OPT_IN_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

export interface PortalPushSubscriptionLike {
  endpoint: string
  options?: { applicationServerKey?: ArrayBuffer | null } | null
  toJSON: () => { endpoint?: string; keys?: Record<string, string> }
  unsubscribe: () => Promise<boolean>
}

export interface PortalPushManagerLike {
  getSubscription: () => Promise<PortalPushSubscriptionLike | null>
  subscribe?: (options: { userVisibleOnly: true; applicationServerKey: Uint8Array<ArrayBuffer> }) => Promise<PortalPushSubscriptionLike>
}

export interface PortalPushEnvironment {
  vapidPublicKey: string
  supported: () => boolean
  needsInstall: () => boolean
  permission: () => NotificationPermission
  requestPermission: () => Promise<NotificationPermission>
  /** `wait` waits (bounded) for the worker to become ready; otherwise only an existing registration. */
  pushManager: (wait?: boolean) => Promise<PortalPushManagerLike | null>
  save: (body: TenantPushSubscriptionUpsertInput) => Promise<void>
  remove: (endpoint: string) => Promise<void>
  userAgent?: string
}

export interface PortalPushController {
  state: Readonly<Ref<PortalPushState>>
  permission: Readonly<Ref<NotificationPermission | null>>
  busy: Readonly<Ref<boolean>>
  refresh: () => Promise<void>
  /** Call only from a click handler: the permission prompt is its first await. */
  enable: () => Promise<PortalPushEnableResult>
  disable: () => Promise<'off' | 'cancelled'>
}

function applicationServerKey(vapidPublicKey: string): Uint8Array<ArrayBuffer> | null {
  if (!vapidPublicKey) return null
  try {
    return vapidKeyToBytes(vapidPublicKey)
  }
  catch {
    return null
  }
}

async function quietly(task: () => Promise<unknown>) {
  try {
    await task()
  }
  catch {
    // Best effort.
  }
}

export function createPortalPushController(options: {
  env: PortalPushEnvironment
  sessionKey: MaybeRefOrGetter<string>
}): PortalPushController {
  const { env } = options
  const key = applicationServerKey(env.vapidPublicKey)
  const state = ref<PortalPushState>('checking')
  const permission = ref<NotificationPermission | null>(null)
  const busy = ref(false)
  // Bumped on every account change so late async results from A never land on B (A→B→A).
  let version = 0

  function blockedState(): PortalPushState | null {
    if (!key) return 'not-configured'
    if (env.needsInstall()) return 'needs-install'
    if (!env.supported()) return 'unsupported'
    permission.value = env.permission()
    return permission.value === 'denied' ? 'denied' : null
  }

  async function register(subscription: PortalPushSubscriptionLike) {
    const json = subscription.toJSON()
    const parsed = tenantPushSubscriptionUpsertSchema.safeParse({
      endpoint: json.endpoint,
      keys: json.keys,
      userAgent: env.userAgent?.slice(0, 512),
    })
    if (!parsed.success) throw new Error('Unsupported push subscription')
    await env.save(parsed.data)
  }

  async function subscribeAndRegister(manager: PortalPushManagerLike): Promise<PortalPushSubscriptionLike> {
    if (!key || !manager.subscribe) throw new Error('Push subscribe unavailable')
    const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    try {
      await register(subscription)
    }
    catch (error) {
      await quietly(() => subscription.unsubscribe())
      throw error
    }
    return subscription
  }

  async function refresh() {
    const current = version
    const blocked = blockedState()
    if (blocked) {
      state.value = blocked
      return
    }
    try {
      const manager = await env.pushManager(false)
      if (current !== version) return
      let subscription = manager ? await manager.getSubscription() : null
      if (current !== version) return
      const storedKey = subscription?.options?.applicationServerKey
      if (manager && subscription && key && storedKey && permission.value === 'granted' && !sameKeyBytes(storedKey, key)) {
        // The VAPID key was rotated: the old endpoint is dead. This device already opted in,
        // so register it again under the configured key for the signed-in account.
        await quietly(() => subscription!.unsubscribe())
        subscription = null
        if (current !== version) return
        subscription = await subscribeAndRegister(manager)
        if (current !== version) return
      }
      state.value = subscription && permission.value === 'granted' ? 'on' : 'off'
    }
    catch {
      if (current === version) state.value = 'off'
    }
  }

  async function enable(): Promise<PortalPushEnableResult> {
    if (busy.value) return 'cancelled'
    if (!key) return 'unavailable'
    if (env.needsInstall()) return 'needs-install'
    if (!env.supported()) return 'unavailable'
    const current = version
    busy.value = true
    let subscription: PortalPushSubscriptionLike | null = null
    try {
      const result = await env.requestPermission()
      if (current !== version) return 'cancelled'
      permission.value = result
      if (result === 'denied') {
        state.value = 'denied'
        return 'denied'
      }
      if (result !== 'granted') return 'dismissed'
      const manager = await env.pushManager(true)
      if (!manager?.subscribe) throw new Error('Push manager unavailable')
      if (current !== version) return 'cancelled'
      subscription = await manager.getSubscription() ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      if (current !== version) {
        await quietly(() => subscription!.unsubscribe())
        return 'cancelled'
      }
      await register(subscription)
      if (current !== version) {
        await quietly(() => subscription!.unsubscribe())
        return 'cancelled'
      }
      state.value = 'on'
      return 'on'
    }
    catch {
      if (subscription) await quietly(() => subscription!.unsubscribe())
      if (current !== version) return 'cancelled'
      state.value = 'off'
      return 'error'
    }
    finally {
      if (current === version) busy.value = false
    }
  }

  async function disable(): Promise<'off' | 'cancelled'> {
    if (busy.value) return 'cancelled'
    const current = version
    busy.value = true
    try {
      const manager = await env.pushManager(false)
      const subscription = manager ? await manager.getSubscription() : null
      if (subscription) {
        // Server first, so the dispatcher stops; then the browser endpoint.
        await quietly(() => env.remove(subscription.endpoint))
        await quietly(() => subscription.unsubscribe())
      }
      if (current !== version) return 'cancelled'
      state.value = 'off'
      return 'off'
    }
    finally {
      if (current === version) busy.value = false
    }
  }

  const stopSession = watch(() => toValue(options.sessionKey), () => {
    version++
    busy.value = false
    state.value = 'checking'
    void refresh()
  }, { flush: 'sync' })
  if (getCurrentScope()) onScopeDispose(stopSession)

  return { state: readonly(state), permission: readonly(permission), busy: readonly(busy), refresh, enable, disable }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms) })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function browserSupportsPush(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
}

async function browserPushManager(wait = false): Promise<PortalPushManagerLike | null> {
  if (!browserSupportsPush()) return null
  const registration = wait
    ? await withTimeout(navigator.serviceWorker.ready, PORTAL_PUSH_READY_TIMEOUT_MS)
    : await navigator.serviceWorker.getRegistration()
  return (registration?.pushManager as unknown as PortalPushManagerLike | undefined) ?? null
}

async function removeSubscription(endpoint: string, timeout?: number) {
  await apiFetch(TENANT_PUSH_SUBSCRIPTIONS_API, { method: 'DELETE', body: { endpoint }, timeout })
}

function isStandaloneDisplay(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** Browser + Nuxt wiring for the device push setting and the opt-in card. */
export function usePortalPushSubscription(): PortalPushController {
  const config = useRuntimeConfig()
  const env: PortalPushEnvironment = {
    vapidPublicKey: String(config.public.vapidPublicKey ?? ''),
    supported: browserSupportsPush,
    needsInstall: () => typeof window !== 'undefined'
      && detectPwaInstallEnvironment(navigator).isAppleMobile
      && !isStandaloneDisplay(),
    permission: () => (typeof Notification === 'undefined' ? 'default' : Notification.permission),
    requestPermission: () => Notification.requestPermission(),
    pushManager: browserPushManager,
    save: async (body) => { await apiFetch(TENANT_PUSH_SUBSCRIPTIONS_API, { method: 'PUT', body }) },
    remove: endpoint => removeSubscription(endpoint),
    userAgent: typeof navigator === 'undefined' ? undefined : navigator.userAgent,
  }
  const controller = createPortalPushController({ env, sessionKey: usePortalSessionKey('push-device') })
  onMounted(() => { void controller.refresh() })
  return controller
}

/**
 * Logout/account switch: drop this device's endpoint on the server and in the
 * browser before sign-out. Best effort and bounded so sign-out is never blocked.
 */
export async function releasePortalPushDevice(
  deps: Pick<PortalPushEnvironment, 'pushManager' | 'remove'> = {
    pushManager: () => browserPushManager(false),
    remove: endpoint => removeSubscription(endpoint, PORTAL_PUSH_RELEASE_REQUEST_TIMEOUT_MS),
  },
  timeoutMs = PORTAL_PUSH_RELEASE_TIMEOUT_MS,
): Promise<void> {
  const work = (async () => {
    const manager = await deps.pushManager()
    const subscription = manager ? await manager.getSubscription() : null
    if (!subscription) return
    await quietly(() => deps.remove(subscription.endpoint))
    await quietly(() => subscription.unsubscribe())
  })().catch(() => undefined)
  await withTimeout(work, timeoutMs)
}

export function isPortalPushOptInSnoozed(now = Date.now()): boolean {
  try {
    const until = Number(localStorage.getItem(PORTAL_PUSH_OPT_IN_SNOOZE_KEY))
    return Number.isFinite(until) && until > now
  }
  catch {
    return false
  }
}

export function snoozePortalPushOptIn(now = Date.now()) {
  try {
    localStorage.setItem(PORTAL_PUSH_OPT_IN_SNOOZE_KEY, String(now + PORTAL_PUSH_OPT_IN_SNOOZE_MS))
  }
  catch {
    // Private mode: the card simply comes back next visit.
  }
}
