import type { ContractDocumentMissing } from './contract-documents'
import type { TenantAccountStatus } from './tenant-accounts'

export type MoveInItemState = 'done' | 'pending' | 'not_required' | 'unavailable'
export type MoveInMeter = 'electricity' | 'water'

export interface ContractMoveInStatus {
  contractId: string
  contractCode: string
  tenantCode: string
  deposit: { state: MoveInItemState; agreed: number; received: number | null; outstanding: number | null }
  document: {
    state: MoveInItemState
    status: 'issued' | 'signed' | 'failed' | 'pending' | 'not_issued' | null
    documentId: string | null
    missing: ContractDocumentMissing[]
  }
  portalAccount: { state: MoveInItemState; accountStatus: TenantAccountStatus | null; hasAccount: boolean }
  handover: { state: MoveInItemState; missingMeters: MoveInMeter[]; inventoryCount: number }
  checkedAt: string
}
