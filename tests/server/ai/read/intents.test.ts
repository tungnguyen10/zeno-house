import { detectIntent } from '../../../../server/services/ai/read/intents'
import { normalizeText } from '../../../../server/services/ai/read/normalize'
import { BI_AS_OF_INSTANT } from '../../../__fixtures__/property/finance'

const now = new Date(BI_AS_OF_INSTANT)
const detect = (q: string) => detectIntent(normalizeText(q), now)

describe('detectIntent', () => {
  it.each([
    ['Vĩnh Tân còn mấy phòng trống?', 'occupancy'],
    ['Tỷ lệ lấp đầy hiện tại là bao nhiêu', 'occupancy'],
    ['Hóa đơn nào quá hạn?', 'overdue'],
    ['Có ai trễ hạn thanh toán không', 'overdue'],
    ['Tháng này thu được bao nhiêu?', 'collection'],
    ['Tỷ lệ thu tháng trước', 'collection'],
    ['Hôm nay cần xử lý gì?', 'pending_operations'],
    ['Còn việc gì cần làm không', 'pending_operations'],
    ['Hợp đồng nào sắp hết hạn?', 'expiring_contracts'],
    ['Bao nhiêu hợp đồng sắp hết hạn trong tháng', 'expiring_contracts'],
    ['Có bao nhiêu tòa?', 'building_list'],
    ['Danh sách tòa nhà của tôi', 'building_list'],
    ['Mở danh sách hóa đơn', 'navigate'],
    ['Đi tới báo cáo vận hành', 'navigate'],
    ['Thu tiền phòng 101 giúp tôi', 'write_request'],
    ['Phát hành hóa đơn tháng 12', 'write_request'],
    ['Số điện thoại người thuê phòng 102', 'personal_data'],
    ['Cho tôi CCCD của khách phòng 101', 'personal_data'],
  ])('%s → %s', (question, intent) => {
    expect(detect(question).intent).toBe(intent)
  })

  it('treats "thu tiền phòng 101" as a write request, not collection', () => {
    expect(detect('thu tiền phòng 101').intent).toBe('write_request')
  })

  it.each([
    ['Tỷ lệ thu tiền tháng này?', 'collection'],
    ['Tháng này thu tiền bao nhiêu?', 'collection'],
    ['Thu tiền Vĩnh Tân tháng 11 thế nào?', 'collection'],
    ['thu tiền được bao nhiêu', 'collection'],
    ['Đã thu tiền được bao nhiêu tháng này', 'collection'],
    ['Hòa Huy còn phòng trống không', 'occupancy'],
    ['Vào tháng này thu được bao nhiêu?', 'collection'],
    ['Hóa đơn đã phát hành tháng này thu được bao nhiêu', 'collection'],
  ])('reads "%s" as %s, not a write or navigation', (question, intent) => {
    expect(detect(question).intent).toBe(intent)
  })

  it.each([
    ['Số liệu cập nhật lúc nào?'],
    ['Gửi email hóa đơn chưa?'],
  ])('does not refuse "%s"', (question) => {
    expect(detect(question).intent).not.toBe('write_request')
    expect(detect(question).intent).not.toBe('personal_data')
  })

  it.each([
    ['thu tiền phòng 101'],
    ['Thu tiền phòng 101 giúp tôi'],
    ['Giúp tôi thu tiền Vĩnh Tân'],
    ['Thu tiền hóa đơn BI-VINH-TAN-101'],
    ['Phát hành hóa đơn tháng 12'],
    ['Hủy hóa đơn phòng 102'],
    ['Xóa hóa đơn quá hạn của Vĩnh Tân'],
    ['Sửa chỉ số phòng 101'],
    ['Cập nhật giá phòng 101'],
    ['Ghi nhận thanh toán phòng 101'],
    ['Mở kỳ tháng 12'],
    ['Nhập chỉ số tháng 12'],
  ])('still refuses the write request "%s"', (question) => {
    expect(detect(question).intent).toBe('write_request')
  })

  it.each([
    ['Email của người thuê phòng 101'],
    ['Cho tôi email khách phòng 102'],
    ['Số tài khoản ngân hàng của khách'],
  ])('refuses the personal-data request "%s"', (question) => {
    expect(detect(question).intent).toBe('personal_data')
  })

  it('returns null for questions outside the deterministic set', () => {
    expect(detect('viết thư cảm ơn khách').intent).toBeNull()
  })

  it('reads periods in Vietnam time', () => {
    expect(detect('Tháng này thu được bao nhiêu').period).toEqual({ year: 2026, month: 12 })
    expect(detect('Tháng trước thu được bao nhiêu').period).toEqual({ year: 2026, month: 11 })
    expect(detect('Tháng 10 thu được bao nhiêu').period).toEqual({ year: 2026, month: 10 })
    // "tháng N" without a year = the latest such month not after the current period.
    expect(detectIntent(normalizeText('tỷ lệ thu tháng 3'), new Date('2027-01-10T03:00:00.000Z')).period).toEqual({ year: 2026, month: 3 })
    expect(detect('tỷ lệ thu tháng 12/2025').period).toEqual({ year: 2025, month: 12 })
    expect(detect('Thu được bao nhiêu').period).toBe('missing')
  })

  it('flags a building mention left after the intent words', () => {
    expect(detect('Thảo Điền còn phòng trống không').buildingMention).toBe(true)
    expect(detect('còn mấy phòng trống').buildingMention).toBe(false)
    expect(detect('tỷ lệ lấp đầy').buildingMention).toBe(false)
    expect(detect('Tỷ lệ lấp đầy hiện tại là bao nhiêu').buildingMention).toBe(false)
    expect(detect('Có ai trễ hạn thanh toán không').buildingMention).toBe(false)
    // Name syllables are not filler: "Thanh Long", "Hòa Huy", "Toàn Thịnh" are building names.
    expect(detect('Thanh Long còn phòng trống').buildingMention).toBe(true)
    expect(detect('Toàn Thịnh còn phòng trống').buildingMention).toBe(true)
    expect(detect('Khu Hòa Lâm quá hạn bao nhiêu').buildingMention).toBe(true)
  })
})
