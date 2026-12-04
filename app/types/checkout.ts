import type { ElectricityPricingType, WaterPricingType } from '~/types/buildings'

export type CheckoutFinancialStatus = 'unsettled' | 'awaiting_payment' | 'awaiting_refund' | 'settled'

export interface CheckoutMeterInput {
  reading: number
  usageOverride?: number | null
  reason?: string | null
}

export interface CheckoutDraftInput {
  actual_return_date: string
  reason: string
  electricity?: CheckoutMeterInput | null
  water?: CheckoutMeterInput | null
  expected_updated_at?: string | null
}

export interface CheckoutRecord {
  id: string
  contractId: string
  buildingId: string
  actualReturnDate: string
  reason: string
  status: 'draft' | 'returned'
  financialMode?: 'standard' | 'settlement' | 'legacy'
  pricingSnapshot?: Record<string, unknown> | null
  chargeModes?: Record<string, { mode: 'prorated' | 'full_month' | 'waived'; reason?: string | null }>
  electricity: CheckoutMeterInput | null
  water: CheckoutMeterInput | null
  updatedAt: string
}

export interface CheckoutCharge {
  key: string
  chargeType: 'rent' | 'service' | 'electricity' | 'water' | 'incidental' | 'discount' | 'surcharge'
  label: string
  amount: number
  quantity: number
  unitPrice: number
  metadata: Record<string, unknown>
}

export interface CheckoutInvoiceBalance {
  id: string
  code: string | null
  dueDate: string
  balance: number
}

export interface CheckoutDepositShortfallAck {
  amount: number
  reason: string
  acknowledgedBy: string
  createdAt: string
}

export interface CheckoutPreview {
  snapshotHash: string
  depositHeld: number
  creditHeld: number
  cashCollected?: number
  existingDebt: number
  finalChargesTotal: number
  totalDue: number
  refundDue: number
  additionalDue: number
  depositApplied: number
  creditApplied: number
  charges: CheckoutCharge[]
  billedCharges?: Array<{ key: string; label: string; amount: number; invoiceId: string }>
  waivedCharges?: Array<{ key: string; label: string; reason: string }>
  invoices: CheckoutInvoiceBalance[]
  blockers: string[]
  // D-11: held deposit follows the actually received deposit money. Optional so the app keeps
  // reading older bundles deployed before the migration that adds these keys.
  depositAgreed?: number
  depositReceived?: number
  depositShortfall?: number
  depositShortfallAck?: CheckoutDepositShortfallAck | null
}

export interface CheckoutStatement {
  id: string
  code: string
  confirmedAt: string
  confirmedBy: string
  preview: CheckoutPreview
  refundedAmount: number
  remainingRefund: number
  outstandingDebt: number
  financialStatus: CheckoutFinancialStatus
}

export interface CheckoutRefund {
  id: string
  amount: number
  paidAt: string
  paymentMethod: string
  note: string | null
}

export interface CheckoutSource {
  id: string
  originContractId: string
  originContractCode: string
  paymentType: string
  amount: number
  approvedAmount: number
}

export interface CheckoutBuildingPricing {
  electricityPricingType: ElectricityPricingType
  waterPricingType: WaterPricingType
  electricityRate: number | null
  waterRate: number | null
}

export interface CheckoutBundle {
  enabled: boolean
  schemaAvailable?: boolean
  settlementEnabled?: boolean
  checkout: CheckoutRecord | null
  buildingPricing?: CheckoutBuildingPricing | null
  depositHeld: number
  creditHeld: number
  statement: CheckoutStatement | null
  finalBill?: { id: string; issuedAt: string; preview: CheckoutPreview } | null
  refunds: CheckoutRefund[]
  sources: CheckoutSource[]
  invoices?: CheckoutInvoiceBalance[]
  depositAgreed?: number
  depositReceived?: number
  depositShortfall?: number
  depositShortfallAck?: CheckoutDepositShortfallAck | null
}
