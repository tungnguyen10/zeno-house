import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { Building } from '~/types/buildings'
import type { ContractMoveInStatus, MoveInMeter } from '~/types/contract-move-in'
import { ContractRepository } from '../../repositories/contracts'
import { BuildingRepository } from '../../repositories/buildings'
import { ContractDocumentRepository } from '../../repositories/contract-documents'
import { ContractMoveInRepository } from '../../repositories/contracts/move-in-status'
import { assertBuildingScope } from '../../utils/scope'
import { ContractDocumentService } from '../contract-documents'
import { TenantAuthorizationService } from '../tenants/authorization'
import { TenantAccountService } from '../tenant-portal/accounts'

type Status = ContractMoveInStatus

export function depositStatus(agreed: number, received: number | null): Status['deposit'] {
  if (agreed <= 0) return { state: 'not_required', agreed, received, outstanding: received === null ? null : 0 }
  if (received === null) return { state: 'unavailable', agreed, received: null, outstanding: null }
  const outstanding = Math.max(agreed - received, 0)
  return { state: outstanding === 0 ? 'done' : 'pending', agreed, received, outstanding }
}

export function requiredHandoverMeters(building: Pick<Building, 'electricityPricingType' | 'waterPricingType'>): MoveInMeter[] {
  const meters: MoveInMeter[] = []
  if (building.electricityPricingType !== 'fixed') meters.push('electricity')
  if (building.waterPricingType === 'per_m3') meters.push('water')
  return meters
}

export function handoverStatus(required: MoveInMeter[], recorded: MoveInMeter[], inventoryCount: number): Status['handover'] {
  if (required.length === 0) return { state: 'not_required', missingMeters: [], inventoryCount }
  const missingMeters = required.filter(meter => !recorded.includes(meter))
  return { state: missingMeters.length === 0 ? 'done' : 'pending', missingMeters, inventoryCount }
}

async function documentStatus(event: H3Event, user: AuthUser, contractId: string): Promise<Status['document']> {
  if (!can(user, 'contract-documents.read')) return { state: 'unavailable', status: null, documentId: null, missing: [] }
  const current = (await ContractDocumentRepository.listByContract(event, contractId))
    .filter(row => row.type === 'contract' && !row.amendment_id && row.status !== 'voided')
    .sort((a, b) => b.version_no - a.version_no)[0]
  if (current?.status === 'issued' || current?.status === 'signed') {
    return { state: 'done', status: current.status, documentId: current.id, missing: [] }
  }
  if (current) return { state: 'pending', status: current.status as 'failed' | 'pending', documentId: current.id, missing: [] }
  const missing = can(user, 'contract-documents.issue')
    ? (await ContractDocumentService.check(event, user, contractId, { type: 'contract' })).missing
    : []
  return { state: 'pending', status: 'not_issued', documentId: null, missing }
}

async function portalStatus(event: H3Event, user: AuthUser, tenantId: string): Promise<Status['portalAccount']> {
  const unavailable = { state: 'unavailable' as const, accountStatus: null, hasAccount: false }
  if (!can(user, 'tenant.account.provision')) return unavailable
  const access = await TenantAuthorizationService.resolveAccess(event, user, tenantId)
  if (access?.level !== 'full') return unavailable
  const account = await TenantAccountService.getStatus(event, user, tenantId)
  const active = account.hasAccount && account.health === 'linked' && account.status === 'active'
  return { state: active ? 'done' : 'pending', accountStatus: account.status, hasAccount: account.hasAccount }
}

export const ContractMoveInService = {
  async getStatus(event: H3Event, user: AuthUser, identifier: string): Promise<ContractMoveInStatus> {
    requireCapability(user, 'contracts.read', 'Không có quyền xem hợp đồng')
    const contract = await ContractRepository.findByIdentifier(event, identifier)
    if (!contract) throwNotFound('Không tìm thấy hợp đồng')
    await assertBuildingScope(event, user, contract.buildingId, 'read')

    const [building, received, recordedMeters, inventoryCount, document, portalAccount] = await Promise.all([
      BuildingRepository.findById(event, contract.buildingId),
      ContractMoveInRepository.depositReceived(event, contract.id),
      ContractMoveInRepository.handoverInMeters(event, contract.id),
      ContractMoveInRepository.inventoryCount(event, contract.id),
      documentStatus(event, user, contract.id),
      portalStatus(event, user, contract.tenantId),
    ])
    if (!building) throwNotFound('Không tìm thấy tòa nhà')

    return {
      contractId: contract.id,
      contractCode: contract.contractCode,
      tenantCode: contract.tenant.code,
      deposit: depositStatus(contract.deposit, received),
      document,
      portalAccount,
      handover: handoverStatus(requiredHandoverMeters(building), recordedMeters, inventoryCount),
      checkedAt: new Date().toISOString(),
    }
  },
}
