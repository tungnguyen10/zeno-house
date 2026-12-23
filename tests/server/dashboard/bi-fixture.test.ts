import { vi } from 'vitest'
import type { H3Event } from 'h3'
import {
  BI_AS_OF_INSTANT,
  BI_CANONICAL,
  biFinanceFixture,
  toDashboardSnapshot,
  toInvoiceBrowseRows,
  type BiInvoice,
} from '../../__fixtures__/property/finance'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import { deriveInvoiceListStatus } from '../../../server/services/billing/invoice-query'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc })),
}))

type Snapshot = ReturnType<typeof toDashboardSnapshot>

async function summaryAt(instant: string, snapshot: Snapshot = toDashboardSnapshot()) {
  vi.setSystemTime(new Date(instant))
  rpc.mockResolvedValue({ data: snapshot, error: null })
  const { DashboardRepository } = await import('../../../server/repositories/dashboard')
  const event = { method: 'GET', context: {} } as unknown as H3Event
  return (await DashboardRepository.getSummary(event, null)).summary
}

function overdueItem(summary: Awaited<ReturnType<typeof summaryAt>>, buildingId: string) {
  return summary.pendingOperations.find(op => op.type === 'overdue_invoices' && op.building.id === buildingId)
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('Dashboard BI fixture characterization', () => {
  const originalTz = process.env.TZ

  beforeAll(() => {
    process.env.TZ = 'UTC'
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports the canonical issued and paid totals', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(summary.revenueBreakdown.totalIssued).toBe(142_700_000)
    expect(summary.revenueBreakdown.totalPaid).toBe(124_500_000)
    expect(BI_CANONICAL.issuedVnd).toBe(142_700_000)
  })

  it('reports canonical outstanding and overdue totals on the trend', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(sum(summary.billingTrend.map(b => b.outstandingAmount))).toBe(18_200_000)
    expect(sum(summary.billingTrend.map(b => b.overdueAmount))).toBe(9_500_000)
  })

  it('lists one overdue invoice per building with the canonical amounts', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    const expected = [
      [propertyFixture.vinhTan.id, 3_200_000],
      [propertyFixture.thaoDien.id, 3_500_000],
      [propertyFixture.binhThanh.id, 2_800_000],
    ] as const
    for (const [buildingId, amount] of expected) {
      const item = overdueItem(summary, buildingId)
      expect(item?.count).toBe(1)
      expect(item?.amount).toBe(amount)
    }
  })

  it('excludes the void invoice from every total', async () => {
    const voidInvoice = biFinanceFixture.invoices.find(i => i.status === 'void')!
    expect(voidInvoice.total_amount).toBe(3_800_000)
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(summary.revenueBreakdown.totalIssued).toBe(142_700_000)
    expect(sum(summary.billingTrend.map(b => b.invoiceTotal))).toBe(142_700_000)
  })

  it('counts rooms with the property summary flag off', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(summary.rooms.total).toBe(48)
    expect(summary.rooms.occupied).toBe(42)
  })

  // PR 05 lật test này (design §13.3 D1)
  it.fails('overdue alert points at the invoice period, not the current period', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.period).toBe('2026-10')
  })

  // PR 05 lật test này (design §13.3 D2)
  it.fails('December debt keeps its amount in January', async () => {
    const summary = await summaryAt('2027-01-10T03:00:00.000Z')
    const item = overdueItem(summary, propertyFixture.binhThanh.id)
    const counted = biFinanceFixture.invoices.filter(i =>
      i.building_id === propertyFixture.binhThanh.id
      && i.status !== 'void' && i.balance_amount > 0 && i.overdue_date < '2027-01-10')
    expect(counted.length).toBeGreaterThan(0)
    expect(item?.amount).toBe(sum(counted.map(i => i.balance_amount)))
    expect(item?.amount).not.toBe(0)
  })

  // PR 05 lật test này (design §13.3 D3)
  it.fails('uses the Vietnam business day', async () => {
    const vt = propertyFixture.vinhTan
    const base = biFinanceFixture.invoices.find(i => i.building_id === vt.id && i.room_number === '102')!
    const extra: BiInvoice = {
      ...base,
      id: 'bi-inv-d3-extra',
      invoice_code: 'BI-D3-EXTRA',
      status: 'issued',
      total_amount: 1_000_000,
      paid_amount: 0,
      balance_amount: 1_000_000,
      due_date: '2026-12-19',
      overdue_date: '2026-12-19',
      invoice_charges: [{ charge_type: 'rent', amount: 1_000_000 }],
    }
    const instant = '2026-12-19T18:00:00.000Z'
    const row = toInvoiceBrowseRows().find(r => r.id === base.id)!
    expect(deriveInvoiceListStatus({ ...row, status: 'issued', overdue_date: '2026-12-19', balance_amount: 1_000_000 }, '2026-12-20')).toBe('overdue')
    const withExtra = await summaryAt(instant, toDashboardSnapshot({ extraInvoices: [extra] }))
    const baseline = await summaryAt(instant)
    expect(overdueItem(withExtra, vt.id)?.count).toBe((overdueItem(baseline, vt.id)?.count ?? 0) + 1)
  })

  // PR 05 lật test này (design §13.3 D4)
  it.fails('partial overdue invoices appear in the drill-down', async () => {
    const summary = await summaryAt('2027-01-10T03:00:00.000Z')
    const rows = toInvoiceBrowseRows({ status: 'overdue', today: '2027-01-10' })
      .filter(r => r.building_id === propertyFixture.vinhTan.id)
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.count).toBe(2)
    expect(rows.map(r => r.id)).toContain('bi-inv-vinh-tan-102-202612')
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.count).toBe(rows.length)
  })
})
