import type { Building } from '~/types/buildings'
import type { BuildingContractProfile, BuildingReadiness, ReadinessCode } from '~/types/building-contract-profile'
import type { BuildingInvoiceProfile } from '~/types/building-invoice-profile'
import { CONTRACT_TEMPLATES, type DocRequiredField } from '../../assets/contract-templates/manifest'

type ReadinessBuilding = Pick<Building,
  'address' | 'billingGenerationDay' | 'paymentDueDay' | 'electricityPricingType' | 'defaultElectricityRate' | 'waterPricingType' | 'defaultWaterRate'>
export type ReadinessInvoiceProfile = Pick<BuildingInvoiceProfile, 'bankName' | 'accountHolder' | 'accountNumber'>

const CONTRACT_FIELDS: [ReadinessCode, keyof BuildingContractProfile][] = [
  ['lessor.full_name', 'lessorFullName'],
  ['lessor.date_of_birth', 'lessorDateOfBirth'],
  ['lessor.permanent_address', 'lessorPermanentAddress'],
  ['lessor.id_number', 'lessorIdNumber'],
  ['lessor.id_issued_date', 'lessorIdIssuedDate'],
  ['lessor.id_issued_place', 'lessorIdIssuedPlace'],
  ['lessor.phone', 'lessorPhone'],
  ['contract.default_term_months', 'defaultTermMonths'],
  ['contract.default_deposit_months', 'defaultDepositMonths'],
  ['terms.notice_days', 'noticeDays'],
  ['terms.deposit_refund_days', 'depositRefundDays'],
  ['terms.renewal_months', 'renewalMonths'],
  ['terms.extra_occupant_fee', 'extraOccupantFee'],
  ['terms.drilling_fee', 'drillingFee'],
  ['terms.fingerprint_reset_fee', 'fingerprintResetFee'],
]

const blank = (value: unknown) => value == null || String(value).trim() === ''

const INVOICE_BANK_FIELDS = [
  ['bankName', 'invoice_profile.bank_name'],
  ['accountHolder', 'invoice_profile.account_holder'],
  ['accountNumber', 'invoice_profile.account_number'],
] as const

/** Building-level DOCX rules (D-03): a building is never "ready" while its contract DOCX would still be rejected. */
export const TEMPLATE_READINESS: Partial<Record<DocRequiredField, (building: ReadinessBuilding, invoice: ReadinessInvoiceProfile | null) => ReadinessCode[]>> = {
  'building.address': building => (blank(building.address) ? ['building.address'] : []),
  'invoice_profile': (_building, invoice) => (invoice ? INVOICE_BANK_FIELDS.filter(([key]) => blank(invoice[key])).map(([, code]) => code) : []),
}

/** Declared rules already reported by CONTRACT_FIELDS / the schedule check, or that depend on the tenant, occupants or room. */
export const TEMPLATE_RULES_OUTSIDE_BUILDING_READINESS: readonly DocRequiredField[] = [
  'lessor.identity', 'billing.schedule', 'terms.notice_days', 'terms.deposit_refund_days', 'terms.renewal_months',
  'terms.extra_occupant_fee', 'terms.drilling_fee', 'terms.fingerprint_reset_fee',
  'tenant.identity', 'occupants.identity', 'room.number',
]

const status = (missing: ReadinessCode[]) => ({ ready: missing.length === 0, missing })

export function computeBuildingReadiness(
  building: ReadinessBuilding,
  contractProfile: BuildingContractProfile | null,
  invoiceProfile: ReadinessInvoiceProfile | null,
): BuildingReadiness {
  const contract: ReadinessCode[] = CONTRACT_FIELDS
    .filter(([, key]) => contractProfile?.[key] == null)
    .map(([code]) => code)
  const billing: ReadinessCode[] = []

  const hasSchedule = building.billingGenerationDay != null && building.paymentDueDay != null
  if (!hasSchedule) {
    contract.push('billing.schedule')
    billing.push('billing.schedule')
  }
  if (building.electricityPricingType !== 'tiered' && building.defaultElectricityRate == null) {
    billing.push('billing.electricity_rate')
  }
  if (building.defaultWaterRate == null) billing.push('billing.water_rate')
  if (!invoiceProfile) {
    contract.push('invoice_profile')
    billing.push('invoice_profile')
  }
  for (const field of CONTRACT_TEMPLATES['hop-dong-thue-phong'].requiredFields) {
    contract.push(...(TEMPLATE_READINESS[field]?.(building, invoiceProfile) ?? []))
  }
  return { contract: status(contract), billing: status(billing) }
}
