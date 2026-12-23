import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { buildScaleFixture } from '../../__fixtures__/property/scale'
import { biFinanceFixture, toDashboardSnapshot, toInvoiceBrowseRows, BI_AS_OF_INSTANT, type BiInvoice } from '../../__fixtures__/property/finance'
import { createFakeSupabase, type FakeSupabase, type FakeSupabaseConfig } from './fake-supabase'
import { isOverdueInvoice } from '~/utils/billing/overdue'
import { QUERY_BUDGET } from './budgets'

const holder = vi.hoisted(() => ({ fake: null as unknown }))

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

// tests/setup.ts stubs visibility; use the real repository so its queries are counted.
vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

type SizeKey = 'BI' | 'S' | 'M' | 'L'
const SIZES: SizeKey[] = ['BI', 'S', 'M', 'L']

interface Dataset {
  snapshot: ReturnType<typeof toDashboardSnapshot>
  browseRows: unknown[]
  invoiceTotal: number
}

function dataset(size: SizeKey): Dataset {
  if (size === 'BI') {
    const today = BI_AS_OF_INSTANT.slice(0, 10)
    const browse = toInvoiceBrowseRows().filter(r =>
      isOverdueInvoice({ status: r.status, balance: r.balance_amount, overdueDate: r.overdue_date }, today))
    return { snapshot: toDashboardSnapshot(), browseRows: browse, invoiceTotal: browse.length }
  }
  const scale = buildScaleFixture(size)
  return { snapshot: scale.snapshot as never, browseRows: scale.browseRows.slice(0, 50), invoiceTotal: scale.counts.invoices }
}

const owner = { id: 'perf-owner', app_metadata: { role: 'owner' } } as unknown as AuthUser

function newEvent() {
  return { method: 'GET', context: {} } as unknown as H3Event & { context: { apiPerformance?: { dbRoundTrips: number } } }
}

function buildingRow(b: { id: string, slug: string, name: string }) {
  return {
    id: b.id, slug: b.slug, code: b.slug.toUpperCase(), name: b.name, address: 'Địa chỉ mẫu', description: null,
    status: 'active', is_hidden: false, rooms: [{ count: 10 }],
  }
}

function install(data: Dataset): FakeSupabase {
  const buildings = data.snapshot.buildings
  const config: FakeSupabaseConfig = {
    tables: {
      user_building_assignments: buildings.map(b => ({ building_id: b.id })),
      // Hidden/QA lookups filter on a flag; nothing is hidden or QA in these fixtures.
      buildings: ops => ops.some(op => op.method === 'eq' && (op.args[0] === 'is_hidden' && op.args[1] === true || op.args[0] === 'is_qa' && op.args[1] === true))
        ? []
        : buildings.map(buildingRow),
      building_services: [],
      rooms: data.snapshot.rooms.slice(0, 50),
      invoice_browse_rows: data.browseRows,
    },
    rpc: { dashboard_source_snapshot: data.snapshot, dashboard_source_snapshot_v2: data.snapshot },
    counts: { rooms: data.snapshot.rooms.length, invoice_browse_rows: data.invoiceTotal, buildings: buildings.length },
  }
  const fake = createFakeSupabase(config)
  holder.fake = fake
  return fake
}

async function measure(size: SizeKey, run: (event: ReturnType<typeof newEvent>, buildingId: string) => Promise<unknown>) {
  const data = dataset(size)
  const fake = install(data)
  const event = newEvent()
  await run(event, data.snapshot.buildings[0]!.id)
  return { trips: event.context.apiPerformance?.dbRoundTrips ?? 0, calls: fake.calls.length }
}

async function counts(run: (event: ReturnType<typeof newEvent>, buildingId: string) => Promise<unknown>) {
  const result = {} as Record<SizeKey, number>
  for (const size of SIZES) result[size] = (await measure(size, run)).trips
  return result
}

function setSnapshotV2(on: boolean) {
  vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: on, public: { propertySummaryV2: false } }))
}

