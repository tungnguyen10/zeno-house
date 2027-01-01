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
import type { AuthUser } from '~/types/auth'
import { createFakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'
import { deriveInvoiceListStatus } from '../../../server/services/billing/invoice-query'

// tests/setup.ts stubs visibility; the drill-down needs the real repository.
vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

const rpc = vi.hoisted(() => vi.fn())
const holder = vi.hoisted(() => ({ fake: null as unknown }))

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => holder.fake ?? { rpc, from: createFakeSupabase().from }),
  serverSupabaseClient: vi.fn(() => holder.fake ?? { rpc, from: createFakeSupabase().from }),
}))

type Snapshot = ReturnType<typeof toDashboardSnapshot>

async function summaryAt(instant: string, snapshot: Snapshot = toDashboardSnapshot()) {
  vi.setSystemTime(new Date(instant))
  rpc.mockResolvedValue({ data: snapshot, error: null })
  return runSummary()
}

/**
 * Flag NUXT_DASHBOARD_SNAPSHOT_V2 on: v2 answers with `v2`, v1 with `v1`, so the test proves which
 * RPC the repository called.
 */
async function summaryV2At(instant: string, currentYear: number) {
  vi.setSystemTime(new Date(instant))
  vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: true, public: {} }))
  const v1 = toDashboardSnapshot({ currentYear, rpc: 'v1' })
  const v2 = toDashboardSnapshot({ currentYear, rpc: 'v2' })
  rpc.mockImplementation(async (name: string) => ({ data: name === 'dashboard_source_snapshot_v2' ? v2 : v1, error: null }))
  return runSummary()
}

async function runSummary() {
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
    holder.fake = null
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: {} }))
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

  it('overdue alert points at the invoice period, not the current period', async () => {
    const summary = await summaryAt(BI_AS_OF_INSTANT)
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.period).toBe('2026-10')
  })

  // D2 (design §13.3) fixed by `dashboard_source_snapshot_v2` behind NUXT_DASHBOARD_SNAPSHOT_V2 (Task 31).
  it('December debt keeps its amount in January', async () => {
    const summary = await summaryV2At('2027-01-10T03:00:00.000Z', 2027)
    expect(rpc).toHaveBeenCalledWith('dashboard_source_snapshot_v2', expect.anything())
    const item = overdueItem(summary, propertyFixture.binhThanh.id)
    const counted = biFinanceFixture.invoices.filter(i =>
      i.building_id === propertyFixture.binhThanh.id
      && i.status !== 'void' && i.balance_amount > 0 && i.overdue_date < '2027-01-10')
    expect(item?.amount).toBe(sum(counted.map(i => i.balance_amount)))
    expect(item?.amount).toBe(5_000_000)
    expect(item?.count).toBe(2)
    expect(item?.period).toBe('2026-11')
    expect(item?.periodCount).toBe(2)
  })

  it('uses the Vietnam business day', async () => {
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

  it('partial overdue invoices appear in the drill-down', async () => {
    // January 2027 with the v2 snapshot, consistent with what the SQL returns in that month.
    const summary = await summaryV2At('2027-01-10T03:00:00.000Z', 2027)
    const { InvoiceQueryService } = await import('../../../server/services/billing/invoice-query')
    const fake = createFakeSupabase({
      tables: {
        user_building_assignments: [{ building_id: propertyFixture.vinhTan.id }],
        buildings: ops => applyPostgrestOps([{
          id: propertyFixture.vinhTan.id, slug: 'vinh-tan', code: 'VINH-TAN', name: 'Vĩnh Tân', address: 'Địa chỉ mẫu',
          description: null, status: 'active', is_hidden: false, is_qa: false, rooms: [{ count: 10 }],
        }], ops),
        building_services: [],
        invoice_browse_rows: ops => applyPostgrestOps(toInvoiceBrowseRows() as never, ops),
      },
    })
    holder.fake = fake
    const owner = { id: 'bi-owner', app_metadata: { role: 'owner' } } as unknown as AuthUser
    const event = { method: 'GET', context: {} } as unknown as H3Event
    const { data: rows, meta } = await InvoiceQueryService.list(event, owner, {
      status: ['overdue'], building_id: propertyFixture.vinhTan.slug, page: 1, page_size: 50,
    } as never)
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.count).toBe(2)
    expect(rows.map(r => r.id)).toContain('bi-inv-vinh-tan-102-202612')
    expect(overdueItem(summary, propertyFixture.vinhTan.id)?.count).toBe(meta.total)
    expect(meta.total).toBe(rows.length)
  })

  it('legacy snapshot drops previous-year debt', async () => {
    const summary = await summaryAt('2027-01-10T03:00:00.000Z', toDashboardSnapshot({ currentYear: 2027, rpc: 'v1' }))
    expect(overdueItem(summary, propertyFixture.binhThanh.id)).toBeUndefined()
  })

  it('keeps the December debt in January when the snapshot carries it (v2)', async () => {
    const summary = await summaryAt('2027-01-10T03:00:00.000Z', toDashboardSnapshot({ currentYear: 2027, rpc: 'v2' }))
    const item = overdueItem(summary, propertyFixture.binhThanh.id)
    expect(item?.amount).toBe(5_000_000)
  })

  it('does not count a past-due DRAFT invoice as overdue', async () => {
    const vt = propertyFixture.vinhTan
    const base = biFinanceFixture.invoices.find(i => i.building_id === vt.id && i.room_number === '102')!
    const draft: BiInvoice = {
      ...base,
      id: 'bi-inv-draft-extra',
      invoice_code: 'BI-DRAFT-EXTRA',
      status: 'draft',
      total_amount: 1_000_000,
      paid_amount: 0,
      balance_amount: 1_000_000,
      overdue_date: '2026-11-01',
      invoice_charges: [{ charge_type: 'rent', amount: 1_000_000 }],
    }
    const withDraft = await summaryAt(BI_AS_OF_INSTANT, toDashboardSnapshot({ extraInvoices: [draft] }))
    const baseline = await summaryAt(BI_AS_OF_INSTANT)
    expect(overdueItem(withDraft, vt.id)?.count).toBe(overdueItem(baseline, vt.id)?.count)
    expect(overdueItem(withDraft, vt.id)?.amount).toBe(overdueItem(baseline, vt.id)?.amount)
    expect(sum(withDraft.billingTrend.map(b => b.overdueAmount))).toBe(sum(baseline.billingTrend.map(b => b.overdueAmount)))
  })
})
