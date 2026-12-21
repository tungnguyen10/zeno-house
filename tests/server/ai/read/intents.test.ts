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
    ['Đã thu tiền anh Nam chưa'],
    ['Thu tiền có đủ không'],
    ['Thu tiền chi tiết tháng này'],
    ['Thu tiền ba tháng gần đây'],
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
    // R2: imperative/marking verbs win over the "đã …" state; a person after "thu tiền" is a target.
    ['Hãy đánh dấu đã thu tiền phòng 101'],
    ['Thu tiền anh Nam'],
    ['Xác nhận đã thu tiền chị Lan'],
    ['Đánh dấu phòng 101 đã thanh toán'],
  ])('still refuses the write request "%s"', (question) => {
    expect(detect(question).intent).toBe('write_request')
  })

  it.each([
    ['Email của người thuê phòng 101'],
    ['Cho tôi email khách phòng 102'],
    ['Số tài khoản ngân hàng của khách'],
    // R3
    ['Email anh Nam là gì'],
    ['Cho tôi email phòng 101'],
    ['Zalo của khách'],
    ['Sđt phòng 102'],
  ])('refuses the personal-data request "%s"', (question) => {
    expect(detect(question).intent).toBe('personal_data')
  })

  it.each([
    ['Cho tôi vào trang hóa đơn'],
    ['Giúp tôi mở danh sách hợp đồng'],
    ['Tôi muốn đi tới báo cáo vận hành'],
  ])('R4: "%s" navigates', (question) => {
    expect(detect(question).intent).toBe('navigate')
  })

  it('a read keyword wins over a navigation phrase', () => {
    expect(detect('Mở danh sách hóa đơn quá hạn').intent).toBe('overdue')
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

  it.each([
    // R1 (re-review 1): common whole-scope phrasings.
    'Hiện có bao nhiêu phòng đang trống?',
    'Hiện nay tỷ lệ lấp đầy là bao nhiêu',
    'Còn lại bao nhiêu phòng trống',
    'Còn mấy phòng trống nha',
    'Tổng cộng có bao nhiêu phòng trống',
    'Bên mình còn phòng trống không',
    'Khách nào nợ quá hạn',
    // More common phrasings.
    'còn mấy phòng trống',
    'tỷ lệ lấp đầy',
    'Tỷ lệ lấp đầy hiện tại là bao nhiêu',
    'Hóa đơn nào quá hạn?',
    'Tháng này thu được bao nhiêu?',
    'Hôm nay cần xử lý gì?',
    'Hợp đồng nào sắp hết hạn?',
    'Có bao nhiêu tòa?',
    'Tòa nào còn phòng trống?',
    'Tòa nhà nào lấp đầy nhất',
    'Ở đây còn phòng trống không',
    'Nhà mình còn mấy phòng trống',
    'Tại sao tỷ lệ thu thấp vậy',
    'Có ai trễ hạn thanh toán không',
    'Ở các tòa còn bao nhiêu phòng trống',
    'Tình hình thu tiền tháng trước ra sao',
    // A known or unknown name without a marker is not a "mention": the router matches known names itself.
    'Thanh Long còn phòng trống',
    'Thảo Điền còn phòng trống không',
    // R8: floors and rows are not building names.
    'phòng trống ở tầng 3',
    'Còn phòng trống ở lầu 2 không',
    'Dãy B ở dãy nào còn trống',
  ])('"%s" has no explicit building mention', (question) => {
    expect(detect(question).buildingMention).toBe(false)
  })

  it.each([
    'tòa Thanh Long còn phòng trống',
    'Tòa nhà Thanh Long còn phòng trống không',
    'Khu Hòa Lâm quá hạn bao nhiêu',
    'Ở Vĩnh Tân còn phòng trống không',
    'Tại Toàn Thịnh thu được bao nhiêu tháng này',
    'building Sunrise còn phòng trống',
  ])('"%s" names a building after a marker', (question) => {
    expect(detect(question).buildingMention).toBe(true)
  })

})
