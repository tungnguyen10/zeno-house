import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(), getRouterParam: vi.fn(), readBody: vi.fn(), clone: vi.fn(),
}))

vi.mock('../../../server/services/buildings/qa-clone', () => ({
  BuildingQaCloneService: { clone: mocks.clone },
}))
vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('getRouterParam', mocks.getRouterParam)
vi.stubGlobal('readBody', mocks.readBody)

const KEY = '3b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f73'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAuth.mockResolvedValue({ id: 'o-1', app_metadata: { role: 'owner' } })
  mocks.getRouterParam.mockReturnValue('toa-a')
})

describe('POST /api/buildings/[id]/qa-clone', () => {
  it('validates the body and wraps the service result', async () => {
    mocks.readBody.mockResolvedValue({ name: ' QA - Tòa A ', idempotency_key: KEY })
    mocks.clone.mockResolvedValue({ building: { id: 'qa-1' }, replayed: false })
    const { default: handler } = await import('../../../server/api/buildings/[id]/qa-clone.post')

    await expect(handler({ context: {} } as never)).resolves.toEqual({ data: { building: { id: 'qa-1' }, replayed: false } })
    expect(mocks.clone).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 'o-1' }), 'toa-a', {
      name: 'QA - Tòa A',
      idempotency_key: KEY,
    })
  })

  it('rejects a name without "QA" before calling the service', async () => {
    mocks.readBody.mockResolvedValue({ name: 'Tòa A', idempotency_key: KEY })
    const { default: handler } = await import('../../../server/api/buildings/[id]/qa-clone.post')

    await expect(handler({ context: {} } as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.clone).not.toHaveBeenCalled()
  })
})
