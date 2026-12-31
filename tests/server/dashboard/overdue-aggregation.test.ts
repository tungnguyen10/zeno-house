import { describe, expect, it, vi } from 'vitest'
import { aggregateOverdueByBuilding, businessClock } from '../../../server/repositories/dashboard'

type Inv = Parameters<typeof aggregateOverdueByBuilding>[0][number]

const inv = (period: string, status: string, balance: number, overdue = '2026-11-01'): Inv => ({
  billing_period_id: period,
  status,
  balance_amount: balance,
  overdue_date: overdue,
})

describe('aggregateOverdueByBuilding', () => {
  it('reports the oldest overdue period and the distinct period count', () => {
    const periodById = new Map([
      ['p10', { building_id: 'b1', period_year: 2026, period_month: 10 }],
      ['p11', { building_id: 'b1', period_year: 2026, period_month: 11 }],
    ])
    const result = aggregateOverdueByBuilding(
      [inv('p11', 'issued', 2_000_000), inv('p10', 'partial', 3_200_000), inv('p10', 'overdue', 100)],
      periodById,
      '2026-12-04',
    )
    expect(result.get('b1')).toMatchObject({ count: 3, amount: 5_200_100, oldestPeriod: '2026-10', periodCount: 2 })
  })

  it('ignores void, paid, draft, zero-balance and not-yet-due invoices', () => {
    const periodById = new Map([['p', { building_id: 'b1', period_year: 2026, period_month: 10 }]])
    const result = aggregateOverdueByBuilding(
      [inv('p', 'void', 5), inv('p', 'paid', 5), inv('p', 'draft', 5), inv('p', 'issued', 0), inv('p', 'issued', 5, '2026-12-04')],
      periodById,
      '2026-12-04',
    )
    expect(result.size).toBe(0)
  })

  it('visits each of 10,000 invoices across 50 buildings exactly once', () => {
    const periodById = new Map<string, { building_id: string, period_year: number, period_month: number }>()
    for (let b = 0; b < 50; b++) periodById.set(`p${b}`, { building_id: `b${b}`, period_year: 2026, period_month: 10 })
    const invoices = Array.from({ length: 10_000 }, (_, i) => inv(`p${i % 50}`, 'issued', 1))
    const get = vi.spyOn(periodById, 'get')
    const result = aggregateOverdueByBuilding(invoices, periodById, '2026-12-04')
    expect(get).toHaveBeenCalledTimes(10_000)
    expect(result.size).toBe(50)
    expect(result.get('b0')?.count).toBe(200)
  })
})

describe('businessClock', () => {
  it('rolls to the next Vietnam day and year', () => {
    expect(businessClock(new Date('2026-12-31T17:30:00Z'))).toMatchObject({
      today: '2027-01-01',
      year: 2027,
      month: 1,
      expiringUrgent: '2027-01-08',
      expiringSoon: '2027-01-31',
    })
  })
})
