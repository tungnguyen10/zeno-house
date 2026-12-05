export interface DepositReconciliationRow {
  contractId: string
  contractCode: string
  buildingId: string
  buildingName: string
  roomLabel: string
  tenantName: string
  startDate: string
  status: string
  agreed: number
  received: number
  shortfall: number
}

export interface DepositReconciliationCreatedItem {
  contractId: string
  paymentId: string
  amount: number
}

export interface DepositReconciliationSubmitResult {
  replayed: boolean
  created: DepositReconciliationCreatedItem[]
}
