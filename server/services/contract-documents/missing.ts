import type { ContractDocumentSources, DocPartySource } from './build-data'
import type { DocRequiredField, TemplateManifestEntry } from '../../assets/contract-templates/manifest'
import { formatPaymentWindow } from '~/utils/format/payment-window'

export interface MissingItem { code: string; label: string }

const PARTY_FIELDS: { key: keyof DocPartySource; label: string }[] = [
  { key: 'fullName', label: 'Họ tên' },
  { key: 'dateOfBirth', label: 'Ngày sinh' },
  { key: 'permanentAddress', label: 'Địa chỉ thường trú' },
  { key: 'idNumber', label: 'Số CMND/CCCD' },
  { key: 'idIssuedDate', label: 'Ngày cấp CMND/CCCD' },
  { key: 'idIssuedPlace', label: 'Nơi cấp CMND/CCCD' },
  { key: 'phone', label: 'Số điện thoại' },
]
const FIELD_CODE: Record<keyof DocPartySource, string> = {
  fullName: 'full_name', dateOfBirth: 'date_of_birth', permanentAddress: 'permanent_address',
  idNumber: 'id_number', idIssuedDate: 'id_issued_date', idIssuedPlace: 'id_issued_place', phone: 'phone',
}

function partyMissing(prefix: string, suffix: string, src: DocPartySource): MissingItem[] {
  return PARTY_FIELDS
    .filter(f => src[f.key] == null || String(src[f.key]).trim() === '')
    .map(f => ({ code: `${prefix}.${FIELD_CODE[f.key]}`, label: `${f.label} ${suffix}` }))
}

type Rule = (src: ContractDocumentSources) => MissingItem[]
const blank = (value: unknown) => value == null || String(value).trim() === ''

function lessorParty(src: ContractDocumentSources): DocPartySource {
  const l = src.lessor
  return {
    fullName: l?.lessorFullName ?? null, dateOfBirth: l?.lessorDateOfBirth ?? null,
    permanentAddress: l?.lessorPermanentAddress ?? null, idNumber: l?.lessorIdNumber ?? null,
    idIssuedDate: l?.lessorIdIssuedDate ?? null, idIssuedPlace: l?.lessorIdIssuedPlace ?? null, phone: l?.lessorPhone ?? null,
  }
}

function term(field: 'noticeDays' | 'depositRefundDays' | 'renewalMonths' | 'extraOccupantFee' | 'drillingFee' | 'fingerprintResetFee', code: string, label: string): Rule {
  return src => (src.lessor == null || src.lessor[field] == null ? [{ code, label }] : [])
}

const INVOICE_FIELDS = [
  ['bankName', 'invoice_profile.bank_name', 'Tên ngân hàng trên hồ sơ thanh toán'],
  ['accountHolder', 'invoice_profile.account_holder', 'Chủ tài khoản trên hồ sơ thanh toán'],
  ['accountNumber', 'invoice_profile.account_number', 'Số tài khoản trên hồ sơ thanh toán'],
] as const

const RULES: Record<DocRequiredField, Rule> = {
  'lessor.identity': src => partyMissing('lessor', 'bên cho thuê', lessorParty(src)),
  'tenant.identity': src => partyMissing('tenant', 'khách đứng tên', src.tenant),
  'occupants.identity': src => src.occupants.flatMap((o, i) =>
    partyMissing(`occupant[${i + 1}]`, o.fullName ? `người ở ${o.fullName}` : `người ở cùng #${i + 1}`, o)),
  'building.address': src => (blank(src.building.address) ? [{ code: 'building.address', label: 'Địa chỉ tòa nhà' }] : []),
  'room.number': src => (blank(src.contract.roomNumber) ? [{ code: 'room.number', label: 'Số phòng' }] : []),
  'invoice_profile': (src) => {
    const profile = src.invoiceProfile
    if (!profile) return [{ code: 'invoice_profile', label: 'Hồ sơ thanh toán trên hóa đơn' }]
    return INVOICE_FIELDS.filter(([key]) => blank(profile[key])).map(([, code, label]) => ({ code, label }))
  },
  'billing.schedule': src => (formatPaymentWindow(src.building) ? [] : [{ code: 'billing.schedule', label: 'Ngày phát hành hóa đơn và hạn thanh toán' }]),
  'terms.notice_days': term('noticeDays', 'terms.notice_days', 'Số ngày báo trước'),
  'terms.deposit_refund_days': term('depositRefundDays', 'terms.deposit_refund_days', 'Số ngày hoàn cọc'),
  'terms.renewal_months': term('renewalMonths', 'terms.renewal_months', 'Số tháng tự gia hạn'),
  'terms.extra_occupant_fee': term('extraOccupantFee', 'terms.extra_occupant_fee', 'Phí người ở vượt'),
  'terms.drilling_fee': term('drillingFee', 'terms.drilling_fee', 'Phí khoan tường'),
  'terms.fingerprint_reset_fee': term('fingerprintResetFee', 'terms.fingerprint_reset_fee', 'Phí làm lại vân tay'),
}

/** Runs only the rules the template declares, in declaration order. */
export function collectMissing(src: ContractDocumentSources, template: Pick<TemplateManifestEntry, 'requiredFields'>): MissingItem[] {
  return template.requiredFields.flatMap(field => RULES[field](src))
}
