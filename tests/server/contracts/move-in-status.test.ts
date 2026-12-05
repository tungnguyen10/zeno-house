import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const findContract = vi.fn()
const findBuilding = vi.fn()
const assertBuildingScope = vi.fn()
const listDocuments = vi.fn()
const checkDocument = vi.fn()
const resolveAccess = vi.fn()
const accountStatus = vi.fn()
const moveInRepo = { depositReceived: vi.fn(), handoverInMeters: vi.fn(), inventoryCount: vi.fn() }

vi.mock('../../../server/repositories/contracts', () => ({ ContractRepository: { findByIdentifier: findContract } }))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: { findById: findBuilding } }))
vi.mock('../../../server/repositories/contract-documents', () => ({ ContractDocumentRepository: { listByContract: listDocuments } }))
vi.mock('../../../server/repositories/contracts/move-in-status', () => ({ ContractMoveInRepository: moveInRepo }))
vi.mock('../../../server/services/contract-documents', () => ({ ContractDocumentService: { check: checkDocument } }))
vi.mock('../../../server/services/tenants/authorization', () => ({ TenantAuthorizationService: { resolveAccess } }))
vi.mock('../../../server/services/tenant-portal/accounts', () => ({ TenantAccountService: { getStatus: accountStatus } }))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope }))

const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'm-1', app_metadata: { role: 'manager' } } as AuthUser
const ev = () => ({ context: {} }) as never
const contract = {
  id: 'c-1', contractCode: 'hd-zh-2026-0001', buildingId: 'b-1', tenantId: 't-1', deposit: 5_000_000,
  tenant: { id: 't-1', code: 'nva-2026-0001', fullName: 'Khách Giả Lập', phone: '0999000001' },
}
const docRow = (over: Record<string, unknown>) => ({ id: 'd-1', type: 'contract', amendment_id: null, version_no: 1, status: 'issued', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', (user: AuthUser, cap: string) => {
    const role = String(user.app_metadata?.role)
    if (cap === 'tenant.account.provision') return role === 'owner' || role === 'admin'
    return ['owner', 'admin', 'manager'].includes(role)
  })
  findContract.mockResolvedValue(contract)
  findBuilding.mockResolvedValue({ id: 'b-1', electricityPricingType: 'per_kwh', waterPricingType: 'per_m3' })
  assertBuildingScope.mockResolvedValue(undefined)
  listDocuments.mockResolvedValue([])
  checkDocument.mockResolvedValue({ ready: false, missing: [{ code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' }], template: { key: 'hop-dong-thue-phong', version: 1 } })
  resolveAccess.mockResolvedValue({ level: 'full', tenant: { id: 't-1' } })
  accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: false, email: null, status: null, linkedAt: null, health: 'none' })
  moveInRepo.depositReceived.mockResolvedValue(2_000_000)
  moveInRepo.handoverInMeters.mockResolvedValue(['electricity'])
  moveInRepo.inventoryCount.mockResolvedValue(3)
})

async function service() {
  return (await import('../../../server/services/contracts/move-in-status')).ContractMoveInService
}

