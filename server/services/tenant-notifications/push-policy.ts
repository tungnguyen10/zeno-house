import { createHash } from 'node:crypto'

export const PUSH_MAX_ATTEMPTS = 5
export const PUSH_MAX_AGE_MS = 24 * 60 * 60 * 1000
const BACKOFF_BASE_MS = 60_000
const BACKOFF_CAP_MS = 60 * 60 * 1000

export type WebPushSendResult =
  | { ok: true; statusCode: number }
  | { ok: false; statusCode: number | null; retryAfterMs: number | null }

export type PushOutcome =
  | { action: 'accepted' }
  | { action: 'expired'; code: string }
  | { action: 'retry'; code: string; retryAfterMs: number | null }
  | { action: 'failed'; code: string; providerAuth: boolean }

/** The service worker renders neutral text; the payload only identifies the inbox entry. */
export function pushPayload(notificationId: string): string {
  return JSON.stringify({ notificationId })
}

/** Stable Topic header (≤ 32 URL-safe characters) so a repeat replaces a pending alert. */
export function pushTopic(notificationId: string): string {
  return createHash('sha256').update(notificationId).digest('base64url').slice(0, 32)
}

export function classifyPushResult(result: WebPushSendResult): PushOutcome {
  if (result.ok) return { action: 'accepted' }
  const status = result.statusCode
  if (status === null) return { action: 'retry', code: 'network_error', retryAfterMs: null }
  if (status === 404 || status === 410) return { action: 'expired', code: `http_${status}` }
  if (status === 429 || status >= 500) {
    return { action: 'retry', code: `http_${status}`, retryAfterMs: result.retryAfterMs }
  }
  return { action: 'failed', code: `http_${status}`, providerAuth: status === 401 || status === 403 }
}

function pushAgeOrigin(deliveryCreatedAt: string, eventCreatedAt: string): number {
  const times = [Date.parse(deliveryCreatedAt), Date.parse(eventCreatedAt)].filter(time => !Number.isNaN(time))
  return times.length > 0 ? Math.min(...times) : Number.NEGATIVE_INFINITY
}

/** The event is too old to alert about (never delivered in bulk after a pause). */
export function isPushEventTooOld(eventCreatedAt: string, now: number): boolean {
  const created = Date.parse(eventCreatedAt)
  return Number.isNaN(created) || now >= created + PUSH_MAX_AGE_MS
}

export function parseRetryAfter(value: string | undefined, now: number): number | null {
  if (!value) return null
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000
  const date = Date.parse(trimmed)
  if (Number.isNaN(date)) return null
  return Math.max(0, date - now)
}

/**
 * Exponential backoff with equal jitter; a longer Retry-After wins. The 24 h window starts at the
 * earlier of the event and the delivery, so a late fan-out cannot push alerts past a day old.
 */
export function planRetry(input: {
  attemptCount: number
  createdAt: string
  eventCreatedAt: string
  retryAfterMs: number | null
  now: number
  random: () => number
}): { nextAttemptAt: string } | { failCode: 'max_attempts' | 'max_age' } {
  if (input.attemptCount >= PUSH_MAX_ATTEMPTS) return { failCode: 'max_attempts' }
  const ceiling = Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, input.attemptCount - 1), BACKOFF_CAP_MS)
  const backoff = ceiling / 2 + input.random() * (ceiling / 2)
  const delay = Math.max(backoff, input.retryAfterMs ?? 0)
  const next = input.now + delay
  if (next >= pushAgeOrigin(input.createdAt, input.eventCreatedAt) + PUSH_MAX_AGE_MS) return { failCode: 'max_age' }
  return { nextAttemptAt: new Date(next).toISOString() }
}
