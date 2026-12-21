import { describe, expect, it } from 'vitest'
import { REDACTED, redactForLlm } from '../../../server/services/ai/redaction'

describe('redactForLlm', () => {
  it.each([
    ['0912345678'],
    ['+84 912 345 678'],
    ['079123456789'],
    ['a@b.vn'],
    ['1903 4567 8901 23'],
    ['https://x.supabase.co/storage/v1/object/sign/contracts/a.pdf?token=x'],
    ['https://example.com/file?token=x'],
    ['123456789'],
  ])('hides %s', (value) => {
    expect(redactForLlm(`Thông tin: ${value}.`)).toBe(`Thông tin: ${REDACTED}.`)
  })

  it('hides every match inside a sentence', () => {
    expect(redactForLlm('Gọi 0912345678 hoặc mail a@b.vn, CCCD 079123456789'))
      .toBe(`Gọi ${REDACTED} hoặc mail ${REDACTED}, CCCD ${REDACTED}`)
  })

  it.each([
    ['phòng 101'],
    ['tháng 12/2026'],
    ['9.500.000'],
    ['9.500.000 ₫ của 3 hóa đơn, 14/16 phòng'],
    ['Phòng 101 tháng 12/2026 còn nợ 9.500.000'],
  ])('keeps %s', (value) => {
    expect(redactForLlm(value)).toBe(value)
  })
})
