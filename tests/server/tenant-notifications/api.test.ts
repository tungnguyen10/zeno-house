import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  resolveTenantId: vi.fn(),
  getSummary: vi.fn(),
  list: vi.fn(),
  getDetail: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  getAuthAccount: vi.fn(),
}))

vi.mock('../../../server/services/tenant-portal/notifications', () => ({
  TenantNotificationService: {
    getSummary: mocks.getSummary,
    list: mocks.list,
    getDetail: mocks.getDetail,
    markRead: mocks.markRead,
    markAllRead: mocks.markAllRead,
  },
}))
vi.mock('../../../server/repositories/users', () => ({ UserRepository: { getAuthAccount: mocks.getAuthAccount } }))

type MockEvent = { context: { query?: Record<string, unknown>; params?: Record<string, string> } }
const user = { id: 'auth-tenant', app_metadata: { role: 'tenant' } }
const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111'

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('resolveTenantId', mocks.resolveTenantId)
vi.stubGlobal('parseQuery', (event: MockEvent, schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown } }) => {
  const result = schema.safeParse(event.context.query ?? {})
  if (!result.success) throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR' } } }
  return result.data
})
vi.stubGlobal('getRouterParam', (event: MockEvent, key: string) => event.context.params?.[key])

function event(input: MockEvent['context'] = {}): MockEvent {
  return { context: input }
}

async function handlers() {
  return {
    summary: (await import('../../../server/api/tenant/notifications/summary.get')).default,
    list: (await import('../../../server/api/tenant/notifications/index.get')).default,
    detail: (await import('../../../server/api/tenant/notifications/[id]/index.get')).default,
    read: (await import('../../../server/api/tenant/notifications/[id]/read.post')).default,
    readAll: (await import('../../../server/api/tenant/notifications/read-all.post')).default,
  }
}

describe('tenant notifications API handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAuth.mockResolvedValue(user)
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.getSummary.mockResolvedValue({ unreadCount: 2, revision: 'r1' })
    mocks.list.mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
    mocks.getDetail.mockResolvedValue({ id: NOTIFICATION_ID })
    mocks.markRead.mockResolvedValue({ id: NOTIFICATION_ID, isRead: true })
    mocks.markAllRead.mockResolvedValue({ updatedCount: 1 })
  })

  it('requires auth, resolves tenant scope and returns standard envelopes', async () => {
    const h = await handlers()
    const params = { id: NOTIFICATION_ID }

    expect(await h.summary(event() as never)).toEqual({ data: { unreadCount: 2, revision: 'r1' } })
    expect(await h.list(event({ query: {} }) as never)).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
    expect(await h.detail(event({ params }) as never)).toEqual({ data: { id: NOTIFICATION_ID } })
    expect(await h.read(event({ params }) as never)).toEqual({ data: { id: NOTIFICATION_ID, isRead: true } })
    expect(await h.readAll(event() as never)).toEqual({ data: { updatedCount: 1 } })

    expect(mocks.requireAuth).toHaveBeenCalledTimes(5)
    expect(mocks.resolveTenantId).toHaveBeenCalledTimes(5)
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), user, { filter: 'all', page: 1, limit: 20 })
    expect(mocks.getDetail).toHaveBeenCalledWith(expect.anything(), user, NOTIFICATION_ID)
    expect(mocks.markRead).toHaveBeenCalledWith(expect.anything(), user, NOTIFICATION_ID)
  })

  it('stops a disabled portal link before any notification read or write', async () => {
    const h = await handlers()
    mocks.resolveTenantId.mockRejectedValue({ statusCode: 404, data: { error: { code: 'NOT_FOUND' } } })
    const params = { id: NOTIFICATION_ID }

    for (const call of [
      () => h.summary(event() as never),
      () => h.list(event({ query: {} }) as never),
      () => h.detail(event({ params }) as never),
      () => h.read(event({ params }) as never),
      () => h.readAll(event() as never),
    ]) await expect(call()).rejects.toMatchObject({ statusCode: 404 })

    expect(mocks.getSummary).not.toHaveBeenCalled()
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.getDetail).not.toHaveBeenCalled()
    expect(mocks.markRead).not.toHaveBeenCalled()
    expect(mocks.markAllRead).not.toHaveBeenCalled()
  })

  it('enforces the list filter and page size limit', async () => {
    const h = await handlers()
    await h.list(event({ query: { filter: 'unread', page: '2', limit: '50' } }) as never)
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), user, { filter: 'unread', page: 2, limit: 50 })

    await expect(h.list(event({ query: { limit: '51' } }) as never)).rejects.toMatchObject({ statusCode: 422 })
    await expect(h.list(event({ query: { filter: 'archived' } }) as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })
})

describe('tenant notifications namespace guard', () => {
  async function middleware() {
    return (await import('../../../server/middleware/02.namespace')).default as unknown as (event: {
      path: string
      context: Record<string, unknown>
    }) => unknown
  }

  beforeEach(() => {
    mocks.getAuthAccount.mockResolvedValue({ role: 'tenant', deletedAt: null, tenantOnboardingStage: null })
  })

  it('rejects an onboarding-incomplete tenant on notification endpoints', async () => {
    const guard = await middleware()
    const tokenStage = { path: '/api/tenant/notifications/summary', context: { user: { id: 'auth-1', app_metadata: { role: 'tenant', tenant_onboarding: 'password_required' } } } }
    expect(() => guard(tokenStage)).toThrow(expect.objectContaining({ statusCode: 403 }))

    mocks.getAuthAccount.mockResolvedValue({ role: 'tenant', deletedAt: null, tenantOnboardingStage: 'password_required' })
    const liveStage = { path: '/api/tenant/notifications', context: { user: { id: 'auth-1', app_metadata: { role: 'tenant' } } } }
    await expect(Promise.resolve(guard(liveStage))).rejects.toMatchObject({ statusCode: 403 })
  })

  it('rejects non-tenant roles and deleted tenant accounts on notification endpoints', async () => {
    const guard = await middleware()
    const internal = { path: '/api/tenant/notifications/read-all', context: { user: { id: 'auth-1', app_metadata: { role: 'manager' } } } }
    expect(() => guard(internal)).toThrow(expect.objectContaining({ statusCode: 404 }))

    mocks.getAuthAccount.mockResolvedValue({ role: 'tenant', deletedAt: '2026-11-01T00:00:00.000Z', tenantOnboardingStage: null })
    const deleted = { path: `/api/tenant/notifications/${NOTIFICATION_ID}`, context: { user: { id: 'auth-1', app_metadata: { role: 'tenant' } } } }
    await expect(Promise.resolve(guard(deleted))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('marks notification responses private and non-cacheable', async () => {
    const handler = (await import('../../../server/middleware/00.portal-privacy')).default
    const req = new IncomingMessage(new Socket())
    req.url = '/api/tenant/notifications/summary'
    const res = new ServerResponse(req)
    await handler(createEvent(req, res))
    expect(res.getHeader('Cache-Control')).toBe('private, no-store, max-age=0')
  })
})
