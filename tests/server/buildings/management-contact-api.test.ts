import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getRouterParam: vi.fn(),
  readBody: vi.fn(),
  update: vi.fn(),
}))

vi.mock('../../../server/services/buildings/management-contact', () => ({
  BuildingManagementContactService: { update: mocks.update },
}))

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('getRouterParam', mocks.getRouterParam)
vi.stubGlobal('readBody', mocks.readBody)
vi.stubGlobal('throwValidationError', (message: string, details?: unknown) => {
  throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR', message, details } } }
})

describe('PUT /api/buildings/:id/management-contact (D7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAuth.mockResolvedValue({ id: 'manager-1', app_metadata: { role: 'manager' } })
    mocks.getRouterParam.mockReturnValue('zeno')
    mocks.update.mockResolvedValue({ buildingId: 'building-1', phone: '0901234567', zalo: '0901234567' })
  })

  it('normalises the numbers and returns the saved contact in the standard envelope', async () => {
    mocks.readBody.mockResolvedValue({ management_contact_phone: '+84 901 234 567', management_contact_zalo: '0901 234 567' })
    const { default: handler } = await import('../../../server/api/buildings/[id]/management-contact.put')

    await expect(handler({} as never)).resolves.toEqual({
      data: { buildingId: 'building-1', phone: '0901234567', zalo: '0901234567' },
    })
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 'manager-1' }), 'zeno', {
      management_contact_phone: '0901234567',
      management_contact_zalo: '0901234567',
    })
  })

  it('rejects a non-Vietnamese number with a field error before reaching the service', async () => {
    mocks.readBody.mockResolvedValue({ management_contact_phone: '+12025550123', management_contact_zalo: null })
    const { default: handler } = await import('../../../server/api/buildings/[id]/management-contact.put')

    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
