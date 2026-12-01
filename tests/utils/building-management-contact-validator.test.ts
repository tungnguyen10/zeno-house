import { describe, expect, it } from 'vitest'
import { buildingManagementContactSchema, normalizeVietnamPhone } from '~/utils/validators/building-management-contact'

describe('normalizeVietnamPhone', () => {
  it.each([
    ['0901234567', '0901234567'],
    ['090 123 4567', '0901234567'],
    ['090.123.4567', '0901234567'],
    ['+84 901 234 567', '0901234567'],
    ['84901234567', '0901234567'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeVietnamPhone(input)).toBe(expected)
  })

  it.each(['+12025550123', '090123456', '09012345678', 'abc', '+840901234567'])('rejects %s', (input) => {
    expect(normalizeVietnamPhone(input)).toBeNull()
  })
})

describe('buildingManagementContactSchema (D7)', () => {
  it('normalises both numbers and treats blanks as cleared', () => {
    expect(buildingManagementContactSchema.parse({
      management_contact_phone: ' 090 123 4567 ',
      management_contact_zalo: '',
    })).toEqual({ management_contact_phone: '0901234567', management_contact_zalo: null })
  })

  it('accepts clearing both contacts', () => {
    expect(buildingManagementContactSchema.parse({ management_contact_phone: null, management_contact_zalo: null }))
      .toEqual({ management_contact_phone: null, management_contact_zalo: null })
  })

  it('explains an invalid number on the field that holds it', () => {
    const result = buildingManagementContactSchema.safeParse({ management_contact_phone: '12345', management_contact_zalo: null })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['management_contact_phone'])
    expect(result.error?.issues[0]?.message).toBe('Nhập số điện thoại Việt Nam gồm 10 chữ số, ví dụ 0901 234 567.')
  })

  it('rejects any other building field', () => {
    expect(buildingManagementContactSchema.safeParse({
      management_contact_phone: null,
      management_contact_zalo: null,
      name: 'Tòa khác',
    }).success).toBe(false)
  })
})
