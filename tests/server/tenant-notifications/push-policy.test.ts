import { describe, expect, it } from 'vitest'
import {
  PUSH_MAX_AGE_MS,
  classifyPushResult,
  parseRetryAfter,
  planRetry,
  pushPayload,
  pushTopic,
} from '../../../server/services/tenant-notifications/push-policy'

const NOW = Date.parse('2026-12-03T02:00:00.000Z')

describe('tenant push policy', () => {
  it('builds a neutral payload with the notification id only', () => {
    expect(JSON.parse(pushPayload('5d6f8f0c-8d43-4f5a-9b7c-1a2b3c4d5e6f')))
      .toEqual({ notificationId: '5d6f8f0c-8d43-4f5a-9b7c-1a2b3c4d5e6f' })
  })

  it('derives a stable url-safe topic of at most 32 characters', () => {
    const id = '5d6f8f0c-8d43-4f5a-9b7c-1a2b3c4d5e6f'
    const topic = pushTopic(id)
    expect(topic).toMatch(/^[A-Za-z0-9_-]{1,32}$/)
    expect(pushTopic(id)).toBe(topic)
    expect(pushTopic('00000000-0000-0000-0000-000000000000')).not.toBe(topic)
  })

  it.each([
    [201, 'accepted'],
    [202, 'accepted'],
    [404, 'expired'],
    [410, 'expired'],
    [429, 'retry'],
    [500, 'retry'],
    [503, 'retry'],
    [400, 'failed'],
    [401, 'failed'],
    [403, 'failed'],
    [413, 'failed'],
  ] as const)('classifies provider status %i as %s', (statusCode, action) => {
    const result = statusCode < 300
      ? { ok: true as const, statusCode }
      : { ok: false as const, statusCode, retryAfterMs: null }
    expect(classifyPushResult(result).action).toBe(action)
  })

  it('treats network errors as retryable and flags provider auth problems', () => {
    expect(classifyPushResult({ ok: false, statusCode: null, retryAfterMs: null }))
      .toEqual({ action: 'retry', code: 'network_error', retryAfterMs: null })
    expect(classifyPushResult({ ok: false, statusCode: 401, retryAfterMs: null }))
      .toEqual({ action: 'failed', code: 'http_401', providerAuth: true })
    expect(classifyPushResult({ ok: false, statusCode: 413, retryAfterMs: null }))
      .toEqual({ action: 'failed', code: 'http_413', providerAuth: false })
    expect(classifyPushResult({ ok: false, statusCode: 429, retryAfterMs: 90_000 }))
      .toEqual({ action: 'retry', code: 'http_429', retryAfterMs: 90_000 })
  })

  it('parses Retry-After seconds and HTTP dates', () => {
    expect(parseRetryAfter('120', NOW)).toBe(120_000)
    expect(parseRetryAfter(new Date(NOW + 30_000).toUTCString(), NOW)).toBe(30_000)
    expect(parseRetryAfter(new Date(NOW - 30_000).toUTCString(), NOW)).toBe(0)
    expect(parseRetryAfter('soon', NOW)).toBeNull()
    expect(parseRetryAfter(undefined, NOW)).toBeNull()
  })

  it('backs off exponentially with jitter', () => {
    const createdAt = new Date(NOW).toISOString()
    const low = planRetry({ attemptCount: 1, createdAt, eventCreatedAt: createdAt, retryAfterMs: null, now: NOW, random: () => 0 })
    const high = planRetry({ attemptCount: 1, createdAt, eventCreatedAt: createdAt, retryAfterMs: null, now: NOW, random: () => 1 })
    const third = planRetry({ attemptCount: 3, createdAt, eventCreatedAt: createdAt, retryAfterMs: null, now: NOW, random: () => 1 })
    expect(low).toEqual({ nextAttemptAt: new Date(NOW + 30_000).toISOString() })
    expect(high).toEqual({ nextAttemptAt: new Date(NOW + 60_000).toISOString() })
    expect(third).toEqual({ nextAttemptAt: new Date(NOW + 240_000).toISOString() })
  })

  it('respects a longer Retry-After', () => {
    const createdAt = new Date(NOW).toISOString()
    expect(planRetry({ attemptCount: 1, createdAt, eventCreatedAt: createdAt, retryAfterMs: 600_000, now: NOW, random: () => 0 }))
      .toEqual({ nextAttemptAt: new Date(NOW + 600_000).toISOString() })
  })

  it('fails after five attempts or once the next attempt would exceed 24 hours of age', () => {
    const createdAt = new Date(NOW).toISOString()
    expect(planRetry({ attemptCount: 5, createdAt, eventCreatedAt: createdAt, retryAfterMs: null, now: NOW, random: () => 0 }))
      .toEqual({ failCode: 'max_attempts' })
    const old = new Date(NOW - PUSH_MAX_AGE_MS + 10_000).toISOString()
    expect(planRetry({ attemptCount: 1, createdAt: old, eventCreatedAt: old, retryAfterMs: null, now: NOW, random: () => 0 }))
      .toEqual({ failCode: 'max_age' })
    expect(planRetry({ attemptCount: 1, createdAt, eventCreatedAt: createdAt, retryAfterMs: PUSH_MAX_AGE_MS, now: NOW, random: () => 0 }))
      .toEqual({ failCode: 'max_age' })
  })

  it('bounds retries by the event time, not only by when the delivery was fanned out', () => {
    // Fan-out happened 23 h after the event; a 2 h Retry-After would deliver a 25 h old alert.
    const fannedOut = new Date(NOW).toISOString()
    const event = new Date(NOW - 23 * 60 * 60 * 1000).toISOString()
    expect(planRetry({ attemptCount: 1, createdAt: fannedOut, eventCreatedAt: event, retryAfterMs: 2 * 60 * 60 * 1000, now: NOW, random: () => 0 }))
      .toEqual({ failCode: 'max_age' })
    expect(planRetry({ attemptCount: 1, createdAt: fannedOut, eventCreatedAt: event, retryAfterMs: null, now: NOW, random: () => 0 }))
      .toEqual({ nextAttemptAt: new Date(NOW + 30_000).toISOString() })
  })
})