type ScaleSnapshot = ReturnType<typeof buildScaleFixture>['snapshot']

/**
 * Projects the scale snapshot (every period) onto what each RPC returns for `currentYear`: v1 keeps the year's
 * periods and invoices; v2 also carries earlier periods with payable debt, with `invoice_charges: []`.
 */
function projectSnapshot(snapshot: ScaleSnapshot, version: 'v1' | 'v2', currentYear: number): ScaleSnapshot {
  const yearIds = new Set(snapshot.periods.filter(p => p.period_year === currentYear).map(p => p.id))
  const earlierIds = new Set(snapshot.periods.filter(p => p.period_year < currentYear).map(p => p.id))
  const carried = (i: ScaleSnapshot['invoices'][number]) => version === 'v2' && earlierIds.has(i.billing_period_id)
    && ['issued', 'partial', 'overdue'].includes(i.status) && Number(i.balance_amount) > 0
  const invoices = snapshot.invoices.filter(i => yearIds.has(i.billing_period_id) || carried(i))
  const carriedIds = new Set(invoices.filter(carried).map(i => i.billing_period_id))
  return {
    ...snapshot,
    periods: snapshot.periods.filter(p => yearIds.has(p.id) || carriedIds.has(p.id)),
    invoices: invoices.map(i => yearIds.has(i.billing_period_id) ? i : { ...i, invoice_charges: [] }),
  }
}

beforeEach(async () => {
  // Flags off, as in production by default.
  setSnapshotV2(false)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(BI_AS_OF_INSTANT))
  const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
  clearDashboardSummaryCache()
})

