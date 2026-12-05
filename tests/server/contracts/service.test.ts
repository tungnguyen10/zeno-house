import { vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { buildContract } from '../../__fixtures__/billing/contract'

const mocks = vi.hoisted(() => ({
  checkoutEnabled: vi.fn(() => false),
  findByIdentifier: vi.fn(),
  findAll: vi.fn(),
  findActiveByRoomId: vi.fn(),
  findActiveByTenantId: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  createWithHandover: vi.fn(),
  createFull: vi.fn(),
  findBuildingByIdentifier: vi.fn(),
  findRoomById: vi.fn(),
  updateRoom: vi.fn(),
  findActiveOccupancyByTenant: vi.fn(),
  cloneFromBuilding: vi.fn(),
  cancelScheduledForContract: vi.fn(),
  auditAppend: vi.fn(),
  listMatchIds: vi.fn(),
  findOperationByKey: vi.fn(),
}))

vi.mock('../../../server/repositories/audit-operations', () => ({
  AuditOperationRepository: { findByKey: mocks.findOperationByKey },
}))

vi.mock('../../../server/services/search/list-match', () => ({ listMatchIds: mocks.listMatchIds }))
vi.mock('../../../server/services/audit', () => ({ AuditService: { append: mocks.auditAppend } }))
vi.mock('../../../server/utils/checkout-feature', () => ({ checkoutEnabledForBuilding: mocks.checkoutEnabled }))
vi.mock('../../../server/services/tenants/authorization', () => ({ TenantAuthorizationService: { assertLinkable: vi.fn().mockResolvedValue(undefined) } }))

vi.mock('../../../server/repositories/contracts', () => ({
  ContractRepository: {
    findByIdentifier: mocks.findByIdentifier,
    findAll: mocks.findAll,
    findActiveByRoomId: mocks.findActiveByRoomId,
    findActiveByTenantId: mocks.findActiveByTenantId,
    update: mocks.update,
    remove: mocks.remove,
    createWithHandover: mocks.createWithHandover,
    createFull: mocks.createFull,
  },
}))

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: {
    findByIdentifier: mocks.findBuildingByIdentifier,
  },
}))

vi.mock('../../../server/repositories/rooms', () => ({
  RoomRepository: {
    findById: mocks.findRoomById,
    update: mocks.updateRoom,
  },
}))

vi.mock('../../../server/repositories/contract-occupants', () => ({
  ContractOccupantRepository: {
    findActiveOccupancyByTenant: mocks.findActiveOccupancyByTenant,
  },
}))

vi.mock('../../../server/services/contract-services', () => ({
  ContractServiceService: {
    cloneFromBuilding: mocks.cloneFromBuilding,
  },
}))

vi.mock('../../../server/services/contract-amendments', () => ({
  ContractAmendmentService: {
    cancelScheduledForContract: mocks.cancelScheduledForContract,
  },
}))

