import { vi } from 'vitest'
import type { H3Event } from 'h3'
import {
  BI_AS_OF_INSTANT,
  BI_02_TARGET,
  toDashboardSnapshot,
  toInvoiceBrowseRows,
} from '../../__fixtures__/property/finance'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import type { AuthUser } from '~/types/auth'
import { invoiceListQuerySchema } from '~/utils/validators/invoices'
import { pendingOperationPath } from '~/utils/routes/operational'
import { createFakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

// tests/setup.ts stubs visibility; the drill-down needs the real repository.
vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

const rpc = vi.hoisted(() => vi.fn())
const holder = vi.hoisted(() => ({ fake: null as unknown }))

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => holder.fake ?? { rpc, from: createFakeSupabase().from }),
  serverSupabaseClient: vi.fn(() => holder.fake ?? { rpc, from: createFakeSupabase().from }),
}))

const BUILDING_ROWS = (['vinhTan', 'thaoDien', 'binhThanh'] as const).map(key => ({
  id: propertyFixture[key].id,
  slug: propertyFixture[key].id.replace('building-', ''),
  code: propertyFixture[key].id.replace('building-', '').toUpperCase(),
  name: propertyFixture[key].name,
  address: 'Địa chỉ mẫu',
  description: null,
  status: 'active',
  is_hidden: false,
  is_qa: false,
  rooms: [{ count: 10 }],
}))

/** The client drops `period_year=all` before calling the API (see useInvoiceList). */
function apiQueryFromUrl(url: string) {
  const params = new URL(url, 'https://zeno.test').searchParams
  const raw: Record<string, string | string[]> = {}
  for (const key of new Set(params.keys())) {
    if (key === 'period_year' && params.get(key) === 'all') continue
    const values = params.getAll(key)
    raw[key] = values.length > 1 ? values : values[0]!
  }
  return invoiceListQuerySchema.parse(raw)
}

async function listByUrl(url: string) {
  const { InvoiceQueryService } = await import('../../../server/services/billing/invoice-query')
  holder.fake = createFakeSupabase({
    tables: {
      user_building_assignments: BUILDING_ROWS.map(b => ({ building_id: b.id })),
      // Fixture ids are not UUIDs, so the repository looks them up by slug; production ids are UUIDs.
      buildings: ops => applyPostgrestOps(BUILDING_ROWS as never, ops.map(op =>
        op.method === 'eq' && op.args[0] === 'slug' ? { ...op, args: ['id', op.args[1]] } : op)),
      building_services: [],
      invoice_browse_rows: ops => applyPostgrestOps(toInvoiceBrowseRows() as never, ops),
    },
  })
  const owner = { id: 'bi-owner', app_metadata: { role: 'owner' } } as unknown as AuthUser
  const event = { method: 'GET', context: {} } as unknown as H3Event
  return InvoiceQueryService.list(event, owner, apiQueryFromUrl(url))
}

describe('BI-02 overdue alert drill-down', () => {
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
    vi.setSystemTime(new Date(BI_AS_OF_INSTANT))
    rpc.mockResolvedValue({ data: toDashboardSnapshot(), error: null })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function overdueItems() {
    const { DashboardRepository } = await import('../../../server/repositories/dashboard')
    const event = { method: 'GET', context: {} } as unknown as H3Event
    const { summary } = await DashboardRepository.getSummary(event, null)
    return summary.pendingOperations.filter(op => op.type === 'overdue_invoices')
  }

  it('every overdue alert opens exactly the rows it counted', async () => {
    const items = await overdueItems()
    expect(items).toHaveLength(3)
    for (const item of items) {
      const { data, meta } = await listByUrl(pendingOperationPath(item))
      expect(meta.total).toBe(item.count)
      expect(data.reduce((total, row) => total + row.balance_amount, 0)).toBe(item.amount)
    }
  })

  it('Vĩnh Tân opens room 101, period 10/2026, 3.200.000 ₫', async () => {
    const item = (await overdueItems()).find(op => op.building.id === propertyFixture.vinhTan.id)!
    const { data } = await listByUrl(pendingOperationPath(item))
    expect(data).toHaveLength(1)
    expect(data[0]).toMatchObject({
      room_number: BI_02_TARGET.roomNumber,
      period_year: 2026,
      period_month: 10,
      balance_amount: BI_02_TARGET.balanceVnd,
    })
  })

  it('the unscoped all-years URL lists exactly 3 rows worth 9.500.000 ₫', async () => {
    const { data, meta } = await listByUrl('/dashboard/invoices?status=overdue&period_year=all')
    expect(data).toHaveLength(3)
    expect(meta.total).toBe(3)
    expect(data.reduce((total, row) => total + row.balance_amount, 0)).toBe(9_500_000)
  })
})
