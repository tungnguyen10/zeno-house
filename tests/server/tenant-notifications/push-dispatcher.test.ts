import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TenantPushClaimedDelivery } from '../../../server/repositories/tenant-notifications/push-deliveries'

const mocks = vi.hoisted(() => ({
  fanOut: vi.fn(),
  claim: vi.fn(),
  sendChecks: vi.fn(),
  markAccepted: vi.fn(),
  markRetry: vi.fn(),
  markFailed: vi.fn(),
  markSkipped: vi.fn(),
  markExpired: vi.fn(),
  release: vi.fn(),
  send: vi.fn(),
  isValidVapid: vi.fn(),
  pushAllowed: vi.fn(),
}))

vi.mock('../../../server/repositories/tenant-notifications/push-deliveries', () => ({
  TenantPushDeliveryRepository: {
    fanOut: mocks.fanOut,
    claim: mocks.claim,
    sendChecks: mocks.sendChecks,
    markAccepted: mocks.markAccepted,
    markRetry: mocks.markRetry,
    markFailed: mocks.markFailed,
    markSkipped: mocks.markSkipped,
    markExpired: mocks.markExpired,
    release: mocks.release,
  },
}))
vi.mock('../../../server/services/tenant-notifications/web-push', () => ({
  TenantWebPushAdapter: { send: mocks.send, isValidVapid: mocks.isValidVapid },
}))
vi.mock('../../../server/services/qa-outbound', () => ({ QaOutboundService: { pushAllowed: mocks.pushAllowed } }))

const NOW = Date.parse('2026-12-03T02:00:00.000Z')
const SECRET_PATH = 'device-secret-path'
const P256DH = 'BPublicKeyMaterialThatMustNeverBeLogged0123456789abcdefghijklmnop'
const AUTH = 'authSecretNeverLogged'

function row(index = 1, overrides: Partial<TenantPushClaimedDelivery> = {}): TenantPushClaimedDelivery {
  return {
    id: `delivery-${index}`,
    recipient_id: `recipient-${index}`,
    subscription_id: `subscription-${index}`,
    binding_version: 3,
    attempt_count: 1,
    created_at: new Date(NOW - 60_000).toISOString(),
    notification_id: `5d6f8f0c-8d43-4f5a-9b7c-00000000000${index % 10}`,
    notification_created_at: new Date(NOW - 120_000).toISOString(),
    tenant_id: 'tenant-1',
    endpoint: `https://fcm.googleapis.com/fcm/send/${SECRET_PATH}-${index}`,
    p256dh: P256DH,
    auth_secret: AUTH,
    ...overrides,
  }
}

function runtime(overrides: Record<string, unknown> = {}) {
  return {
    deploymentEnv: 'production',
    tenantPushDispatchEnabled: true,
    tenantPushDispatchBatchSize: 50,
    vapidPrivateKey: 'vapid-private-key-never-logged',
    vapidSubject: 'mailto:ops@example.test',
    public: { vapidPublicKey: 'vapid-public-key' },
    ...overrides,
  }
}

async function dispatcher() {
  const { TenantPushDispatcher } = await import('../../../server/services/tenant-notifications/dispatcher')
  return TenantPushDispatcher
}

const event = { context: {} } as never
let logs: unknown[][]

