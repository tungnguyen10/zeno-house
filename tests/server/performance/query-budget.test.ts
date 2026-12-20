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
    rpc: { dashboard_source_snapshot: data.snapshot },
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

beforeEach(async () => {
  // Flag off, as in production by default.
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { propertySummaryV2: false } }))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(BI_AS_OF_INSTANT))
  const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
  clearDashboardSummaryCache()
})

describe('query budgets', () => {
  it('dashboard summary uses the same number of round-trips at every size', async () => {
    const { DashboardService, clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    const measured = await counts(async (event) => {
      clearDashboardSummaryCache()
      return DashboardService.getSummary(event, owner, { data_scope: 'real' } as never)
    })
    expect(measured.L).toBe(measured.BI)
    expect(measured.L).toBeLessThanOrEqual(QUERY_BUDGET['dashboard.summary'])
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
})