describe('ContractMoveInService.getStatus', () => {
  it('builds every item from server state', async () => {
    const status = await (await service()).getStatus(ev(), owner, 'hd-zh-2026-0001')
    expect(status).toMatchObject({
      contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
      deposit: { state: 'pending', agreed: 5_000_000, received: 2_000_000, outstanding: 3_000_000 },
      document: { state: 'pending', status: 'not_issued', documentId: null, missing: [{ code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' }] },
      portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
      handover: { state: 'pending', missingMeters: ['water'], inventoryCount: 3 },
    })
    expect(moveInRepo.depositReceived).toHaveBeenCalledWith(expect.anything(), 'c-1')
  })

  it('checks capability and building scope before any other read', async () => {
    assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    await expect((await service()).getStatus(ev(), owner, 'c-1')).rejects.toMatchObject({ statusCode: 403 })
    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), owner, 'b-1', 'read')
    for (const fn of [findBuilding, listDocuments, resolveAccess, accountStatus, ...Object.values(moveInRepo)]) expect(fn).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown contract', async () => {
    findContract.mockResolvedValue(null)
    await expect((await service()).getStatus(ev(), owner, 'missing')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('marks done only from server rows', async () => {
    moveInRepo.depositReceived.mockResolvedValue(5_000_000)
    moveInRepo.handoverInMeters.mockResolvedValue(['electricity', 'water'])
    listDocuments.mockResolvedValue([docRow({ id: 'd-old', version_no: 1, status: 'voided' }), docRow({ id: 'd-2', version_no: 2, status: 'signed' })])
    accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: true, email: 'x@example.test', status: 'active', linkedAt: 't', health: 'linked' })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.deposit.state).toBe('done')
    expect(status.document).toEqual({ state: 'done', status: 'signed', documentId: 'd-2', missing: [] })
    expect(status.portalAccount).toEqual({ state: 'done', accountStatus: 'active', hasAccount: true })
    expect(status.handover.state).toBe('done')
    expect(checkDocument).not.toHaveBeenCalled()
  })

  it('keeps a failed document, a disabled account and a broken auth link pending', async () => {
    listDocuments.mockResolvedValue([docRow({ status: 'failed' })])
    accountStatus.mockResolvedValue({ tenantId: 't-1', hasAccount: true, email: null, status: 'active', linkedAt: 't', health: 'missing_auth' })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.document).toMatchObject({ state: 'pending', status: 'failed', documentId: 'd-1' })
    expect(status.portalAccount.state).toBe('pending')
  })

  it('shows the portal account as unavailable to a manager without reading it', async () => {
    const status = await (await service()).getStatus(ev(), manager, 'c-1')
    expect(status.portalAccount).toEqual({ state: 'unavailable', accountStatus: null, hasAccount: false })
    expect(resolveAccess).not.toHaveBeenCalled()
    expect(accountStatus).not.toHaveBeenCalled()
  })

  it('keeps basic tenant access unavailable and never reads the link', async () => {
    resolveAccess.mockResolvedValue({ level: 'basic', tenant: { id: 't-1' } })
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.portalAccount.state).toBe('unavailable')
    expect(accountStatus).not.toHaveBeenCalled()
  })

  it('degrades a missing deposit RPC to unavailable instead of guessing', async () => {
    moveInRepo.depositReceived.mockResolvedValue(null)
    const status = await (await service()).getStatus(ev(), owner, 'c-1')
    expect(status.deposit).toEqual({ state: 'unavailable', agreed: 5_000_000, received: null, outstanding: null })
  })

  it('hides DOCX missing fields from a caller who cannot issue', async () => {
    vi.stubGlobal('can', (_user: AuthUser, cap: string) => cap === 'contracts.read' || cap === 'contract-documents.read')
    const status = await (await service()).getStatus(ev(), manager, 'c-1')
    expect(status.document).toEqual({ state: 'pending', status: 'not_issued', documentId: null, missing: [] })
    expect(checkDocument).not.toHaveBeenCalled()
  })
})

describe('move-in derivations', () => {
  it('deposit: none, partial, full, over and not required', async () => {
    const { depositStatus } = await import('../../../server/services/contracts/move-in-status')
    expect(depositStatus(5_000_000, 0)).toEqual({ state: 'pending', agreed: 5_000_000, received: 0, outstanding: 5_000_000 })
    expect(depositStatus(5_000_000, 4_999_000).state).toBe('pending')
    expect(depositStatus(5_000_000, 5_000_000)).toEqual({ state: 'done', agreed: 5_000_000, received: 5_000_000, outstanding: 0 })
    expect(depositStatus(5_000_000, 6_000_000).outstanding).toBe(0)
    expect(depositStatus(0, 0).state).toBe('not_required')
  })

  it('handover requires only metered utilities (ruling R3)', async () => {
    const { requiredHandoverMeters, handoverStatus } = await import('../../../server/services/contracts/move-in-status')
    expect(requiredHandoverMeters({ electricityPricingType: 'per_kwh', waterPricingType: 'per_m3' })).toEqual(['electricity', 'water'])
    expect(requiredHandoverMeters({ electricityPricingType: 'tiered', waterPricingType: 'per_person' })).toEqual(['electricity'])
    expect(requiredHandoverMeters({ electricityPricingType: 'fixed', waterPricingType: 'fixed_per_room' })).toEqual([])
    expect(handoverStatus([], [], 0)).toEqual({ state: 'not_required', missingMeters: [], inventoryCount: 0 })
    expect(handoverStatus(['electricity', 'water'], ['water'], 0)).toEqual({ state: 'pending', missingMeters: ['electricity'], inventoryCount: 0 })
  })
})
