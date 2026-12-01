import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ resolveTenantId: vi.fn(), resolveActive: vi.fn(), listRoomMembers: vi.fn(), can: vi.fn() }))
vi.mock('../../../server/utils/scope', () => ({ resolveTenantId: mocks.resolveTenantId }))
vi.mock('../../../server/utils/permissions', () => ({ can: mocks.can }))
vi.mock('../../../server/repositories/contract-amendments', () => ({ ContractAmendmentRepository: {} }))
vi.mock('../../../server/repositories/tenant-portal/housing', () => ({
  TenantHousingRepository: { resolveActive: mocks.resolveActive, listRoomMembers: mocks.listRoomMembers },
}))

const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')
const event = { context: {} } as never
const user = { id: 'auth-tenant' } as never

describe('tenant room members', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(true)
    mocks.resolveTenantId.mockResolvedValue('tenant-2')
    mocks.resolveActive.mockResolvedValue({
      contractId: 'contract-1',
      primaryTenantId: 'tenant-1',
      primaryTenantName: 'Nguyễn A',
      contract: { startDate: '2026-11-28' },
    })
  })

  it('leads with the contract holder, de-duplicates occupant rows and flags only the caller', async () => {
    mocks.listRoomMembers.mockResolvedValue([
      { id: 'o-1', tenant_id: 'tenant-1', role: 'primary', move_in_date: '2026-11-28', tenants: [{ full_name: 'Nguyễn A' }] },
      { id: 'o-2', tenant_id: 'tenant-2', role: 'roommate', move_in_date: '2026-11-30', tenants: { full_name: 'Trần B' } },
    ])

    const members = await TenantContractService.listRoomMembers(event, user)

    expect(mocks.listRoomMembers).toHaveBeenCalledWith(event, 'contract-1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
    expect(members).toEqual([
      { id: 'primary-contract-1', fullName: 'Nguyễn A', role: 'primary', moveInDate: '2026-11-28', isSelf: false },
      { id: 'o-2', fullName: 'Trần B', role: 'roommate', moveInDate: '2026-11-30', isSelf: true },
    ])
    expect(JSON.stringify(members)).not.toContain('tenant-')
  })

  it('still lists the contract holder when there are no occupant rows', async () => {
    mocks.listRoomMembers.mockResolvedValue([])
    const members = await TenantContractService.listRoomMembers(event, user)
    expect(members).toHaveLength(1)
    expect(members[0]).toMatchObject({ role: 'primary', fullName: 'Nguyễn A' })
  })

  it('returns no members without an active housing context', async () => {
    mocks.resolveActive.mockResolvedValue(null)
    await expect(TenantContractService.listRoomMembers(event, user)).resolves.toEqual([])
    expect(mocks.listRoomMembers).not.toHaveBeenCalled()
  })

  it('requires the contract read permission', async () => {
    mocks.can.mockReturnValue(false)
    await expect(TenantContractService.listRoomMembers(event, user)).rejects.toBeTruthy()
    expect(mocks.resolveActive).not.toHaveBeenCalled()
  })
})
