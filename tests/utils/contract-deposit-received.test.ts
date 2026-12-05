import { describe, expect, it } from 'vitest'
import { depositReceivedError, resolveDepositReceived } from '~/utils/contracts/deposit-received'

describe('resolveDepositReceived', () => {
  it('collects the full deposit for "thu đủ" and follows later deposit changes', () => {
    expect(resolveDepositReceived('full', '3000000', '')).toBe(3_000_000)
    expect(resolveDepositReceived('full', '5000000', '')).toBe(5_000_000)
  })

  it('returns 0 for "chưa thu"', () => {
    expect(resolveDepositReceived('none', '3000000', '')).toBe(0)
  })

  it('returns the typed amount for "một phần"', () => {
    expect(resolveDepositReceived('partial', '3000000', '1000000')).toBe(1_000_000)
    expect(resolveDepositReceived('partial', '3000000', '')).toBe(0)
  })

  it('is 0 whatever the choice when the deposit is 0', () => {
    for (const mode of ['full', 'partial', 'none'] as const) {
      expect(resolveDepositReceived(mode, '0', '500')).toBe(0)
      expect(resolveDepositReceived(mode, '', '500')).toBe(0)
    }
  })
})

describe('depositReceivedError', () => {
  it('only validates the partial choice', () => {
    expect(depositReceivedError('full', '3000000', '')).toBeUndefined()
    expect(depositReceivedError('none', '3000000', '')).toBeUndefined()
    expect(depositReceivedError('partial', '0', '')).toBeUndefined()
  })

  it('requires an amount above 0 and below the deposit', () => {
    expect(depositReceivedError('partial', '3000000', '')).toBe('Nhập số đã thu lớn hơn 0')
    expect(depositReceivedError('partial', '3000000', '0')).toBe('Nhập số đã thu lớn hơn 0')
    expect(depositReceivedError('partial', '3000000', '3000000')).toBe('Số đã thu phải nhỏ hơn tiền đặt cọc. Chọn Thu đủ nếu đã thu toàn bộ.')
    expect(depositReceivedError('partial', '3000000', '4000000')).toBe('Số đã thu phải nhỏ hơn tiền đặt cọc. Chọn Thu đủ nếu đã thu toàn bộ.')
    expect(depositReceivedError('partial', '3000000', '1000000')).toBeUndefined()
  })
})
