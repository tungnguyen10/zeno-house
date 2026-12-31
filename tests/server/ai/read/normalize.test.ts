import { normalizeText } from '../../../../server/services/ai/read/normalize'

describe('normalizeText', () => {
  it('lowercases, strips diacritics and collapses whitespace', () => {
    expect(normalizeText('  Vĩnh   TÂN ')).toBe('vinh tan')
  })

  it('maps đ/Đ to d', () => {
    expect(normalizeText('Đà')).toBe('da')
    expect(normalizeText('Thảo Điền')).toBe('thao dien')
  })

  it('turns punctuation into spaces', () => {
    expect(normalizeText('Còn mấy phòng trống?')).toBe('con may phong trong')
    expect(normalizeText('tháng 12/2026')).toBe('thang 12 2026')
  })
})
