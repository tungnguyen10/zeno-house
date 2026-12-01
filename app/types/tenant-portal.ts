import type { ContractStatus } from '~/types/contracts'
import type { InvoiceProfileDisplay } from '~/types/building-invoice-profile'
import type { InvoiceStatus } from '~/utils/constants/billing'
import type { PaymentDueDaySource, TenantContractAmendmentSummary } from '~/types/contract-amendments'

export type TenantGender = 'male' | 'female' | 'other'

export interface TenantProfile {
  id: string
  code: string
  status: string
  fullName: string
  phone: string
  email: string | null
  gender: TenantGender | null
  dateOfBirth: string | null
  occupation: string | null
  permanentAddress: string | null
  idNumber: string | null
  idIssuedDate: string | null
  idIssuedPlace: string | null
  emergencyContactName: string | null
  emergencyContactPhone: string | null
}

export interface TenantDocument {
  id: string
  name: string
  mimeType: string
  size: number
  createdAt: string
  /** Optional preview link; opening always requests fresh, ownership-checked access. */
  signedUrl: string | null
}

export interface TenantDocumentAccess {
  url: string
  expiresIn: number
}

export interface TenantIdentityImages {
  frontSignedUrl: string | null
  backSignedUrl: string | null
}

export type TenantSupportRequestStatus = 'new' | 'in_progress' | 'resolved'

export interface TenantSupportRequest {
  id: string
  tenantId: string
  buildingId: string
  contractId: string
  invoiceId: string | null
  invoiceCode: string | null
  title: string
  description: string
  status: TenantSupportRequestStatus
  attachmentSignedUrl: string | null
  attachmentUnavailable: boolean
  publicResponse: string | null
  respondedAt: string | null
  createdAt: string
  updatedAt: string
}

/** Numbers the building's management publishes to its tenants; null when none is set. */
export interface TenantManagementContact {
  phone: string | null
  zalo: string | null
}

export interface TenantContractSummary {
  id: string
  contractCode: string
  roomNumber: string
  buildingName: string
  startDate: string
  endDate: string
  monthlyRent: number
  deposit: number
  paymentDueDay: number | null
  paymentDueDaySource: PaymentDueDaySource
  occupantCount: number
  discountAmount: number
  surchargeAmount: number
  status: ContractStatus
  assignmentRole: 'primary' | 'roommate'
  primaryTenantName: string | null
  managementContact: TenantManagementContact | null
}

/** Display-only roster entry for the caller's room; no contact or identity details. */
export interface TenantRoomMember {
  id: string
  fullName: string
  role: 'primary' | 'roommate'
  moveInDate: string
  isSelf: boolean
}

export interface TenantInvoiceListItem {
  id: string
  invoiceCode: string
  billingPeriodId: string
  periodYear: number
  periodMonth: number
  buildingId: string
  buildingName: string | null
  buildingSlug: string | null
  roomId: string
  roomNumber: string | null
  contractId: string
  contractCode: string | null
  totalAmount: number
  paidAmount: number
  balanceAmount: number
  dueDate: string | null
  gracePeriodDays: number
  overdueDate: string | null
  status: InvoiceStatus
  issuedAt: string | null
  voidedAt: string | null
  voidReason: string | null
  notes: string | null
}

export interface TenantPortalBootstrap {
  profile: TenantProfile | null
  contract: TenantContractSummary | null
  contractAmendments: TenantContractAmendmentSummary[]
  invoices: TenantInvoiceListItem[]
  financialSummary: TenantFinancialSummary
  invoiceMeta: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

export interface TenantFinancialSummary {
  outstandingAmount: number
  outstandingCount: number
  overdueAmount: number
  overdueCount: number
  nextInvoice: TenantInvoiceListItem | null
}

export interface TenantInvoicePayment {
  id: string
  amount: number
  paidAt: string
  method: string | null
  fundingSource: 'cash' | 'deposit' | 'credit' | null
}

export interface TenantInvoiceMeterReading {
  previousValue: number | null
  currentValue: number | null
  billableUsage: number | null
  unit: 'kWh' | 'm³'
  adjusted: boolean
}

export interface TenantInvoiceDetail extends TenantInvoiceListItem {
  invoiceProfile: InvoiceProfileDisplay | null
  payments: TenantInvoicePayment[]
  charges: Array<{
    id: string
    chargeType: string
    label: string
    quantity: number
    unitPrice: number
    amount: number
    sortOrder: number
    meterReading: TenantInvoiceMeterReading | null
  }>
}
