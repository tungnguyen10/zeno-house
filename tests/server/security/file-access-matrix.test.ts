import { beforeEach, describe, expect, it, vi } from 'vitest'
import { can as realCan } from '../../../server/utils/permissions'
import {
  B1, B2, admin, assignments, managerB1, newEvent, resetAssignments,
} from '../../__fixtures__/security/actors'

// Portal case (tenant A asking for tenant B's document -> 404) is already covered by
// tests/server/tenant-portal/documents-service.test.ts ("other-tenant-object"); not repeated here.

const mocks = vi.hoisted(() => ({
  building: { findByIdentifier: vi.fn(), findById: vi.fn() },
  assignment: { findBuildingIdsByUser: vi.fn(), findByUserAndBuilding: vi.fn() },
  visibility: { findHiddenIds: vi.fn(), findVisibleIds: vi.fn(), findQaIds: vi.fn() },
  contractDoc: { findById: vi.fn(), signedUrl: vi.fn() },
  tenant: {
    findByIdentifier: vi.fn(), findAccessFacts: vi.fn(), findCreatedTenantIdsByActor: vi.fn(),
    findActiveAssignmentByTenantId: vi.fn(), findByIds: vi.fn(),
  },
  expense: { list: vi.fn() },
  profile: { findByBuildingId: vi.fn(), signAsset: vi.fn() },
  createSignedUrl: vi.fn(),
}))

vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: mocks.building }))
vi.mock('../../../server/repositories/assignments', () => ({ AssignmentRepository: mocks.assignment }))
vi.mock('../../../server/repositories/buildings/visibility', () => ({ BuildingVisibilityRepository: mocks.visibility }))
vi.mock('../../../server/repositories/contract-documents', () => ({ ContractDocumentRepository: mocks.contractDoc }))
vi.mock('../../../server/repositories/tenants', () => ({ TenantRepository: mocks.tenant }))
vi.mock('../../../server/repositories/operations-report/expenses', () => ({ BuildingExpenseRepository: mocks.expense }))
vi.mock('../../../server/repositories/building-invoice-profiles', () => ({ BuildingInvoiceProfileRepository: mocks.profile }))
vi.mock('../../../server/utils/db', () => ({
  db: () => ({ storage: { from: () => ({ createSignedUrl: mocks.createSignedUrl }) } }),
}))

const buildings: Record<string, { id: string; isQa: boolean }> = {
  [B1]: { id: B1, isQa: false },
  [B2]: { id: B2, isQa: false },
}

const tenantUser = { id: 'auth-tenant', app_metadata: { role: 'tenant' } } as never

async function status(promise: Promise<unknown>): Promise<number | 'ok'> {
  try {
    await promise
    return 'ok'
  }
  catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', realCan)
  resetAssignments()
  mocks.assignment.findBuildingIdsByUser.mockImplementation(
    async (_e: unknown, userId: string) => assignments.get(userId) ?? [],
  )
  mocks.assignment.findByUserAndBuilding.mockResolvedValue(null)
  mocks.building.findByIdentifier.mockImplementation(async (_e: unknown, id: string) => buildings[id] ?? null)
  mocks.building.findById.mockImplementation(async (_e: unknown, id: string) => buildings[id] ?? null)
  mocks.visibility.findHiddenIds.mockResolvedValue([])
  mocks.visibility.findVisibleIds.mockResolvedValue([B1, B2])
  mocks.visibility.findQaIds.mockResolvedValue([])
  mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed.example/x' }, error: null })
  mocks.contractDoc.signedUrl.mockResolvedValue({ url: 'https://signed.example/doc', expiresIn: 60 })
})

describe('file access matrix (no URL is signed when access is denied)', () => {
  const docIn = (buildingId: string) => ({ id: 'doc-1', building_id: buildingId, storage_path: `${buildingId}/doc.docx` })

  it('contract documents: B2 document is 404 for managerB1 and never signed', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    mocks.contractDoc.findById.mockResolvedValue(docIn(B2))
    expect(await status(ContractDocumentService.download(newEvent(), managerB1, 'doc-1'))).toBe(404)
    expect(mocks.contractDoc.signedUrl).not.toHaveBeenCalled()
  })

  it('contract documents: B1 document is signed with the 60s TTL for managerB1', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    mocks.contractDoc.findById.mockResolvedValue(docIn(B1))
    expect(await ContractDocumentService.download(newEvent(), managerB1, 'doc-1'))
      .toEqual({ url: 'https://signed.example/doc', expiresIn: 60 })
  })

  it('contract documents: a tenant is forbidden and nothing is signed', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    mocks.contractDoc.findById.mockResolvedValue(docIn(B1))
    expect(await status(ContractDocumentService.download(newEvent(), tenantUser, 'doc-1'))).toBe(403)
    expect(mocks.contractDoc.signedUrl).not.toHaveBeenCalled()
  })

  it('tenant identity images: a tenant contracted only in B2 is 404 for managerB1 and not signed', async () => {
    const { TenantService } = await import('../../../server/services/tenants')
    const tenant = { id: 't-b2', idCardFrontPath: 'f.jpg', idCardBackPath: 'b.jpg' }
    mocks.tenant.findByIdentifier.mockResolvedValue(tenant)
    mocks.tenant.findCreatedTenantIdsByActor.mockResolvedValue([])
    mocks.tenant.findAccessFacts.mockResolvedValue(new Map([
      [tenant.id, { activeBuildingIds: [B2], historicalBuildingIds: [B2], everContracted: true }],
    ]))
    expect(await status(TenantService.get(newEvent(), managerB1, tenant.id))).toBe(404)
    expect(mocks.createSignedUrl).not.toHaveBeenCalled()
  })

  it('expense receipts: B2 list is denied for managerB1 and no receipt is signed', async () => {
    const { BuildingExpenseService } = await import('../../../server/services/operations-report/expenses')
    mocks.expense.list.mockResolvedValue([{ id: 'e1', receiptUrl: 'receipt.jpg' }])
    const outcome = await status(BuildingExpenseService.list(newEvent(), managerB1, { building_id: B2 } as never))
    expect([403, 404]).toContain(outcome)
    expect(mocks.createSignedUrl).not.toHaveBeenCalled()
  })

  it('invoice profile: B2 profile is 404 for managerB1 and no asset is signed', async () => {
    const { BuildingInvoiceProfileService } = await import('../../../server/services/buildings/invoice-profile')
    mocks.profile.findByBuildingId.mockResolvedValue({ qr_image_path: 'qr.png', logo_image_path: null })
    expect(await status(BuildingInvoiceProfileService.get(newEvent(), managerB1, B2))).toBe(404)
    expect(mocks.profile.signAsset).not.toHaveBeenCalled()
  })

  it('control: admin reaches the B2 invoice profile', async () => {
    const { BuildingInvoiceProfileService } = await import('../../../server/services/buildings/invoice-profile')
    mocks.profile.findByBuildingId.mockResolvedValue(null)
    expect(await status(BuildingInvoiceProfileService.get(newEvent(), admin, B2))).toBe('ok')
  })
})
