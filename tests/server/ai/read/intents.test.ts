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
  })
})