vi.mock('../../../server/repositories/contract-amendments', () => ({
  ContractAmendmentRepository: {
    listPublishedByContract: vi.fn().mockResolvedValue([]),
    deleteDraftsByContract: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('../../../server/repositories/inventory', () => ({
  InventoryRepository: { listRoom: () => Promise.resolve([]) },
}))

function buildContractWithDetails() {
  return {
    ...buildContract(),
    room: {
      id: 'room-1',
      roomNumber: 'A101',
      floor: 1,
      buildingId: 'building-1',
      buildingName: 'Toa A',
    },
    tenant: {
      id: 'tenant-1',
      fullName: 'An Tran',
      phone: '0901000001',
    },
  }
}

function user(): AuthUser {
  return { id: 'user-1', app_metadata: { role: 'admin' } } as AuthUser
}

function event() {
  return { context: {} } as never
}

describe('ContractService code lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.checkoutEnabled.mockReturnValue(false)
  })

  it.each(['terminated', 'expired'] as const)('prevents direct %s lifecycle bypass in every building', async (status) => {
    const contract = buildContractWithDetails()
    mocks.findByIdentifier.mockResolvedValue(contract)
    const { ContractService } = await import('../../../server/services/contracts')
    await expect(ContractService.update(event(), user(), contract.id, { status })).rejects.toMatchObject({ statusCode: 409 })
    expect(mocks.update).not.toHaveBeenCalled()
    mocks.checkoutEnabled.mockReturnValue(false)
  })

  it('passes accent-insensitive tenant and room match ids and keeps the building scope', async () => {
    mocks.findAll.mockResolvedValue({ items: [], total: 0 })
    mocks.listMatchIds.mockResolvedValueOnce(['t-1']).mockResolvedValueOnce(['r-1'])
    const { ContractService } = await import('../../../server/services/contracts')

    await ContractService.list(event(), user(), { q: 'nguyen' })

    expect(mocks.listMatchIds).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'contract_tenant', 'nguyen')
    expect(mocks.listMatchIds).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'contract_room', 'nguyen')
    expect(mocks.findAll).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ q: 'nguyen', match_tenant_ids: ['t-1'], match_room_ids: ['r-1'], buildingIds: null }))
  })

  it('resolves building slug filters before listing contracts', async () => {
    const contract = buildContractWithDetails()
    mocks.findBuildingByIdentifier.mockResolvedValue({ id: 'building-1', slug: 'toa-a' })
    mocks.findAll.mockResolvedValue({ items: [contract], total: 1 })
    const { ContractService } = await import('../../../server/services/contracts')

    const result = await ContractService.list(
      event(),
      user(),
      { building_id: 'toa-a', status: ['active'] },
    )

    expect(mocks.findBuildingByIdentifier).toHaveBeenCalledWith(expect.anything(), 'toa-a')
    expect(mocks.findAll).toHaveBeenCalledWith(expect.anything(), { building_id: 'building-1', buildingIds: null, status: ['active'] })
    expect(result.total).toBe(1)
  })

  it('loads contract detail by persisted contract code', async () => {
    const contract = buildContractWithDetails()
    mocks.findByIdentifier.mockResolvedValue(contract)
    const { ContractService } = await import('../../../server/services/contracts')

    const result = await ContractService.get(event(), user(), 'hd-2026-0001')

    expect(mocks.findByIdentifier).toHaveBeenCalledWith(expect.anything(), 'hd-2026-0001')
    expect(result.id).toBe(contract.id)
  })

  it('updates by contract code after resolving the UUID', async () => {
    const contract = buildContractWithDetails()
    const updated = { ...contract, notes: 'updated' }
    mocks.findByIdentifier.mockResolvedValue(contract)
    mocks.findActiveByRoomId.mockResolvedValue(null)
    mocks.update.mockResolvedValue(updated)
    const { ContractService } = await import('../../../server/services/contracts')

    const result = await ContractService.update(
      event(),
      user(),
      'hd-2026-0001',
      { notes: 'updated' },
    )

    expect(mocks.findActiveByRoomId).toHaveBeenCalledWith(expect.anything(), contract.roomId, contract.id)
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), contract.id, { notes: 'updated' })
    expect(result.notes).toBe('updated')
  })

  it('blocks update when new tenant is currently a roommate on another active contract', async () => {
    const contract = buildContractWithDetails()
    mocks.findByIdentifier.mockResolvedValue(contract)
    mocks.findActiveByRoomId.mockResolvedValue(null)
    mocks.findActiveByTenantId.mockResolvedValue(null)
    mocks.findActiveOccupancyByTenant.mockResolvedValue({ id: 'occ-1', contractId: 'contract-2' })
    const { ContractService } = await import('../../../server/services/contracts')

    await expect(
      ContractService.update(
        event(),
        user(),
        'hd-2026-0001',
        { tenant_id: 'tenant-roommate' },
      ),
    ).rejects.toThrow('Khách thuê này đang ở theo hợp đồng khác')

    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('ContractService.create with handover readings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findOperationByKey.mockResolvedValue(null)
  })

  it('passes handover readings + resolved rent and building_id to the RPC repository call', async () => {
    const contract = buildContractWithDetails()
    mocks.findRoomById.mockResolvedValue({
      id: 'room-1',
      roomNumber: 'A101',
      status: 'available',
      buildingId: 'building-1',
      monthlyRent: 3_000_000,
    })
    mocks.findActiveByRoomId.mockResolvedValue(null)
    mocks.findActiveByTenantId.mockResolvedValue(null)
    mocks.findActiveOccupancyByTenant.mockResolvedValue(null)
    mocks.createFull.mockResolvedValue({ contract, replayed: false })

    const { ContractService } = await import('../../../server/services/contracts')

    const result = await ContractService.create(
      event(),
      user(),
      {
        request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800000',
        room_id: 'room-1',
        tenant_id: 'tenant-1',
        start_date: '2026-06-01',
        end_date: '2027-06-01',
        monthly_rent: 0,
        deposit: 3_000_000,
        payment_due_day: 5,
        occupant_count: 2,
        discount_amount: 0,
        surcharge_amount: 0,
        status: 'active',
        notes: null,
        handover_electricity_reading: 1250,
        handover_water_reading: 80,
        handover_reading_date: '2026-06-01',
      },
    )

    expect(mocks.createFull).toHaveBeenCalledTimes(1)
    const [, payload, opts] = mocks.createFull.mock.calls[0]!
    expect(payload.contract).toMatchObject({
      room_id: 'room-1',
      tenant_id: 'tenant-1',
      building_id: 'building-1',
      monthly_rent: 3_000_000,
      handover_electricity_reading: 1250,
      handover_water_reading: 80,
      handover_reading_date: '2026-06-01',
      recorded_by: 'user-1',
    })
    expect(opts).toMatchObject({ actorId: 'user-1', requestId: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800000' })
    expect(result.id).toBe(contract.id)
  })

  it.each([
    [{ deposit_received: 1_000_000 }, { deposit_received: 1_000_000 }],
    [{ deposit_received: 0 }, { deposit_received: 0 }],
    [{}, null],
  ])('forwards deposit_received %j inside the contract payload', async (extra, expected) => {
    mocks.findRoomById.mockResolvedValue({ id: 'room-1', roomNumber: 'A101', status: 'available', buildingId: 'building-1', monthlyRent: 3_000_000 })
    mocks.findActiveByRoomId.mockResolvedValue(null)
    mocks.findActiveByTenantId.mockResolvedValue(null)
    mocks.findActiveOccupancyByTenant.mockResolvedValue(null)
    mocks.createFull.mockResolvedValue({ contract: { id: 'c-1', status: 'draft', buildingId: 'building-1' }, replayed: false })

    const { ContractService } = await import('../../../server/services/contracts')
    await ContractService.create(event(), user(), {
      request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800000',
      room_id: 'room-1',
      tenant_id: 'tenant-1',
      start_date: '2026-06-01',
      end_date: '2027-06-01',
      monthly_rent: 3_000_000,
      deposit: 3_000_000,
      occupant_count: 1,
      discount_amount: 0,
      surcharge_amount: 0,
      status: 'active',
      handover_electricity_reading: 1,
      handover_water_reading: 1,
      ...extra,
    } as never)

    const created = mocks.auditAppend.mock.calls.map(c => c[2]).find(a => a.entity_type === 'contract' && a.entity_id === 'c-1')
    expect(created?.metadata).toEqual({ deposit_received: expected ? expected.deposit_received : null })

    const [, payload] = mocks.createFull.mock.calls.at(-1)!
    if (expected) expect(payload.contract).toMatchObject(expected)
    else expect(payload.contract).not.toHaveProperty('deposit_received')
  })

  it('lets a retried request reach the RPC replay even though its contract now occupies the room', async () => {
    const contract = buildContractWithDetails()
    mocks.findRoomById.mockResolvedValue({ id: 'room-1', roomNumber: 'A101', status: 'occupied', buildingId: 'building-1', monthlyRent: 3_000_000 })
    mocks.findOperationByKey.mockResolvedValue({ id: 'op-1', entityId: contract.id })
    mocks.findActiveByRoomId.mockResolvedValue(contract)
    mocks.findActiveByTenantId.mockResolvedValue(contract)
    mocks.findActiveOccupancyByTenant.mockResolvedValue({ id: 'occ-1' })
    mocks.createFull.mockResolvedValue({ contract, replayed: true })

    const { ContractService } = await import('../../../server/services/contracts')
    const result = await ContractService.create(event(), user(), {
      request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800000',
      room_id: 'room-1',
      tenant_id: 'tenant-1',
      start_date: '2026-06-01',
      end_date: '2027-06-01',
      monthly_rent: 3_000_000,
      deposit: 0,
      occupant_count: 2,
      discount_amount: 0,
      surcharge_amount: 0,
      status: 'active',
      handover_electricity_reading: 1,
      handover_water_reading: 1,
      occupants: [{ tenant_id: 'tenant-2', billing_counted: true }],
    } as never)

    expect(mocks.findOperationByKey).toHaveBeenCalledWith(expect.anything(), 'contract.create:0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800000')
    expect(mocks.createFull).toHaveBeenCalledTimes(1)
    expect(result.id).toBe(contract.id)
    expect(mocks.auditAppend).not.toHaveBeenCalled()
  })

  it('still rejects a new request for a room that already has an active contract', async () => {
    mocks.findRoomById.mockResolvedValue({ id: 'room-1', roomNumber: 'A101', status: 'occupied', buildingId: 'building-1', monthlyRent: 3_000_000 })
    mocks.findOperationByKey.mockResolvedValue(null)
    mocks.findActiveByRoomId.mockResolvedValue(buildContractWithDetails())

    const { ContractService } = await import('../../../server/services/contracts')
    await expect(ContractService.create(event(), user(), {
      request_id: '0a8a4dd0-7d6f-4f4e-bc7e-3c5e1b800001',
      room_id: 'room-1',
      tenant_id: 'tenant-1',
      start_date: '2026-06-01',
      end_date: '2027-06-01',
      monthly_rent: 3_000_000,
      deposit: 0,
      occupant_count: 1,
      discount_amount: 0,
      surcharge_amount: 0,
      status: 'active',
      handover_electricity_reading: 1,
      handover_water_reading: 1,
    } as never)).rejects.toMatchObject({ statusCode: 409 })
    expect(mocks.createFull).not.toHaveBeenCalled()
  })

  it('refuses to create a contract when the room has no rent set', async () => {
    mocks.findRoomById.mockResolvedValue({
      id: 'room-1',
      roomNumber: 'A101',
      status: 'available',
      buildingId: 'building-1',
      monthlyRent: 0,
    })
    mocks.findActiveByRoomId.mockResolvedValue(null)
    mocks.findActiveByTenantId.mockResolvedValue(null)
    mocks.findActiveOccupancyByTenant.mockResolvedValue(null)

    const { ContractService } = await import('../../../server/services/contracts')

    await expect(
      ContractService.create(
        event(),
        user(),
        {
          room_id: 'room-1',
          tenant_id: 'tenant-1',
          start_date: '2026-06-01',
          end_date: '2027-06-01',
          monthly_rent: 0,
          deposit: 0,
          payment_due_day: null,
          occupant_count: 1,
          discount_amount: 0,
          surcharge_amount: 0,
          status: 'active',
          notes: null,
          handover_electricity_reading: 0,
          handover_water_reading: 0,
        },
      ),
    ).rejects.toThrow()

    expect(mocks.createFull).not.toHaveBeenCalled()
  })
})
