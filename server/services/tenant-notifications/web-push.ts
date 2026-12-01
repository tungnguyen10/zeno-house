import { WebPushError, getVapidHeaders, sendNotification } from 'web-push'
import { parseRetryAfter } from './push-policy'
import type { WebPushSendResult } from './push-policy'

export const PUSH_TTL_SECONDS = 86_400
const PUSH_REQUEST_TIMEOUT_MS = 10_000

export interface VapidConfig {
  subject: string
  publicKey: string
  privateKey: string
}

export interface WebPushSendInput {
  endpoint: string
  p256dh: string
  auth: string
  payload: string
  topic: string
  vapid: VapidConfig
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined
  const value = (headers as Record<string, unknown>)[name]
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return undefined
}

/**
 * Results never carry the endpoint, keys or provider body: WebPushError holds the endpoint and
 * the raw error must not reach logs or callers.
 */
export const TenantWebPushAdapter = {
  isValidVapid(vapid: VapidConfig): boolean {
    try {
      getVapidHeaders('https://fcm.googleapis.com', vapid.subject, vapid.publicKey, vapid.privateKey, 'aes128gcm')
      return true
    }
    catch {
      return false
    }
  },

  async send(input: WebPushSendInput): Promise<WebPushSendResult> {
    try {
      const response = await sendNotification(
        { endpoint: input.endpoint, keys: { p256dh: input.p256dh, auth: input.auth } },
        input.payload,
        {
          TTL: PUSH_TTL_SECONDS,
          urgency: 'normal',
          topic: input.topic,
          timeout: PUSH_REQUEST_TIMEOUT_MS,
          vapidDetails: input.vapid,
        },
      )
      return { ok: true, statusCode: response.statusCode }
    }
    catch (error) {
      if (error instanceof WebPushError) {
        return {
          ok: false,
          statusCode: error.statusCode,
          retryAfterMs: parseRetryAfter(headerValue(error.headers, 'retry-after'), Date.now()),
        }
      }
      return { ok: false, statusCode: null, retryAfterMs: null }
    }
  },
}
