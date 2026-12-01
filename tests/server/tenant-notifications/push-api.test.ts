import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isAllowedPushEndpoint, tenantPushSubscriptionDeleteSchema, tenantPushSubscriptionUpsertSchema } from '~/utils/validators/tenant-push-subscriptions'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  resolveTenantId: vi.fn(),
  upsert: vi.fn(),
  remove: vi.fn(),
  summary: vi.fn(),
}))

vi.mock('../../../server/services/tenant-portal/push-subscriptions', () => ({
  TenantPushSubscriptionService: { upsert: mocks.upsert, remove: mocks.remove, summary: mocks.summary },
}))

type MockEvent = { context: { body?: unknown } }
const user = { id: 'auth-tenant', app_metadata: { role: 'tenant' } }
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123'
const KEYS = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('resolveTenantId', mocks.resolveTenantId)
vi.stubGlobal('parseBody', async (event: MockEvent, schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown } }) => {
  const result = schema.safeParse(event.context.body ?? {})
  if (!result.success) throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR' } } }
  return result.data
})

const event = (body?: unknown): MockEvent => ({ context: { body } })

async function handlers() {
  return {
    put: (await import('../../../server/api/tenant/push-subscriptions/index.put')).default,
    remove: (await import('../../../server/api/tenant/push-subscriptions/index.delete')).default,
    get: (await import('../../../server/api/tenant/push-subscriptions/index.get')).default,
  }
}

describe('push endpoint allowlist', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/QGx1',
    'https://api.push.apple.com/3/device/abc',
  ])('accepts %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true)
  })

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com.evil.example/fcm/send/abc',
    'https://evilfcm.googleapis.com/abc',
    'https://push.services.mozilla.com/abc',
    'https://evil.example/?u=https://fcm.googleapis.com/',
    'https://user:pass@fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://127.0.0.1/push',
    'https://localhost/push',
    'https://evilpush.apple.com/abc',
    'javascript:alert(1)',
    'not a url',
  ])('rejects %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false)
  })
})

describe('push subscription validators', () => {
  it('accepts a browser PushSubscription JSON and bounds keys', () => {
    const parsed = tenantPushSubscriptionUpsertSchema.safeParse({ endpoint: ENDPOINT, expirationTime: null, keys: KEYS, userAgent: '  Safari  ' })
    expect(parsed.success).toBe(true)
    expect(parsed.data).toEqual({ endpoint: ENDPOINT, keys: KEYS, userAgent: 'Safari' })
  })

  it.each([
    { endpoint: 'https://evil.example/push', keys: KEYS },
    { endpoint: ENDPOINT, keys: { p256dh: 'B'.repeat(87) + '+/', auth: KEYS.auth } },
    { endpoint: ENDPOINT, keys: { p256dh: 'B'.repeat(300), auth: KEYS.auth } },
    { endpoint: ENDPOINT, keys: { p256dh: KEYS.p256dh, auth: '' } },
    { endpoint: ENDPOINT, keys: { p256dh: KEYS.p256dh, auth: 'a'.repeat(200) } },
    { endpoint: `https://fcm.googleapis.com/${'a'.repeat(2100)}`, keys: KEYS },
    { endpoint: ENDPOINT },
  ])('rejects invalid subscription %#', (input) => {
    expect(tenantPushSubscriptionUpsertSchema.safeParse(input).success).toBe(false)
  })

  it('validates the delete body with the same allowlist', () => {
    expect(tenantPushSubscriptionDeleteSchema.safeParse({ endpoint: ENDPOINT }).success).toBe(true)
    expect(tenantPushSubscriptionDeleteSchema.safeParse({ endpoint: 'https://10.0.0.1/x' }).success).toBe(false)
  })
})

describe('tenant push subscription API handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAuth.mockResolvedValue(user)
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.upsert.mockResolvedValue({ devices: 1 })
    mocks.remove.mockResolvedValue({ devices: 0 })
    mocks.summary.mockResolvedValue({ devices: 2 })
  })

  it('requires auth, resolves tenant scope and returns device counts only', async () => {
    const h = await handlers()

    expect(await h.put(event({ endpoint: ENDPOINT, keys: KEYS }) as never)).toEqual({ data: { devices: 1 } })
    expect(await h.remove(event({ endpoint: ENDPOINT }) as never)).toEqual({ data: { devices: 0 } })
    expect(await h.get(event() as never)).toEqual({ data: { devices: 2 } })

    expect(mocks.requireAuth).toHaveBeenCalledTimes(3)
    expect(mocks.resolveTenantId).toHaveBeenCalledTimes(3)
    expect(mocks.upsert).toHaveBeenCalledWith(expect.anything(), user, { endpoint: ENDPOINT, keys: KEYS })
    expect(mocks.remove).toHaveBeenCalledWith(expect.anything(), user, { endpoint: ENDPOINT })
  })

  it('rejects a non-allowlisted endpoint before the service', async () => {
    const h = await handlers()
    await expect(h.put(event({ endpoint: 'https://169.254.169.254/latest', keys: KEYS }) as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.upsert).not.toHaveBeenCalled()
  })

  it('stops a disabled portal link before any device read or write', async () => {
    const h = await handlers()
    mocks.resolveTenantId.mockRejectedValue({ statusCode: 404 })

    await expect(h.put(event({ endpoint: ENDPOINT, keys: KEYS }) as never)).rejects.toMatchObject({ statusCode: 404 })
    await expect(h.remove(event({ endpoint: ENDPOINT }) as never)).rejects.toMatchObject({ statusCode: 404 })
    await expect(h.get(event() as never)).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(mocks.summary).not.toHaveBeenCalled()
  })
})
