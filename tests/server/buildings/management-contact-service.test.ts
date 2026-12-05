import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { hasCapability } from '~/utils/constants/permissions'

const repoMocks = vi.hoisted(() => ({ findByIdentifier: vi.fn() }))
const contactRepoMocks = vi.hoisted(() => ({ update: vi.fn() }))
const auditMocks = vi.hoisted(() => ({ append: vi.fn() }))
const scopeMocks = vi.hoisted(() => ({ assertBuildingScope: vi.fn() }))

vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: repoMocks }))
vi.mock('../../../server/repositories/buildings/management-contact', () => ({ BuildingManagementContactRepository: contactRepoMocks }))
vi.mock('../../../server/services/audit', () => ({ AuditService: auditMocks }))
vi.mock('../../../server/utils/scope', () => scopeMocks)

function user(role: 'admin' | 'owner' | 'manager' | 'tenant'): AuthUser {
  return { id: `${role}-1`, app_metadata: { role } } as AuthUser
}

const event = () => ({ context: {} }) as never
const building = { id: 'building-1', managementContactPhone: null, managementContactZalo: null }

describe('BuildingManagementContactService.update (D7)', () => {
  beforeEach(() => {
    // Exercise deployed mutation behavior with fixture IDs in this suite.
    vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'production' }))
    vi.clearAllMocks()
    vi.stubGlobal('requireCapability', (u: AuthUser, capability: string, message?: string) => {
      if (!hasCapability(u.app_metadata.role, capability)) throw { statusCode: 403, message }
    })
    repoMocks.findByIdentifier.mockResolvedValue(building)
    contactRepoMocks.update.mockResolvedValue({ buildingId: 'building-1', phone: '0901234567', zalo: null })
    scopeMocks.assertBuildingScope.mockResolvedValue(undefined)
  })

  it.each(['admin', 'owner', 'manager'] as const)('lets an in-scope %s save the contact and records an audit entry', async (role) => {
    const { BuildingManagementContactService } = await import('../../../server/services/buildings/management-contact')

    const result = await BuildingManagementContactService.update(event(), user(role), 'zeno', {
      management_contact_phone: '0901234567',
      management_contact_zalo: null,
    })

    expect(result).toEqual({ buildingId: 'building-1', phone: '0901234567', zalo: null })
    expect(scopeMocks.assertBuildingScope).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'building-1', 'write')
    expect(contactRepoMocks.update).toHaveBeenCalledWith(expect.anything(), 'building-1', { phone: '0901234567', zalo: null })
    expect(auditMocks.append).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({
      action: 'building.updated',
      entity_id: 'building-1',
      before_data: { management_contact_phone: null, management_contact_zalo: null },
      after_data: { management_contact_phone: '0901234567', management_contact_zalo: null },
    }))
  })

  it('refuses a tenant before reading the building', async () => {
    const { BuildingManagementContactService } = await import('../../../server/services/buildings/management-contact')

    await expect(BuildingManagementContactService.update(event(), user('tenant'), 'zeno', {
      management_contact_phone: '0901234567',
      management_contact_zalo: null,
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(repoMocks.findByIdentifier).not.toHaveBeenCalled()
    expect(contactRepoMocks.update).not.toHaveBeenCalled()
  })

  it('refuses a manager outside their assigned buildings', async () => {
    scopeMocks.assertBuildingScope.mockRejectedValue({ statusCode: 403 })
    const { BuildingManagementContactService } = await import('../../../server/services/buildings/management-contact')

    await expect(BuildingManagementContactService.update(event(), user('manager'), 'zeno', {
      management_contact_phone: '0901234567',
      management_contact_zalo: null,
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(contactRepoMocks.update).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown building', async () => {
    repoMocks.findByIdentifier.mockResolvedValue(null)
    const { BuildingManagementContactService } = await import('../../../server/services/buildings/management-contact')

    await expect(BuildingManagementContactService.update(event(), user('owner'), 'missing', {
      management_contact_phone: null,
      management_contact_zalo: null,
    })).rejects.toMatchObject({ statusCode: 404 })
  })
})
