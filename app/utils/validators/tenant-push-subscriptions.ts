import { z } from 'zod'

export const TENANT_PUSH_ENDPOINT_MAX_LENGTH = 2048

/** Known Web Push services; anything else is rejected so the dispatcher never calls arbitrary URLs. */
const EXACT_PUSH_HOSTS = ['fcm.googleapis.com', 'web.push.apple.com']
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com']

export function isAllowedPushEndpoint(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  }
  catch {
    return false
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false
  const host = url.hostname.toLowerCase()
  return EXACT_PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))
}

const pushEndpointSchema = z
  .string()
  .max(TENANT_PUSH_ENDPOINT_MAX_LENGTH)
  .refine(isAllowedPushEndpoint, 'Địa chỉ dịch vụ thông báo không hợp lệ')

/** Unpadded or padded base64url, as produced by PushSubscription.toJSON(). */
const base64UrlKey = (min: number, max: number) =>
  z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/, 'Khóa thiết bị không hợp lệ')

export const tenantPushSubscriptionUpsertSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    // P-256 public key: 65 bytes -> 87 base64url characters.
    p256dh: base64UrlKey(43, 128),
    // Auth secret: 16 bytes -> 22 base64url characters.
    auth: base64UrlKey(16, 64),
  }),
  userAgent: z.string().trim().max(512).optional().transform(value => value || undefined),
})

export const tenantPushSubscriptionDeleteSchema = z.object({
  endpoint: pushEndpointSchema,
})

export type TenantPushSubscriptionUpsertInput = z.infer<typeof tenantPushSubscriptionUpsertSchema>
export type TenantPushSubscriptionDeleteInput = z.infer<typeof tenantPushSubscriptionDeleteSchema>