describe('query budgets', () => {
  it.each([false, true])('dashboard summary uses the same number of round-trips at every size (snapshot v2 %s)', async (v2) => {
    setSnapshotV2(v2)
    const { DashboardService, clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    const rpcNames = new Set<string>()
    const measured = await counts(async (event) => {
      clearDashboardSummaryCache()
      const result = await DashboardService.getSummary(event, owner, { data_scope: 'real' } as never)
      for (const call of (holder.fake as FakeSupabase).calls) if (call.kind === 'rpc') rpcNames.add(call.name)
      return result
    })
    expect([...rpcNames]).toEqual([v2 ? 'dashboard_source_snapshot_v2' : 'dashboard_source_snapshot'])
    for (const size of SIZES) {
      expect(measured[size], size).toBe(measured.BI)
      expect(measured[size], size).toBeLessThanOrEqual(QUERY_BUDGET['dashboard.summary'])
    }
  })

  it('dashboard summary costs the same round-trips with snapshot v2 on and off', async () => {
    const { DashboardService, clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    const run = async (event: ReturnType<typeof newEvent>) => {
      clearDashboardSummaryCache()
      return DashboardService.getSummary(event, owner, { data_scope: 'real' } as never)
    }
    setSnapshotV2(false)
    const off = await counts(run)
    setSnapshotV2(true)
    const on = await counts(run)
    expect(on).toEqual(off)
  })

  it('building detail uses the same number of round-trips at every size', async () => {
    const property = await import('../../../server/domains/property')
    const get = await counts((event, id) => property.getBuilding(event, owner, id))
    const summary = await counts((event, id) => property.getBuildingSummary(event, owner, { buildingIdentifier: id }))
    const rooms = await counts((event, id) => property.listRooms(event, owner, { buildingId: id, page: 1, limit: 50 } as never))
    for (const [key, measured] of [['buildings.get', get], ['buildings.summary', summary], ['rooms.listByBuilding', rooms]] as const) {
      expect(measured.L, key).toBe(measured.BI)
      expect(measured.L, key).toBeLessThanOrEqual(QUERY_BUDGET[key])
    }
  })

  it('building summary with the finance flag costs the finance budget at every size and 4 with it off', async () => {
    const property = await import('../../../server/domains/property')
    const run = (event: ReturnType<typeof newEvent>, id: string) => property.getBuildingSummary(event, owner, { buildingIdentifier: id })
    const off = await counts(run)
    for (const size of SIZES) expect(off[size], size).toBeLessThanOrEqual(QUERY_BUDGET['buildings.summary'])
    vi.stubGlobal('useRuntimeConfig', () => ({ buildingFinanceSummary: true, public: { propertySummaryV2: false } }))
    const biData = dataset('BI')
    install(biData)
    const loaded = await run(newEvent(), biData.snapshot.buildings[0]!.id) as { dataWarnings: unknown[], finance?: unknown }
    expect('finance' in loaded).toBe(true)
    expect(loaded.dataWarnings).not.toContainEqual({ code: 'FINANCE_UNAVAILABLE' })
    const on = await counts(run)
    for (const size of SIZES) {
      expect(on[size], size).toBe(on.BI)
      expect(on[size], size).toBeLessThanOrEqual(QUERY_BUDGET['buildings.summary.finance'])
      expect(on[size], size).toBe(off[size]! + 2)
    }
  })

  it('overdue invoice list uses the same number of round-trips at every size', async () => {
    const { InvoiceQueryService } = await import('../../../server/services/billing/invoice-query')
    const measured = await counts(event => InvoiceQueryService.list(event, owner, { status: ['overdue'], page: 1, page_size: 50 } as never))
    expect(measured.L).toBe(measured.BI)
    expect(measured.L).toBeLessThanOrEqual(QUERY_BUDGET['invoices.listOverdue'])
  })

  it('dashboard payload does not grow with invoice count', async () => {
    const { DashboardService, clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    async function payload(extra: BiInvoice[]) {
      const data = { ...dataset('BI'), snapshot: toDashboardSnapshot({ extraInvoices: extra }) }
      install(data)
      clearDashboardSummaryCache()
      const result = await DashboardService.getSummary(newEvent(), owner, { data_scope: 'real' } as never)
      return JSON.stringify(result.data).length
    }
    const base = await payload([])
    const extra = Array.from({ length: 9 }, (_, copy) => biFinanceFixture.invoices.map(i => ({ ...i, id: `${i.id}-x${copy}` }))).flat()
    const tenfold = await payload(extra)
    expect(tenfold).toBeLessThanOrEqual(base * 1.05)
  })

  it('records snapshot sizes for MM-G20 and MM-G17', () => {
    const bytes = (size: 'S' | 'M' | 'L') => Buffer.byteLength(JSON.stringify(buildScaleFixture(size).snapshot))
    const [s, m, l] = [bytes('S'), bytes('M'), bytes('L')]
    expect(s).toBeLessThan(m)
    expect(m).toBeLessThan(l)
    // eslint-disable-next-line no-console -- recorded for MM-G20 and MM-G17 (byte counts only)
    console.info(`[mm03-snapshot-bytes] S=${s} M=${m} L=${l}`)
  })

  it('records v1 and v2 snapshot sizes for MM-G20 (Task 35)', () => {
    const year = Number(BI_AS_OF_INSTANT.slice(0, 4))
    const sizes = (['S', 'M', 'L'] as const).map((size) => {
      const snapshot = buildScaleFixture(size).snapshot
      return {
        v1: Buffer.byteLength(JSON.stringify(projectSnapshot(snapshot, 'v1', year))),
        v2: Buffer.byteLength(JSON.stringify(projectSnapshot(snapshot, 'v2', year))),
      }
    })
    for (const { v1, v2 } of sizes) expect(v2).toBeGreaterThanOrEqual(v1)
    const [s, m, l] = sizes
    // eslint-disable-next-line no-console -- recorded for MM-G20 (byte counts only)
    console.info(`[mm05-snapshot-bytes] v1 S=${s!.v1} M=${m!.v1} L=${l!.v1} v2 S=${s!.v2} M=${m!.v2} L=${l!.v2}`)
  })
})