describe('TenantPushDispatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    vi.spyOn(Math, 'random').mockReturnValue(0)
    logs = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args)
      })
    }
    vi.stubGlobal('useRuntimeConfig', () => runtime())
    mocks.isValidVapid.mockReturnValue(true)
    mocks.pushAllowed.mockResolvedValue(true)
    mocks.fanOut.mockResolvedValue({ done: 0, skipped: 0, deliveries: 0 })
    mocks.claim.mockResolvedValue([])
    mocks.sendChecks.mockImplementation(async (_event: unknown, ids: string[]) =>
      ids.map(id => ({ delivery_id: id, skip_reason: null })))
    mocks.send.mockResolvedValue({ ok: true, statusCode: 201 })
    for (const mark of [mocks.markAccepted, mocks.markRetry, mocks.markFailed, mocks.markSkipped, mocks.markExpired, mocks.release]) {
      mark.mockResolvedValue(true)
    }
  })

  afterEach(() => {
    const serialized = JSON.stringify(logs)
    expect(serialized).not.toContain(SECRET_PATH)
    expect(serialized).not.toContain(P256DH)
    expect(serialized).not.toContain(AUTH)
    expect(serialized).not.toContain('vapid-private-key-never-logged')
    vi.restoreAllMocks()
  })

  it.each([undefined, '', 'development', 'preview', 'Production'])('does not fan out or claim the shared queue from %s', async (deploymentEnv) => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ deploymentEnv }))
    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ skipped: true, reason: 'nonproduction_dispatch_blocked', claimed: 0 })
    expect(mocks.fanOut).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('skips QA recipients outside the explicit test scope before sending', async () => {
    mocks.claim.mockResolvedValueOnce([row()])
    mocks.pushAllowed.mockResolvedValue(false)
    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ accepted: 0, skippedDeliveries: 1 })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.markSkipped).toHaveBeenCalledWith(event, expect.objectContaining({ reason: 'qa_recipient_blocked' }))
  })

  it('is a no-op while the global kill switch is off', async () => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ tenantPushDispatchEnabled: false }))

    await expect((await dispatcher()).run(event))
      .resolves.toMatchObject({ skipped: true, reason: 'dispatch_disabled', claimed: 0 })
    expect(mocks.fanOut).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
  })

  it('accepts the string form of the kill switch', async () => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ tenantPushDispatchEnabled: 'false' }))
    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ skipped: true, reason: 'dispatch_disabled' })
  })

  it('does nothing without complete VAPID configuration', async () => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ vapidPrivateKey: '' }))
    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ skipped: true, reason: 'missing_provider_config' })

    vi.stubGlobal('useRuntimeConfig', () => runtime())
    mocks.isValidVapid.mockReturnValue(false)
    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ skipped: true, reason: 'invalid_provider_config' })
    expect(mocks.fanOut).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
  })

  it('fans out, claims the configured batch and sends only {notificationId} to the normalized endpoint', async () => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ tenantPushDispatchBatchSize: 7 }))
    mocks.fanOut.mockResolvedValue({ done: 1, skipped: 2, deliveries: 1 })
    mocks.claim.mockResolvedValueOnce([
      row(1, { endpoint: `https://FCM.googleapis.com/fcm/send/${SECRET_PATH}-1` }),
    ])

    const result = await (await dispatcher()).run(event)

    expect(result).toMatchObject({
      skipped: false,
      fanout: { done: 1, skipped: 2, deliveries: 1 },
      claimed: 1,
      accepted: 1,
    })
    expect(JSON.stringify(result)).not.toContain(SECRET_PATH)
    expect(mocks.claim).toHaveBeenCalledWith(event, expect.any(String), 7, expect.any(Number))
    const sent = mocks.send.mock.calls[0]![0] as Record<string, unknown>
    expect(sent.endpoint).toBe(`https://fcm.googleapis.com/fcm/send/${SECRET_PATH}-1`)
    expect(JSON.parse(sent.payload as string)).toEqual({ notificationId: row(1).notification_id })
    expect(sent.topic).toMatch(/^[A-Za-z0-9_-]{1,32}$/)
    expect(sent).toMatchObject({ p256dh: P256DH, auth: AUTH, vapid: {
      subject: 'mailto:ops@example.test',
      publicKey: 'vapid-public-key',
      privateKey: 'vapid-private-key-never-logged',
    } })
    expect(mocks.markAccepted).toHaveBeenCalledWith(event, expect.objectContaining({
      id: 'delivery-1',
      subscriptionId: 'subscription-1',
      bindingVersion: 3,
    }))
  })

  it.each(['account_inactive', 'recipient_hidden', 'binding_changed', 'subscription_inactive', 'not_authorized'])(
    'skips without sending when the send-time recheck reports %s',
    async (reason) => {
      mocks.claim.mockResolvedValueOnce([row(1)])
      mocks.sendChecks.mockResolvedValue([{ delivery_id: 'delivery-1', skip_reason: reason }])

      const result = await (await dispatcher()).run(event)

      expect(result).toMatchObject({ claimed: 1, skippedDeliveries: 1, accepted: 0 })
      expect(mocks.send).not.toHaveBeenCalled()
      expect(mocks.markSkipped).toHaveBeenCalledWith(event, expect.objectContaining({ id: 'delivery-1', reason }))
    },
  )

  it('does not send when the delivery vanished before the recheck', async () => {
    mocks.claim.mockResolvedValueOnce([row(1)])
    mocks.sendChecks.mockResolvedValue([])

    await (await dispatcher()).run(event)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('re-validates the endpoint host allowlist before every send', async () => {
    mocks.claim.mockResolvedValueOnce([row(1, { endpoint: 'https://169.254.169.254/latest/meta-data' })])

    const result = await (await dispatcher()).run(event)

    expect(result).toMatchObject({ failed: 1 })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.markFailed).toHaveBeenCalledWith(event, expect.objectContaining({ id: 'delivery-1', errorCode: 'endpoint_not_allowed' }))
  })

  it('expires the delivery and the subscription binding on 404/410', async () => {
    mocks.claim.mockResolvedValueOnce([row(1)])
    mocks.send.mockResolvedValue({ ok: false, statusCode: 410, retryAfterMs: null })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ expired: 1 })
    expect(mocks.markExpired).toHaveBeenCalledWith(event, expect.objectContaining({
      id: 'delivery-1',
      subscriptionId: 'subscription-1',
      bindingVersion: 3,
      errorCode: 'http_410',
    }))
  })

  it('retries 429 respecting Retry-After', async () => {
    mocks.claim.mockResolvedValueOnce([row(1)])
    mocks.send.mockResolvedValue({ ok: false, statusCode: 429, retryAfterMs: 300_000 })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ retried: 1 })
    expect(mocks.markRetry).toHaveBeenCalledWith(event, expect.objectContaining({
      id: 'delivery-1',
      errorCode: 'http_429',
      nextAttemptAt: new Date(NOW + 300_000).toISOString(),
    }))
  })

  it('fails a transient error on the fifth attempt', async () => {
    mocks.claim.mockResolvedValueOnce([row(1, { attempt_count: 5 })])
    mocks.send.mockResolvedValue({ ok: false, statusCode: 503, retryAfterMs: null })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ failed: 1, retried: 0 })
    expect(mocks.markFailed).toHaveBeenCalledWith(event, expect.objectContaining({ errorCode: 'max_attempts' }))
  })

  it('fails provider auth errors and logs an operational error without endpoint', async () => {
    mocks.claim.mockResolvedValueOnce([row(1)])
    mocks.send.mockResolvedValue({ ok: false, statusCode: 403, retryAfterMs: null })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ failed: 1 })
    expect(mocks.markFailed).toHaveBeenCalledWith(event, expect.objectContaining({ errorCode: 'http_403' }))
    expect(JSON.stringify(logs)).toContain('provider_auth')
  })

  it('keeps going when persisting one outcome fails', async () => {
    mocks.claim.mockResolvedValueOnce([row(1), row(2)])
    mocks.markAccepted.mockRejectedValueOnce(new Error('db down'))

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ claimed: 2, accepted: 1, errors: 1 })
  })

  it('sends with at most four requests in flight', async () => {
    mocks.claim.mockResolvedValueOnce(Array.from({ length: 10 }, (_, index) => row(index + 1)))
    let inFlight = 0
    let peak = 0
    mocks.send.mockImplementation(async () => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise(resolve => setTimeout(resolve, 1))
      inFlight -= 1
      return { ok: true, statusCode: 201 }
    })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ claimed: 10, accepted: 10 })
    expect(peak).toBeLessThanOrEqual(4)
    expect(peak).toBeGreaterThan(1)
  })

  it('releases claimed work it cannot start within the time budget', async () => {
    const rows = Array.from({ length: 6 }, (_, index) => row(index + 1, { attempt_count: 2 }))
    mocks.claim.mockResolvedValueOnce(rows)
    let clock = NOW
    vi.mocked(Date.now).mockImplementation(() => clock)
    mocks.send.mockImplementation(async () => {
      clock += 25_000
      return { ok: true, statusCode: 201 }
    })

    const result = await (await dispatcher()).run(event)

    expect(result).toMatchObject({ claimed: 6, accepted: 4, released: 2 })
    expect(mocks.release).toHaveBeenCalledTimes(2)
    expect(mocks.release).toHaveBeenCalledWith(event, expect.objectContaining({ id: 'delivery-5', attemptCount: 1 }))
    expect(mocks.claim).toHaveBeenCalledTimes(1)
  })

  it('claims again while a full batch was processed within budget', async () => {
    vi.stubGlobal('useRuntimeConfig', () => runtime({ tenantPushDispatchBatchSize: 2 }))
    mocks.claim
      .mockResolvedValueOnce([row(1), row(2)])
      .mockResolvedValueOnce([row(3)])

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ claimed: 3, accepted: 3 })
    expect(mocks.claim).toHaveBeenCalledTimes(2)
  })

  it('never sends an alert for an event older than 24 hours, even if it was fanned out late', async () => {
    // Fanned out 23 h after the event, retried 2 h later: the event is now 25 h old.
    mocks.claim.mockResolvedValueOnce([row(1, {
      attempt_count: 2,
      created_at: new Date(NOW - 2 * 60 * 60 * 1000).toISOString(),
      notification_created_at: new Date(NOW - 25 * 60 * 60 * 1000).toISOString(),
    })])

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ skippedDeliveries: 1, accepted: 0 })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.markSkipped).toHaveBeenCalledWith(event, expect.objectContaining({ id: 'delivery-1', reason: 'event_too_old' }))
  })

  it('fails instead of retrying when the next attempt would exceed 24 hours after the event', async () => {
    mocks.claim.mockResolvedValueOnce([row(1, {
      created_at: new Date(NOW).toISOString(),
      notification_created_at: new Date(NOW - 23 * 60 * 60 * 1000).toISOString(),
    })])
    mocks.send.mockResolvedValue({ ok: false, statusCode: 429, retryAfterMs: 2 * 60 * 60 * 1000 })

    await expect((await dispatcher()).run(event)).resolves.toMatchObject({ failed: 1, retried: 0 })
    expect(mocks.markRetry).not.toHaveBeenCalled()
    expect(mocks.markFailed).toHaveBeenCalledWith(event, expect.objectContaining({ errorCode: 'max_age' }))
  })

  it('counts a lost lease instead of an accepted or retried delivery', async () => {
    mocks.claim.mockResolvedValueOnce([row(1), row(2)])
    mocks.markAccepted.mockResolvedValueOnce(false)
    mocks.send
      .mockResolvedValueOnce({ ok: true, statusCode: 201 })
      .mockResolvedValueOnce({ ok: false, statusCode: 503, retryAfterMs: null })
    mocks.markRetry.mockResolvedValueOnce(false)

    await expect((await dispatcher()).run(event))
      .resolves.toMatchObject({ claimed: 2, accepted: 0, retried: 0, leaseLost: 2 })
  })
})
