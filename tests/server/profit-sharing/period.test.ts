import { describe, expect, it } from 'vitest'
import { buildProfitSharingPeriod } from '../../../server/services/profit-sharing/period'

const query = { building_id: 'b-1', period_year: 2026, period_month: 11 }
const plan = {
  id: 'p-1', effectiveYear: 2026, effectiveMonth: 1, note: null, createdAt: '',
  lines: [
    { shareholderId: 'a', displayName: 'A', ratioBp: 6000, isRemainderRecipient: true, position: 1 },
    { shareholderId: 'b', displayName: 'B', ratioBp: 4000, isRemainderRecipient: false, position: 2 },
  ],
}
const report = (overrides: Record<string, unknown> = {}) => ({
  metrics: { profitByRevenue: 10_000_001 },
  reserveFund: { monthlyAccrual: 0, monthlyAccrualEstimated: 1_000_000 },
  finance: { cashFlow: { net: 5_000_000 } },
  closure: { status: 'open', closedAt: null },
  ...overrides,
}) as never

describe('buildProfitSharingPeriod', () => {
  it('previews an open month with the estimated reserve and the split rule', () => {
    const view = buildProfitSharingPeriod({ query, report: report(), plan, allocations: [], distributions: [], shareholders: [], latestAllocatedPeriod: null })
    expect(view.preview).toMatchObject({ profitBasis: 10_000_001, reserveAccrual: 1_000_000, reserveAccrualIsEstimated: true, distributable: 9_000_001, cashNet: 5_000_000 })
    expect(view.preview!.lines.map(line => line.amount)).toEqual([5_400_001, 3_600_000])
    expect(view.allocation).toBeNull()
  })

  it('floors a loss at zero and has no preview without a plan', () => {
    expect(buildProfitSharingPeriod({ query, report: report({ metrics: { profitByRevenue: -5 } }), plan, allocations: [], distributions: [], shareholders: [], latestAllocatedPeriod: null }).preview!.distributable).toBe(0)
    expect(buildProfitSharingPeriod({ query, report: report(), plan: null, allocations: [], distributions: [], shareholders: [], latestAllocatedPeriod: null }).preview).toBeNull()
  })

  it('uses the applied accrual once closed and flags a report reopened or re-closed after the lock', () => {
    const allocation = {
      id: 'al-1', planId: 'p-1', profitBasis: 10_000_001, reserveAccrual: 900_000, distributable: 9_100_001,
      reportClosedAt: '2026-12-01T00:00:00.000000+00:00', createdAt: '', supersededAt: null, supersedeReason: null,
      lines: [{ shareholderId: 'a', displayName: 'A', ratioBp: 6000, amount: 5_460_001, isRemainderRecipient: true }],
    }
    const closedLater = report({ closure: { status: 'closed', closedAt: '2026-12-03T00:00:00Z' }, reserveFund: { monthlyAccrual: 900_000, monthlyAccrualEstimated: 0 } })
    const view = buildProfitSharingPeriod({
      query, report: closedLater, plan, allocations: [allocation, { ...allocation, id: 'old', supersededAt: '2026-12-02T00:00:00Z' }],
      distributions: [
        { id: 'd-1', shareholderId: 'a', displayName: 'A', amount: 460_001, paidDate: '2026-12-05', method: null, reference: null, note: null, createdAt: '', voidedAt: null, voidReason: null },
        { id: 'd-2', shareholderId: 'a', displayName: 'A', amount: 1_000, paidDate: '2026-12-05', method: null, reference: null, note: null, createdAt: '', voidedAt: '2026-12-06', voidReason: 'Nhập nhầm' },
      ],
      shareholders: [], latestAllocatedPeriod: null,
    })
    expect(view.preview!.reserveAccrualIsEstimated).toBe(false)
    expect(view.report.reopenedAfterAllocation).toBe(true)
    expect(view.allocation!.id).toBe('al-1')
    expect(view.history.map(item => item.id)).toEqual(['old'])
    expect(view.balances).toEqual([{ shareholderId: 'a', displayName: 'A', allocated: 5_460_001, distributed: 460_001, remaining: 5_000_000 }])
  })

  it('flags a refreshed reserve accrual even when the close time is unchanged', () => {
    const allocation = { id: 'al-1', planId: 'p-1', profitBasis: 0, reserveAccrual: 900_000, distributable: 0, reportClosedAt: '2026-12-01T00:00:00.000000+00:00', createdAt: '', supersededAt: null, supersedeReason: null, lines: [] }
    const closed = (monthlyAccrual: number) => report({ closure: { status: 'closed', closedAt: '2026-12-01T00:00:00Z' }, reserveFund: { monthlyAccrual, monthlyAccrualEstimated: 0 } })
    const build = (monthlyAccrual: number) => buildProfitSharingPeriod({ query, report: closed(monthlyAccrual), plan, allocations: [allocation], distributions: [], shareholders: [], latestAllocatedPeriod: null })
    expect(build(950_000).report.reopenedAfterAllocation).toBe(true)
    expect(build(900_000).report.reopenedAfterAllocation).toBe(false)
  })

  it('does not flag the same close instant written in another ISO format', () => {
    const view = buildProfitSharingPeriod({
      query, report: report({ closure: { status: 'closed', closedAt: '2026-12-01T00:00:00Z' } }), plan,
      allocations: [{ id: 'al-1', planId: 'p-1', profitBasis: 0, reserveAccrual: 0, distributable: 0, reportClosedAt: '2026-12-01T00:00:00.000000+00:00', createdAt: '', supersededAt: null, supersedeReason: null, lines: [] }],
      distributions: [], shareholders: [], latestAllocatedPeriod: null,
    })
    expect(view.report.reopenedAfterAllocation).toBe(false)
  })

  it('passes the latest allocated month of the building through', () => {
    const latest = { year: 2026, month: 12 }
    expect(buildProfitSharingPeriod({ query, report: report(), plan, allocations: [], distributions: [], shareholders: [], latestAllocatedPeriod: latest }).latestAllocatedPeriod).toEqual(latest)
  })
})
