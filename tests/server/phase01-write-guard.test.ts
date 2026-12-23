import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { hasCapability } from '~/utils/constants/permissions'
import { BuildingService } from '../../server/services/buildings'
import { RoomService } from '../../server/services/rooms'
import { InventoryService } from '../../server/services/inventory'
import { BuildingServiceService } from '../../server/services/building-services'
import { ContractServiceService } from '../../server/services/contract-services'
import { ServiceCatalogService } from '../../server/services/service-catalog'
import { BuildingManagementContactService } from '../../server/services/buildings/management-contact'
import { BuildingContractProfileService } from '../../server/services/buildings/contract-profile'
import { BuildingInvoiceProfileService } from '../../server/services/buildings/invoice-profile'
import { BuildingInvoiceEmailSettingsService } from '../../server/services/buildings/invoice-email-settings'
import { BuildingFixedCostService } from '../../server/services/operations-report/fixed-costs'
import { RecurringExpenseService } from '../../server/services/operations-report/recurring-expenses'
import { PrepaidExpenseService } from '../../server/services/operations-report/prepaid-expenses'

const repos = vi.hoisted(() => ({
  building: { findByIdentifier: vi.fn(), findById: vi.fn(), createWithRooms: vi.fn(), update: vi.fn(), setVisibility: vi.fn(), softArchive: vi.fn(), removeWithAudit: vi.fn() },
  qa: { isQaBuilding: vi.fn() },
  assignments: { findBuildingIdsByUser: vi.fn(), findByUserAndBuilding: vi.fn() },
  room: { findByIdentifier: vi.fn(), insert: vi.fn(), update: vi.fn(), createBatch: vi.fn(), softArchive: vi.fn(), removeWithAudit: vi.fn() },
  bulk: { resolveBuildingScopes: vi.fn(), resolveSnapshots: vi.fn(), execute: vi.fn() },
  inventory: { listRoom: vi.fn(), replaceRoom: vi.fn(), replaceTemplate: vi.fn(), applyTemplate: vi.fn() },
  buildingService: { findById: vi.fn(), findByBuildingAndCatalog: vi.fn(), upsert: vi.fn(), update: vi.fn(), remove: vi.fn() },
  catalog: { existsForBuilding: vi.fn(), findCustomByName: vi.fn(), nextSortOrder: vi.fn(), createCustom: vi.fn() },
  contract: { findById: vi.fn() },
  contractService: { findById: vi.fn(), update: vi.fn(), syncFromBuilding: vi.fn(), remove: vi.fn() },
  contact: { update: vi.fn() },
  contractProfile: { findByBuildingId: vi.fn(), upsert: vi.fn() },
  invoiceProfile: { findByBuildingId: vi.fn(), uploadAsset: vi.fn() },
  emailSettings: { save: vi.fn() },
  fixedCost: { insert: vi.fn() },
  recurring: { insert: vi.fn() },
  prepaid: { insert: vi.fn() },
  audit: { append: vi.fn(), appendBulk: vi.fn() },
}))

vi.mock('../../server/repositories/buildings', () => ({ BuildingRepository: repos.building }))
vi.mock('../../server/repositories/buildings/qa', () => ({ BuildingQaRepository: repos.qa }))
vi.mock('../../server/repositories/assignments', () => ({ AssignmentRepository: repos.assignments }))
vi.mock('../../server/repositories/rooms', () => ({ RoomRepository: repos.room }))
vi.mock('../../server/repositories/bulk-actions', () => ({ BulkActionRepository: repos.bulk }))
vi.mock('../../server/repositories/inventory', () => ({ InventoryRepository: repos.inventory }))
vi.mock('../../server/repositories/building-services', () => ({ BuildingServiceRepository: repos.buildingService }))
vi.mock('../../server/repositories/service-catalog', () => ({ ServiceCatalogRepository: repos.catalog }))
vi.mock('../../server/repositories/contracts', () => ({ ContractRepository: repos.contract }))
vi.mock('../../server/repositories/contract-services', () => ({ ContractServiceRepository: repos.contractService }))
vi.mock('../../server/repositories/buildings/management-contact', () => ({ BuildingManagementContactRepository: repos.contact }))
vi.mock('../../server/repositories/building-contract-profiles', () => ({ BuildingContractProfileRepository: repos.contractProfile }))
vi.mock('../../server/repositories/building-invoice-profiles', () => ({ BuildingInvoiceProfileRepository: repos.invoiceProfile }))
vi.mock('../../server/repositories/building-invoice-email-settings', () => ({ BuildingInvoiceEmailSettingsRepository: repos.emailSettings }))
vi.mock('../../server/repositories/operations-report/fixed-costs', () => ({ BuildingFixedCostRepository: repos.fixedCost }))
vi.mock('../../server/repositories/operations-report/recurring-expenses', () => ({ RecurringExpenseRepository: repos.recurring }))
vi.mock('../../server/repositories/operations-report/prepaid-expenses', () => ({ PrepaidExpenseRepository: repos.prepaid }))
vi.mock('../../server/services/audit', () => ({ AuditService: repos.audit }))


