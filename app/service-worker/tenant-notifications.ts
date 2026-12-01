// Tenant Web Push handling for the service worker. Plain functions over a narrow
// worker surface so they can be unit-tested without a real ServiceWorkerGlobalScope.
import {
  TENANT_PUSH_BODY,
  TENANT_PUSH_INVALIDATE_MESSAGE,
  TENANT_PUSH_OPEN_MESSAGE,
  TENANT_PUSH_SUBSCRIPTIONS_API,
  TENANT_PUSH_TITLE,
  parseTenantPushPayload,
  resolveTenantNotificationPath,
  tenantNotificationPath,
  tenantNotificationTag,
  type PushMessageDataLike,
} from '../utils/pwa/tenant-push'

interface ExtendableEventLike {
  waitUntil: (promise: Promise<unknown>) => void
}

export interface TenantPushEventLike extends ExtendableEventLike {
  data?: PushMessageDataLike | null
}

export interface TenantNotificationClickEventLike extends ExtendableEventLike {
  notification: { close: () => void; data?: { url?: unknown } | null }
}

interface PushSubscriptionLike {
  toJSON: () => { endpoint?: string; keys?: Record<string, string> }
}

export interface TenantPushSubscriptionChangeEventLike extends ExtendableEventLike {
  newSubscription?: PushSubscriptionLike | null
  oldSubscription?: { options?: { applicationServerKey?: ArrayBuffer | null } } | null
}

interface WindowClientLike {
  url: string
  focused?: boolean
  postMessage: (message: unknown) => void
  focus: () => Promise<unknown>
}

export interface TenantPushWorkerScope {
  location: { origin: string }
  registration: {
    showNotification: (title: string, options: NotificationOptions) => Promise<void>
    pushManager: {
      subscribe: (options: { userVisibleOnly: boolean; applicationServerKey: ArrayBuffer }) => Promise<PushSubscriptionLike>
    }
  }
  clients: {
    matchAll: (options: { type: 'window'; includeUncontrolled: boolean }) => Promise<readonly WindowClientLike[]>
    openWindow: (url: string) => Promise<unknown>
  }
  fetch: typeof fetch
}

function windowClients(scope: TenantPushWorkerScope) {
  return scope.clients.matchAll({ type: 'window', includeUncontrolled: true })
}

function isPortalClient(client: WindowClientLike, origin: string): boolean {
  try {
    const url = new URL(client.url)
    return url.origin === origin && (url.pathname === '/portal' || url.pathname.startsWith('/portal/'))
  }
  catch {
    return false
  }
}

async function notifyClients(scope: TenantPushWorkerScope) {
  const clients = await windowClients(scope)
  for (const client of clients) {
    try {
      client.postMessage({ type: TENANT_PUSH_INVALIDATE_MESSAGE })
    }
    catch {
      // A detached client must not stop the others or the notification.
    }
  }
}

/**
 * Always show the neutral notification, even when a portal tab is focused, and
 * independently ask open tabs to refresh. No API call, toast or mark-read here.
 */
export function handleTenantPush(event: TenantPushEventLike, scope: TenantPushWorkerScope) {
  const { notificationId } = parseTenantPushPayload(event.data)
  const shown = Promise.resolve().then(() => scope.registration.showNotification(TENANT_PUSH_TITLE, {
    body: TENANT_PUSH_BODY,
    tag: tenantNotificationTag(notificationId),
    data: { url: tenantNotificationPath(notificationId) },
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  }))
  const notified = Promise.resolve().then(() => notifyClients(scope))
  event.waitUntil(Promise.allSettled([shown, notified]))
}

async function openNotificationTarget(scope: TenantPushWorkerScope, url: string) {
  let clients: readonly WindowClientLike[] = []
  try {
    clients = await windowClients(scope)
  }
  catch {
    clients = []
  }
  const portalClients = clients.filter(client => isPortalClient(client, scope.location.origin))
  const target = portalClients.find(client => client.focused) ?? portalClients[0]
  if (target) {
    try {
      await target.focus()
      // The tab navigates itself so its route and unsaved-changes guards still run.
      target.postMessage({ type: TENANT_PUSH_OPEN_MESSAGE, url })
      return
    }
    catch {
      // Fall through to a separate window rather than forcing the existing tab.
    }
  }
  await scope.clients.openWindow(url)
}

export function handleTenantNotificationClick(event: TenantNotificationClickEventLike, scope: TenantPushWorkerScope) {
  event.notification.close()
  const url = resolveTenantNotificationPath(event.notification.data?.url, scope.location.origin)
  event.waitUntil(openNotificationTarget(scope, url).catch(() => undefined))
}

async function resubscribe(event: TenantPushSubscriptionChangeEventLike, scope: TenantPushWorkerScope) {
  let subscription = event.newSubscription ?? null
  if (!subscription) {
    const applicationServerKey = event.oldSubscription?.options?.applicationServerKey
    if (!applicationServerKey) return
    subscription = await scope.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
  }
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) return
  // 401/403 means the session is gone; the old endpoint is left to expire.
  await scope.fetch(TENANT_PUSH_SUBSCRIPTIONS_API, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }),
  })
}

export function handleTenantPushSubscriptionChange(
  event: TenantPushSubscriptionChangeEventLike,
  scope: TenantPushWorkerScope,
) {
  event.waitUntil(resubscribe(event, scope).catch(() => undefined))
}
