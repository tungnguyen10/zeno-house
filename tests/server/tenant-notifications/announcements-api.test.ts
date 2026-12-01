import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  preview: vi.fn(),
  publish: vi.fn(),
  list: vi.fn(),
  getResult: vi.fn(),
}))

vi.mock('../../../server/services/tenant-notifications/announcements', () => ({
  TenantAnnouncementService: {
    preview: mocks.preview,
    publish: mocks.publish,
    list: mocks.list,
    getResult: mocks.getResult,
  },
}))

type MockEvent = { context: { query?: Record<string, unknown>; params?: Record<string, string>; body?: unknown } }
const user = { id: 'auth-manager', app_metadata: { role: 'manager' } }
const KEY = '3b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f73'
const T1 = '4b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f74'

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('getRouterParam', (event: MockEvent, key: string) => event.context.params?.[key])
vi.stubGlobal('readBody', async (event: MockEvent) => event.context.body)
vi.stubGlobal('getQuery', (event: MockEvent) => event.context.query ?? {})
vi.stubGlobal('parseBody', async (event: MockEvent, schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown } }) => {
  const result = schema.safeParse(event.context.body)
  if (!result.success) throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR' } } }
  return result.data
})
vi.stubGlobal('parseQuery', (event: MockEvent, schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown } }) => {
  const result = schema.safeParse(event.context.query ?? {})
  if (!result.success) throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR' } } }
  return result.data
})

async function handlers() {
  return {
    preview: (await import('../../../server/api/buildings/[id]/announcements/preview.post')).default as (event: MockEvent) => Promise<unknown>,
    publish: (await import('../../../server/api/buildings/[id]/announcements/index.post')).default as (event: MockEvent) => Promise<unknown>,
    list: (await import('../../../server/api/buildings/[id]/announcements/index.get')).default as (event: MockEvent) => Promise<unknown>,
    detail: (await import('../../../server/api/buildings/[id]/announcements/[announcementId].get')).default as (event: MockEvent) => Promise<unknown>,
  }
}

const validPublish = {
  title: 'Cúp nước',
  body: 'Tạm ngừng cấp nước.',
  audience: { mode: 'building', ids: [] },
  idempotencyKey: KEY,
  expectedRecipientIds: [T1],
}

describe('building announcements API handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAuth.mockResolvedValue(user)
    mocks.preview.mockResolvedValue({ counts: { total: 1 } })
    mocks.publish.mockResolvedValue({ announcementId: 'a-1' })
    mocks.list.mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
    mocks.getResult.mockResolvedValue({ id: 'a-1' })
  })

  it('requires auth and delegates with the building route param', async () => {
    const h = await handlers()
    const params = { id: 'toa-a', announcementId: 'a-1' }
    await expect(h.preview({ context: { params, body: { audience: { mode: 'building' } } } })).resolves.toEqual({ data: { counts: { total: 1 } } })
    expect(mocks.preview).toHaveBeenCalledWith(expect.anything(), user, 'toa-a', { audience: { mode: 'building', ids: [] } })
    await expect(h.publish({ context: { params, body: validPublish } })).resolves.toEqual({ data: { announcementId: 'a-1' } })
    expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), user, 'toa-a', validPublish)
    await expect(h.list({ context: { params, query: {} } })).resolves.toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
    await expect(h.detail({ context: { params } })).resolves.toEqual({ data: { id: 'a-1' } })
    expect(mocks.getResult).toHaveBeenCalledWith(expect.anything(), user, 'toa-a', 'a-1')
    expect(mocks.requireAuth).toHaveBeenCalledTimes(4)
  })

  it('rejects unauthenticated requests before calling the service', async () => {
    mocks.requireAuth.mockRejectedValueOnce({ statusCode: 401 })
    const h = await handlers()
    await expect(h.publish({ context: { params: { id: 'toa-a' }, body: validPublish } })).rejects.toMatchObject({ statusCode: 401 })
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it.each([
    ['empty title', { ...validPublish, title: '   ' }],
    ['title over 120 characters', { ...validPublish, title: 'a'.repeat(121) }],
    ['body over 2000 characters', { ...validPublish, body: 'a'.repeat(2001) }],
    ['missing idempotency key', { ...validPublish, idempotencyKey: undefined }],
    ['rooms audience without ids', { ...validPublish, audience: { mode: 'rooms', ids: [] } }],
    ['building audience with ids', { ...validPublish, audience: { mode: 'building', ids: [T1] } }],
    ['unknown audience mode', { ...validPublish, audience: { mode: 'everyone', ids: [] } }],
    ['malformed expected ids', { ...validPublish, expectedRecipientIds: ['nope'] }],
  ])('rejects %s', async (_label, body) => {
    const h = await handlers()
    await expect(h.publish({ context: { params: { id: 'toa-a' }, body } })).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
