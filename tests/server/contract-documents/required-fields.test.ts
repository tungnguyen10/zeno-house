import { describe, expect, it } from 'vitest'
import { CONTRACT_TEMPLATES, DOC_REQUIRED_FIELDS } from '../../../server/assets/contract-templates/manifest'
import { collectMissing } from '../../../server/services/contract-documents/missing'
import { contractDocumentSources as sources, docParty as party } from '../../__fixtures__/contract-document-sources'

const contract = CONTRACT_TEMPLATES['hop-dong-thue-phong']
const appendix = CONTRACT_TEMPLATES['phu-luc-hop-dong']
const codes = (template: typeof contract, overrides: Parameters<typeof sources>[0]) =>
  collectMissing(sources(overrides), template).map(item => item.code)

describe('template required-field declarations', () => {
  it('every template declares known, unique required fields', () => {
    for (const entry of Object.values(CONTRACT_TEMPLATES)) {
      expect(entry.requiredFields.length, entry.key).toBeGreaterThan(0)
      expect(new Set(entry.requiredFields).size, entry.key).toBe(entry.requiredFields.length)
      for (const field of entry.requiredFields) expect(DOC_REQUIRED_FIELDS).toContain(field)
    }
  })

  it('a complete source passes every template', () => {
    for (const entry of Object.values(CONTRACT_TEMPLATES)) expect(collectMissing(sources(), entry), entry.key).toEqual([])
  })

  it('the appendix does not inherit contract-only rules', () => {
    const base = sources()
    expect(codes(appendix, {
      invoiceProfile: null,
      building: { ...base.building, address: '', paymentDueDay: null },
      lessor: { ...base.lessor!, noticeDays: null as never },
      occupants: [party('Người Ở', { idNumber: null })],
    })).toEqual([])
    expect(codes(appendix, { lessor: null })).toContain('lessor.full_name')
    expect(codes(appendix, { tenant: party('Khách', { phone: null }) })).toEqual(['tenant.phone'])
  })
})

describe('contract template rules — a blank source never renders silently', () => {
  const base = sources()
  const cases: Array<[string, Parameters<typeof sources>[0], string]> = [
    ['lessor identity', { lessor: { ...base.lessor!, lessorIdNumber: null as never } }, 'lessor.id_number'],
    ['tenant identity', { tenant: party('Khách', { permanentAddress: '  ' }) }, 'tenant.permanent_address'],
    ['roommate identity', { occupants: [party('Người Ở B', { idIssuedDate: null })] }, 'occupant[1].id_issued_date'],
    ['building address', { building: { ...base.building, address: ' ' } }, 'building.address'],
    ['room number', { contract: { ...base.contract, roomNumber: '' } }, 'room.number'],
    ['invoice profile', { invoiceProfile: null }, 'invoice_profile'],
    ['bank name', { invoiceProfile: { ...base.invoiceProfile!, bankName: '' } }, 'invoice_profile.bank_name'],
    ['account holder', { invoiceProfile: { ...base.invoiceProfile!, accountHolder: ' ' } }, 'invoice_profile.account_holder'],
    ['account number', { invoiceProfile: { ...base.invoiceProfile!, accountNumber: '' } }, 'invoice_profile.account_number'],
    ['billing schedule', { building: { ...base.building, paymentDueDay: null } }, 'billing.schedule'],
    ['notice days', { lessor: { ...base.lessor!, noticeDays: null as never } }, 'terms.notice_days'],
    ['fingerprint fee', { lessor: { ...base.lessor!, fingerprintResetFee: null as never } }, 'terms.fingerprint_reset_fee'],
  ]
  it.each(cases)('%s', (_name, overrides, code) => {
    expect(codes(contract, overrides)).toContain(code)
  })

  it('keeps the existing labels for existing codes', () => {
    const missing = collectMissing(sources({ invoiceProfile: null }), contract)
    expect(missing).toContainEqual({ code: 'invoice_profile', label: 'Hồ sơ thanh toán trên hóa đơn' })
  })
})
