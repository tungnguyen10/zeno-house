// Shared by the service worker and the portal app. Keep this module free of
// Nuxt/Vue imports: the worker bundle imports it by relative path.

export const TENANT_PUSH_INBOX_PATH = '/portal/notifications'
export const TENANT_PUSH_INVALIDATE_MESSAGE = 'tenant-notifications:invalidate'
export const TENANT_PUSH_OPEN_MESSAGE = 'tenant-notifications:open'
export const TENANT_PUSH_SUBSCRIPTIONS_API = '/api/tenant/push-subscriptions'

/** Neutral lock-screen copy from the design; payloads never carry private content. */
export const TENANT_PUSH_TITLE = 'Zeno House'
export const TENANT_PUSH_BODY = 'Bạn có thông báo mới'
export const TENANT_PUSH_GENERIC_TAG = 'tenant-notification'

const NOTIFICATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export interface TenantPushPayload {
  notificationId: string | null
}

export interface PushMessageDataLike {
  json: () => unknown
}

export function parseTenantPushPayload(data: PushMessageDataLike | null | undefined): TenantPushPayload {
  if (!data) return { notificationId: null }
  let value: unknown
  try {
    value = data.json()
  }
  catch {
    return { notificationId: null }
  }
  const id = value && typeof value === 'object' ? (value as { notificationId?: unknown }).notificationId : undefined
  return { notificationId: typeof id === 'string' && NOTIFICATION_ID_PATTERN.test(id) ? id : null }
}

export function tenantNotificationPath(notificationId: string | null): string {
  return notificationId ? `${TENANT_PUSH_INBOX_PATH}/${notificationId}` : TENANT_PUSH_INBOX_PATH
}

export function tenantNotificationTag(notificationId: string | null): string {
  return notificationId ? `${TENANT_PUSH_GENERIC_TAG}-${notificationId}` : TENANT_PUSH_GENERIC_TAG
}

/**
 * Accept only the same-origin inbox or one opaque notification id under it;
 * anything else (other origins, schemes, routes, traversal) opens the inbox.
 */
export function resolveTenantNotificationPath(raw: unknown, origin: string): string {
  if (typeof raw !== 'string' || raw.length > 512) return TENANT_PUSH_INBOX_PATH
  let url: URL
  try {
    url = new URL(raw, origin)
  }
  catch {
    return TENANT_PUSH_INBOX_PATH
  }
  if (url.origin !== origin) return TENANT_PUSH_INBOX_PATH
  if (url.pathname === TENANT_PUSH_INBOX_PATH) return TENANT_PUSH_INBOX_PATH
  const prefix = `${TENANT_PUSH_INBOX_PATH}/`
  if (!url.pathname.startsWith(prefix)) return TENANT_PUSH_INBOX_PATH
  const id = url.pathname.slice(prefix.length)
  return NOTIFICATION_ID_PATTERN.test(id) ? tenantNotificationPath(id) : TENANT_PUSH_INBOX_PATH
}

/** Convert a base64url VAPID public key into the bytes `PushManager.subscribe` expects. */
export function vapidKeyToBytes(key: string): Uint8Array<ArrayBuffer> {
  const padded = `${key}${'='.repeat((4 - (key.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index)
  return bytes
}

export function sameKeyBytes(left: ArrayBuffer | ArrayBufferView | null | undefined, right: Uint8Array): boolean {
  if (!left) return false
  const bytes = left instanceof ArrayBuffer
    ? new Uint8Array(left)
    : new Uint8Array(left.buffer, left.byteOffset, left.byteLength)
  if (bytes.length !== right.length) return false
  return bytes.every((value, index) => value === right[index])
}