const REAL = '00000000-0000-4000-8000-000000000001'
const QA = '00000000-0000-4000-8000-000000000002'
const ALLOWLISTED = '00000000-0000-4000-8000-000000000003'
const OUTSIDE_SCOPE = '00000000-0000-4000-8000-000000000004'
const admin = { id: 'admin', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'owner', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'manager', app_metadata: { role: 'manager' } } as AuthUser
const event = () => ({ context: {} }) as never
const denied = { statusCode: 403, data: { error: { code: 'NONPROD_WRITE_BLOCKED' } } }
const forbidden = { statusCode: 403, data: { error: { code: 'FORBIDDEN' } } }

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('can', (user: AuthUser, capability: string) => hasCapability(user.app_metadata.role, capability))
  vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'preview', nonprodWriteBuildingIds: ALLOWLISTED, nonprodDbRef: 'abcdefghij0123456789', public: { invoiceEmailEnabled: true, supabase: { url: 'https://abcdefghij0123456789.supabase.co' } } }))
  repos.assignments.findBuildingIdsByUser.mockResolvedValue([REAL, QA, ALLOWLISTED])
  repos.qa.isQaBuilding.mockImplementation(async (_, id) => id === QA || id === OUTSIDE_SCOPE)
  repos.building.findByIdentifier.mockImplementation(async (_, id) => ({ id: id === 'real-code' ? REAL : id, isHidden: false, isQa: true }))
  repos.building.findById.mockResolvedValue({ id: REAL })
  repos.room.findByIdentifier.mockResolvedValue({ id: 'room-id', buildingId: REAL })
  repos.contract.findById.mockResolvedValue({ id: 'contract-id', buildingId: REAL })
  repos.contractService.findById.mockResolvedValue({ id: 'override-id', contractId: 'contract-id' })
  repos.catalog.existsForBuilding.mockResolvedValue(true)
  repos.buildingService.findById.mockResolvedValue({ id: 'service-id', buildingId: REAL })
  repos.bulk.resolveSnapshots.mockResolvedValue(new Map())
  repos.bulk.resolveBuildingScopes.mockResolvedValue(new Map([['room-id', REAL]]))
})

