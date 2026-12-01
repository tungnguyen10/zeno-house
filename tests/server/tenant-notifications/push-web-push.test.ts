import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class WebPushError extends Error {
    constructor(
      message: string,
      public statusCode: number,
      public headers: Record<string, string>,
      public body: string,
      public endpoint: string,
    ) {
      super(message)
    }
  }
  return { sendNotification: vi.fn(), getVapidHeaders: vi.fn(), WebPushError }
})

vi.mock('web-push', () => ({
  sendNotification: mocks.sendNotification,
  getVapidHeaders: mocks.getVapidHeaders,
  WebPushError: mocks.WebPushError,
}))

const vapid = { subject: 'mailto:ops@example.test', publicKey: 'public-key', privateKey: 'private-key' }
const input = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/device-secret-path',
  p256dh: 'p256dh-key',
  auth: 'auth-key',
  payload: '{"notificationId":"n-1"}',
  topic: 'topic-1',
  vapid,
}

describe('TenantWebPushAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends with TTL 86400, normal urgency, the topic and a request timeout', async () => {
    mocks.sendNotification.mockResolvedValue({ statusCode: 201, body: '', headers: {} })
    const { TenantWebPushAdapter } = await import('../../../server/services/tenant-notifications/web-push')

    await expect(TenantWebPushAdapter.send(input)).resolves.toEqual({ ok: true, statusCode: 201 })
    expect(mocks.sendNotification).toHaveBeenCalledWith(
      { endpoint: input.endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } },
      '{"notificationId":"n-1"}',
      expect.objectContaining({
        TTL: 86400,
        urgency: 'normal',
        topic: 'topic-1',
        timeout: expect.any(Number),
        vapidDetails: vapid,
      }),
    )
  })

  it('maps provider errors to status and Retry-After without keeping the endpoint', async () => {
    mocks.sendNotification.mockRejectedValue(
      new mocks.WebPushError('Received unexpected response code', 429, { 'retry-after': '120' }, 'slow down', input.endpoint),
    )
    const { TenantWebPushAdapter } = await import('../../../server/services/tenant-notifications/web-push')

    const result = await TenantWebPushAdapter.send(input)
    expect(result).toEqual({ ok: false, statusCode: 429, retryAfterMs: 120_000 })
    expect(JSON.stringify(result)).not.toContain('device-secret-path')
  })

  it('maps network errors to a retryable result without status', async () => {
    mocks.sendNotification.mockRejectedValue(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))
    const { TenantWebPushAdapter } = await import('../../../server/services/tenant-notifications/web-push')

    await expect(TenantWebPushAdapter.send(input)).resolves.toEqual({ ok: false, statusCode: null, retryAfterMs: null })
  })

  it('validates VAPID details without throwing', async () => {
    const { TenantWebPushAdapter } = await import('../../../server/services/tenant-notifications/web-push')
    mocks.getVapidHeaders.mockReturnValue({ Authorization: 'vapid t=x, k=y' })
    expect(TenantWebPushAdapter.isValidVapid(vapid)).toBe(true)
    mocks.getVapidHeaders.mockImplementation(() => {
      throw new Error('Vapid private key should be 32 bytes long when decoded.')
    })
    expect(TenantWebPushAdapter.isValidVapid(vapid)).toBe(false)
  })
})
