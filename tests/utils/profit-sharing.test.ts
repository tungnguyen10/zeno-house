import { describe, expect, it } from 'vitest'
import { hasCapability } from '../../app/utils/constants/permissions'
import { defaultRemainderIndex, formatBpPercent, percentToBp, splitDistributable } from '../../app/utils/profit-sharing/split'
import { profitDistributionCreateSchema, profitSharePlanSaveSchema } from '../../app/utils/validators/profit-sharing'
import { mapProfitAllocation } from '../../app/utils/mappers/profit-sharing'

const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const OP = 'eab7f3d0-57ec-47cc-a05a-9f6da429652a'
const lines = [
  { shareholderId: 'a', ratioBp: 3334, isRemainderRecipient: true },
  { shareholderId: 'b', ratioBp: 3333, isRemainderRecipient: false },
  { shareholderId: 'c', ratioBp: 3333, isRemainderRecipient: false },
]

describe('splitDistributable (mirrors public.profit_share_split)', () => {
  it('matches the SQL fixture worked example', () => {
    expect(splitDistributable(1_000_001, lines).map(line => line.amount)).toEqual([333_401, 333_300, 333_300])
  })

  it('always sums to the amount and gives the remainder to one line only', () => {
    const uneven = [
      { shareholderId: 'a', ratioBp: 1, isRemainderRecipient: false },
      { shareholderId: 'b', ratioBp: 6666, isRemainderRecipient: false },
      { shareholderId: 'c', ratioBp: 3333, isRemainderRecipient: true },
    ]
    for (const amount of [0, 1, 2, 7, 99, 10_000, 123_457, 999_999_999_999]) {
      const result = splitDistributable(amount, uneven)
      expect(result.reduce((sum, line) => sum + line.amount, 0)).toBe(amount)
      expect(result[0]!.amount).toBe(Math.floor(amount / 10_000))
    }
  })

  it('stays exact above 2^53 intermediate products', () => {
    expect(splitDistributable(999_999_999_999, [{ shareholderId: 'a', ratioBp: 9999, isRemainderRecipient: false }, { shareholderId: 'b', ratioBp: 1, isRemainderRecipient: true }]).map(line => line.amount))
      .toEqual([999_899_999_999, 100_000_000])
  })

  it('rejects negative or fractional amounts', () => {
    expect(() => splitDistributable(-1, lines)).toThrow(RangeError)
    expect(() => splitDistributable(1.5, lines)).toThrow(RangeError)
  })

  it('picks the largest ratio, first on ties, as the default remainder recipient', () => {
    expect(defaultRemainderIndex([{ ratioBp: 3333 }, { ratioBp: 3334 }, { ratioBp: 3333 }])).toBe(1)
    expect(defaultRemainderIndex([{ ratioBp: 5000 }, { ratioBp: 5000 }])).toBe(0)
  })

  it('converts percent text to basis points and back', () => {
    expect(percentToBp('33,33')).toBe(3333)
    expect(percentToBp('33.34')).toBe(3334)
    expect(percentToBp('100')).toBe(10000)
    expect(percentToBp('33.333')).toBeNull()
    expect(percentToBp('0')).toBeNull()
    expect(percentToBp('abc')).toBeNull()
    expect(formatBpPercent(3333)).toBe('33,33 %')
    expect(formatBpPercent(5000)).toBe('50 %')
  })
})

describe('profit sharing validators', () => {
  const plan = (overrides: Record<string, unknown> = {}) => ({
    building_id: B, effective_year: 2026, effective_month: 12, operation_id: OP,
    lines: [
      { display_name: 'Cổ đông A', ratio_bp: 6000, is_remainder_recipient: true },
      { display_name: 'Cổ đông B', ratio_bp: 4000, is_remainder_recipient: false },
    ],
    ...overrides,
  })

  it('accepts a 100 % plan with one remainder recipient', () => {
    expect(profitSharePlanSaveSchema.safeParse(plan()).success).toBe(true)
  })

  it.each([
    [{ lines: [{ display_name: 'A', ratio_bp: 9999, is_remainder_recipient: true }] }, 'Tổng tỷ lệ phải bằng 100%'],
    [{ lines: [{ display_name: 'A', ratio_bp: 5000, is_remainder_recipient: true }, { display_name: 'B', ratio_bp: 5000, is_remainder_recipient: true }] }, 'Chọn đúng một người nhận phần lẻ'],
    [{ lines: [{ display_name: 'A', ratio_bp: 5000, is_remainder_recipient: true }, { display_name: ' a ', ratio_bp: 5000, is_remainder_recipient: false }] }, 'Mỗi người chỉ xuất hiện một lần'],
    [{ lines: [{ ratio_bp: 10000, is_remainder_recipient: true }] }, 'Chọn người nhận hoặc nhập tên mới'],
  ])('rejects %j', (overrides, message) => {
    const result = profitSharePlanSaveSchema.safeParse(plan(overrides))
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain(message)
  })

  it('requires a positive whole-VND distribution with an operation id', () => {
    const base = { building_id: B, period_year: 2026, period_month: 11, shareholder_id: OP, operation_id: OP, amount: 1000, paid_date: '2026-12-05' }
    expect(profitDistributionCreateSchema.safeParse(base).success).toBe(true)
    expect(profitDistributionCreateSchema.safeParse({ ...base, amount: 0 }).success).toBe(false)
    expect(profitDistributionCreateSchema.safeParse({ ...base, amount: 10.5 }).success).toBe(false)
    expect(profitDistributionCreateSchema.safeParse({ ...base, operation_id: undefined }).success).toBe(false)
  })
})

describe('profit sharing capabilities and mappers', () => {
  it('grants read, plan editing and recording to owners, locking to admins only, nothing to managers', () => {
    const caps = ['profit-sharing.read', 'profit-sharing.manage', 'profit-sharing.record', 'profit-sharing.lock']
    expect(caps.map(c => hasCapability('admin', c))).toEqual([true, true, true, true])
    expect(caps.map(c => hasCapability('owner', c))).toEqual([true, true, true, false])
    expect(caps.map(c => hasCapability('manager', c))).toEqual([false, false, false, false])
    expect(caps.map(c => hasCapability('tenant', c))).toEqual([false, false, false, false])
  })

  it('maps numeric strings and shareholder names', () => {
    const allocation = mapProfitAllocation(
      { id: 'al-1', plan_id: 'p-1', profit_basis: '1100001', reserve_accrual: '100000', distributable: '1000001', report_closed_at: '2026-12-01T00:00:00Z', created_at: '2026-12-02T00:00:00Z', superseded_at: null, supersede_reason: null } as never,
      [{ shareholder_id: 'a', ratio_bp: 3334, amount: '333401', is_remainder_recipient: true }] as never,
      new Map([['a', 'Cổ đông A']]),
    )
    expect(allocation).toMatchObject({ distributable: 1_000_001, reserveAccrual: 100_000, lines: [{ displayName: 'Cổ đông A', amount: 333_401, isRemainderRecipient: true }] })
  })
})
