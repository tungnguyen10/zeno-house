import { describe, expect, it } from 'vitest'
import { contractEndNotice } from '../../app/utils/tenant-portal/contract-end'

describe('contractEndNotice', () => {
  it('counts calendar days left in Vietnam time and warns within 60 days', () => {
    expect(contractEndNotice('2026-12-31', '2026-11-30')).toEqual({ daysLeft: 31, label: 'Còn 31 ngày' })
    expect(contractEndNotice('2026-11-30', '2026-11-30')).toEqual({ daysLeft: 0, label: 'Kết thúc hôm nay' })
  })

  it('stays quiet when the end date is far away, past or missing', () => {
    expect(contractEndNotice('2027-06-30', '2026-11-30')).toBeNull()
    expect(contractEndNotice('2026-11-01', '2026-11-30')).toBeNull()
    expect(contractEndNotice(null, '2026-11-30')).toBeNull()
  })
})