describe('Phase 01 guard on real service entry points', () => {
  it.each([
    ['new building', () => BuildingService.create(event(), owner, {} as never), repos.building.createWithRooms],
    ['building update by code', () => BuildingService.update(event(), owner, 'real-code', {} as never), repos.building.update],
    ['visibility', () => BuildingService.setVisibility(event(), admin, 'real-code', { is_hidden: true }), repos.building.setVisibility],
    ['building archive', () => BuildingService.remove(event(), owner, 'real-code', { force: true }), repos.building.softArchive],
    ['building delete', () => BuildingService.remove(event(), owner, 'real-code'), repos.building.removeWithAudit],
    ['room create', () => RoomService.create(event(), owner, { building_id: REAL } as never), repos.room.insert],
    ['room update', () => RoomService.update(event(), manager, 'room-id', {} as never), repos.room.update],
    ['room archive', () => RoomService.remove(event(), owner, 'room-id', { force: true, reason: 'Test' }), repos.room.softArchive],
    ['room delete', () => RoomService.remove(event(), owner, 'room-id', { reason: 'Test' }), repos.room.removeWithAudit],
    ['room batch', () => RoomService.createBatch(event(), owner, 'real-code', {} as never), repos.room.createBatch],
    ['room inventory save', () => InventoryService.saveRoom(event(), manager, 'room-id', []), repos.inventory.replaceRoom],
    ['inventory template save', () => InventoryService.saveTemplate(event(), owner, 'real-code', []), repos.inventory.replaceTemplate],
    ['inventory template apply', () => InventoryService.applyTemplate(event(), manager, 'real-code', { room_ids: ['room-id'], mode: 'merge' }), repos.inventory.applyTemplate],
    ['building service upsert', () => BuildingServiceService.upsert(event(), manager, { building_id: 'real-code' } as never), repos.buildingService.upsert],
    ['building service update', () => BuildingServiceService.update(event(), manager, 'service-id', {} as never), repos.buildingService.update],
    ['building service delete', () => BuildingServiceService.remove(event(), owner, 'service-id', { reason: 'Test' }), repos.buildingService.remove],
    ['service catalog create', () => ServiceCatalogService.createCustom(event(), manager, { building_id: 'real-code' } as never), repos.catalog.createCustom],
    ['contract service override', () => ContractServiceService.update(event(), manager, 'override-id', {} as never), repos.contractService.update],
    ['contract service sync', () => ContractServiceService.syncFromBuilding(event(), manager, 'real-code'), repos.contractService.syncFromBuilding],
    ['contract service delete', () => ContractServiceService.remove(event(), owner, 'override-id', { reason: 'Test' }), repos.contractService.remove],
    ['management contact', () => BuildingManagementContactService.update(event(), manager, 'real-code', {} as never), repos.contact.update],
    ['contract profile save', () => BuildingContractProfileService.save(event(), owner, 'real-code', {} as never), repos.contractProfile.upsert],
    ['contract profile patch', () => BuildingContractProfileService.patch(event(), owner, 'real-code', {} as never), repos.contractProfile.upsert],
    ['invoice profile asset', () => BuildingInvoiceProfileService.save(event(), owner, 'real-code', { qrImage: { type: 'image/png', data: Buffer.from('qr') } } as never), repos.invoiceProfile.uploadAsset],
    ['invoice email settings', () => BuildingInvoiceEmailSettingsService.update(event(), owner, 'real-code', true), repos.emailSettings.save],
    ['fixed costs', () => BuildingFixedCostService.create(event(), owner, { building_id: REAL } as never), repos.fixedCost.insert],
    ['recurring expenses', () => RecurringExpenseService.create(event(), owner, { building_id: REAL } as never), repos.recurring.insert],
    ['prepaid expenses', () => PrepaidExpenseService.create(event(), owner, { building_id: REAL } as never), repos.prepaid.insert],
  ] as const)('blocks %s before a write or audit', async (_, mutate, write) => {
    await expect(mutate()).rejects.toMatchObject(denied)
    expect(write).not.toHaveBeenCalled()
    expect(repos.audit.append).not.toHaveBeenCalled()
    expect(repos.audit.appendBulk).not.toHaveBeenCalled()
  })

  it('rejects a foreign custom catalog item before writing a QA building service', async () => {
    repos.catalog.existsForBuilding.mockResolvedValue(false)
    await expect(BuildingServiceService.upsert(event(), manager, {
      building_id: QA, catalog_id: 'foreign-catalog',
    })).rejects.toMatchObject({ statusCode: 404, data: { error: { code: 'NOT_FOUND' } } })

    expect(repos.catalog.existsForBuilding).toHaveBeenCalledExactlyOnceWith(expect.anything(), QA, 'foreign-catalog')
    expect(repos.qa.isQaBuilding).not.toHaveBeenCalled()
    expect(repos.buildingService.upsert).not.toHaveBeenCalled()
    expect(repos.audit.append).not.toHaveBeenCalled()
  })

  it('tells the caller to set NUXT_NONPROD_DB_REF when the target DB is unconfirmed', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'preview', nonprodDbRef: '', public: { supabase: { url: 'https://abcdefghij0123456789.supabase.co' } } }))
    await expect(RoomService.update(event(), manager, 'room-id', {} as never)).rejects.toMatchObject({
      statusCode: 403,
      data: { error: { code: 'NONPROD_WRITE_BLOCKED', message: expect.stringContaining('NUXT_NONPROD_DB_REF') } },
    })
    expect(repos.room.update).not.toHaveBeenCalled()
  })

  it('requires both role capability and scope before checking QA', async () => {
    await expect(BuildingService.update(event(), manager, QA, {})).rejects.toMatchObject(forbidden)
    await expect(BuildingService.update(event(), owner, OUTSIDE_SCOPE, {})).rejects.toMatchObject(forbidden)
    expect(repos.qa.isQaBuilding).not.toHaveBeenCalled()
    expect(repos.building.update).not.toHaveBeenCalled()
  })

  it('allows scoped manager room updates on QA and explicitly allowlisted buildings', async () => {
    repos.room.findByIdentifier
      .mockResolvedValueOnce({ id: 'qa-room', buildingId: QA })
      .mockResolvedValueOnce({ id: 'allowlisted-room', buildingId: ALLOWLISTED })
    repos.room.update.mockImplementation(async (_, id) => ({ id, buildingId: id === 'qa-room' ? QA : ALLOWLISTED }))
    await RoomService.update(event(), manager, 'qa-room', {})
    await RoomService.update(event(), manager, 'allowlisted-room', {})

    expect(repos.room.update.mock.calls.map(([, id]) => id)).toEqual(['qa-room', 'allowlisted-room'])
    expect(repos.qa.isQaBuilding.mock.calls.map(([, id]) => id)).toEqual([QA])
  })

  it('requires the manager deletion assignment before checking QA', async () => {
    repos.room.findByIdentifier.mockResolvedValue({ id: 'qa-room', buildingId: QA })
    repos.assignments.findByUserAndBuilding.mockResolvedValue({ can_delete_master_data: false })
    await expect(RoomService.remove(event(), manager, 'qa-room', { force: true, reason: 'Test' })).rejects.toMatchObject(forbidden)
    expect(repos.qa.isQaBuilding).not.toHaveBeenCalled()
    repos.assignments.findByUserAndBuilding.mockResolvedValue({ can_delete_master_data: true })
    repos.room.softArchive.mockResolvedValue({ id: 'qa-room', buildingId: QA, status: 'archived' })
    await RoomService.remove(event(), manager, 'qa-room', { force: true, reason: 'Test' })
    expect(repos.room.softArchive).toHaveBeenCalledOnce()
  })

  it('preserves per-item outcomes and snapshots only the allowed rooms', async () => {
    repos.bulk.resolveBuildingScopes.mockResolvedValue(new Map([
      ['real-room', REAL], ['qa-room', QA], ['outside-room', OUTSIDE_SCOPE],
    ]))
    repos.bulk.execute.mockResolvedValue([{ id: 'qa-room', succeeded: true }])

    const result = await RoomService.bulkAction(event(), manager, {
      action: 'archive', ids: ['real-room', 'qa-room', 'outside-room', 'missing-room'],
    })
    expect(result).toEqual({
      succeeded: ['qa-room'],
      failed: [
        { id: 'real-room', reason: 'NONPROD_WRITE_BLOCKED' },
        { id: 'outside-room', reason: 'forbidden' },
        { id: 'missing-room', reason: 'not_found' },
      ],
    })
    expect(repos.bulk.execute).toHaveBeenCalledWith(expect.anything(), 'room', 'archive', ['qa-room'])
    expect(repos.bulk.resolveSnapshots.mock.calls.map(([, , ids]) => ids)).toEqual([['qa-room'], ['qa-room']])
    expect(repos.audit.appendBulk.mock.calls[0]![2].items.map((item: { entity_id: string }) => item.entity_id)).toEqual(['qa-room'])
  })

  it('uses scoped, allowed building IDs for mixed bulk snapshots and audit', async () => {
    repos.building.findByIdentifier.mockResolvedValueOnce({ id: QA })
    const result = await BuildingService.bulkAction(event(), owner, {
      action: 'archive', ids: ['qa-code', REAL, OUTSIDE_SCOPE],
    })

    expect(result.succeeded).toEqual(['qa-code'])
    expect(result.failed.map(({ id }) => id)).toEqual([REAL, OUTSIDE_SCOPE])
    expect(result.failed[0]?.reason).toBe('NONPROD_WRITE_BLOCKED')
    expect(repos.building.softArchive).toHaveBeenCalledExactlyOnceWith(expect.anything(), QA)
    expect(repos.bulk.resolveSnapshots.mock.calls.map(([, , ids]) => ids)).toEqual([[QA], [QA]])
    expect(repos.audit.appendBulk.mock.calls[0]![2].items).toEqual([
      expect.objectContaining({ entity_id: QA, building_id: QA }),
    ])
  })

  it('fails closed when the QA lookup is unavailable', async () => {
    const failure = new Error('QA lookup failed')
    repos.qa.isQaBuilding.mockRejectedValue(failure)
    await expect(BuildingService.update(event(), owner, REAL, {})).rejects.toThrow(failure)
    expect(repos.building.update).not.toHaveBeenCalled()
    expect(repos.audit.append).not.toHaveBeenCalled()
  })

  it('does not execute or audit when every bulk item is blocked', async () => {
    repos.bulk.resolveBuildingScopes.mockResolvedValue(new Map([['real-room', REAL]]))
    await expect(RoomService.bulkAction(event(), manager, { action: 'archive', ids: ['real-room'] }))
      .resolves.toEqual({ succeeded: [], failed: [{ id: 'real-room', reason: 'NONPROD_WRITE_BLOCKED' }] })
    expect(repos.bulk.execute).not.toHaveBeenCalled()
    expect(repos.audit.appendBulk).not.toHaveBeenCalled()
  })

  it('keeps a mixed inventory apply atomic before dispatch', async () => {
    repos.bulk.resolveBuildingScopes.mockResolvedValue(new Map([['qa-room', QA], ['real-room', REAL]]))
    await expect(InventoryService.applyTemplate(event(), manager, QA, {
      room_ids: ['qa-room', 'real-room'], mode: 'replace',
    })).rejects.toMatchObject(forbidden)
    expect(repos.qa.isQaBuilding).not.toHaveBeenCalled()
    expect(repos.inventory.applyTemplate).not.toHaveBeenCalled()
    expect(repos.audit.append).not.toHaveBeenCalled()
  })
})
