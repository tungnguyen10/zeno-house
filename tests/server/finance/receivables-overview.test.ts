import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { can as realCan, requireCapability as realRequireCapability } from '../../../server/utils/permissions'
import { biFinanceFixture, BI_AS_OF_INSTANT, BI_FINANCE_EXPECTED, toInvoiceBrowseRows } from '../../__fixtures__/property/finance'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import { biReceivablesOverview } from '../../helpers/receivables-overview'
import { createFakeSupabase, type FakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

const holder = vi.hoisted(() => ({ fake: null as unknown, get: vi.fn(), scope: vi.fn() }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))
vi.mock('../../../server/services/buildings', () => ({ BuildingService: { get: holder.get, list: vi.fn() } }))
vi.mock('../../../server/utils/scope', () => ({ getReportingScope: holder.scope, getVisibleBuildingIds: vi.fn() }))

const KEYS = ['vinhTan', 'thaoDien', 'binhThanh'] as const
const IDS = KEYS.map(key => propertyFixture[key].id)
let event: H3Event
const userOf = (role: string) => ({ id: role, app_metadata: { role } }) as unknown as AuthUser
const owner = userOf('owner')

function paymentRows() {
  return biFinanceFixture.payments.map((p) => {
    const invoice = biFinanceFixture.invoices.find(i => i.id === p.invoice_id)!
    return {
      invoice_id: p.invoice_id, amount: p.amount, paid_at: p.paid_at, deleted_at: null,
      invoices: {
        status: invoice.status,
        billing_periods: { building_id: invoice.building_id, period_year: invoice.period_year, period_month: invoice.period_month },
      },
    }
  })
}

function install(options: { invoices?: unknown[], error?: boolean } = {}): FakeSupabase {
  const fake = createFakeSupabase({
    tables: {
      invoice_browse_rows: (ops) => {
        if (options.error) throw new Error('boom')
        return applyPostgrestOps((options.invoices ?? toInvoiceBrowseRows()) as never, ops) as never
      },
      invoice_payments: ops => applyPostgrestOps(paymentRows() as never, ops) as never,
    },
  })
  holder.fake = fake
  return fake
}

function setFlag(on: boolean) {
  vi.stubGlobal('useRuntimeConfig', () => ({ buildingFinanceSummary: on, public: {} }))
}

async function overview(user: AuthUser, input: { buildingIds: string[] | null, allOverdue?: boolean }) {
  return (await import('../../../server/domains/finance')).getReceivablesOverview(event, user, input)
}

beforeEach(() => {
  event = { method: 'GET', context: {} } as unknown as H3Event
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(BI_AS_OF_INSTANT))
  vi.stubGlobal('can', realCan)
  vi.stubGlobal('requireCapability', realRequireCapability)
  setFlag(true)
  install()
  holder.scope.mockResolvedValue({ buildingIds: IDS, dataScope: 'real', qaBuildingIds: [] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('getReceivablesOverview', () => {
  it('gives each building the figures of the single-building rule', async () => {
    const result = (await overview(owner, { buildingIds: IDS }))!
    expect(result.period).toBe('2026-12')
    expect(result.reconciles).toBe(true)
    for (const key of KEYS) {
      expect(result.buildings.find(b => b.buildingId === propertyFixture[key].id), key)
        .toMatchObject({ ...BI_FINANCE_EXPECTED[key], notOverdueCount: 1 })
    }
    const sum = (field: 'closingBalanceVnd' | 'overdueVnd') => result.buildings.reduce((total, b) => total + b[field], 0)
    expect(sum('closingBalanceVnd')).toBe(18_200_000)
    expect(sum('overdueVnd')).toBe(9_500_000)
  })

  it('lists unpaid invoices by due date and sends no tenant data', async () => {
    const result = (await overview(owner, { buildingIds: null }))!
    expect(result.items.map(i => `${i.roomNumber}:${i.overdue ? 'overdue' : 'open'}:${i.balanceVnd}`)).toEqual([
      '101:overdue:3200000', '103:overdue:3500000', '105:overdue:2800000',
      '102:open:3000000', '104:open:3500000', '106:open:2200000',
    ])
    expect(result.items.find(i => i.roomNumber === '102')).toMatchObject({ partial: true, period: '2026-12', dueDate: '2026-12-25' })
    expect(JSON.stringify(result)).not.toMatch(/tenant|Người thuê/i)
  })

  it('answers what the UI tests assume', async () => {
    const result = (await overview(owner, { buildingIds: IDS }))!
    const withoutSlugs = (o: typeof result) => o.items.map(i => ({ ...i, building: { id: i.building.id, name: i.building.name } }))
    const expected = biReceivablesOverview()
    expect(withoutSlugs(result)).toEqual(withoutSlugs(expected))
    expect({ ...result, items: [] , buildings: [] }).toEqual({ ...expected, items: [], buildings: [] })
    expect(result.buildings).toEqual(expect.arrayContaining(expected.buildings))
  })

  it('keeps an invoice inside its grace days out of the overdue group', async () => {
    const [row] = toInvoiceBrowseRows().filter(r => r.room_number === '101' && r.period_month === 10)
    install({ invoices: [{ ...row, due_date: '2026-12-17', overdue_date: '2026-12-22' }] })
    const result = (await overview(owner, { buildingIds: IDS }))!
    expect(result.items).toHaveLength(1)
    expect(result.items[0]!.overdue).toBe(false)
  })

  it('caps each group at 5 per building but counts every invoice', async () => {
    const [row] = toInvoiceBrowseRows().filter(r => r.room_number === '101' && r.period_month === 10)
    install({ invoices: Array.from({ length: 2_500 }, (_, i) => ({ ...row, id: `inv-${String(i).padStart(5, '0')}` })) })
    const capped = (await overview(owner, { buildingIds: IDS }))!
    // 2,500 rows span three pages: nothing is lost at the 1,000-row API limit.
    expect(capped.buildings[0]!.overdueCount).toBe(2_500)
    expect(capped.items).toHaveLength(5)
    const all = (await overview(owner, { buildingIds: IDS, allOverdue: true }))!
    expect(all.items).toHaveLength(2_500)
  })

  it('splits a large scope into chunks and reads nothing for an empty scope', async () => {
    const fake = install()
    await overview(owner, { buildingIds: [...IDS, ...Array.from({ length: 150 }, (_, i) => `other-${i}`)] })
    expect(fake.calls).toHaveLength(4)
    const empty = install()
    expect(await overview(owner, { buildingIds: [] })).toMatchObject({ buildings: [], items: [], reconciles: true })
    expect(empty.calls).toHaveLength(0)
  })

  it('returns null without a query when the flag is off', async () => {
    setFlag(false)
    const fake = install()
    expect(await overview(owner, { buildingIds: IDS })).toBeNull()
    expect(fake.calls).toHaveLength(0)
  })

  it('refuses a caller without billing.read', async () => {
    const fake = install()
    await expect(overview(userOf('tenant'), { buildingIds: IDS })).rejects.toMatchObject({ statusCode: 403 })
    expect(fake.calls).toHaveLength(0)
  })

  it('throws instead of answering 0 when a read or an amount is bad', async () => {
    install({ error: true })
    await expect(overview(owner, { buildingIds: IDS })).rejects.toBeTruthy()
    const [row] = toInvoiceBrowseRows()
    // The database client is kept per request.
    event = { method: 'GET', context: {} } as unknown as H3Event
    install({ invoices: [{ ...row, balance_amount: 1.5 }] })
    await expect(overview(owner, { buildingIds: IDS })).rejects.toMatchObject({ statusCode: 500 })
  })
})

describe('receivables callers', () => {
  it('Dashboard uses the reporting scope of the caller', async () => {
    holder.scope.mockResolvedValue({ buildingIds: [IDS[0]], dataScope: 'real', qaBuildingIds: [] })
    const { getDashboardReceivables } = await import('../../../server/services/dashboard/receivables')
    const manager = userOf('manager')
    const result = await getDashboardReceivables(event, manager, { data_scope: 'real' })
    expect(holder.scope).toHaveBeenCalledWith(event, manager, 'real')
    expect(result!.buildings.map(b => b.buildingId)).toEqual([IDS[0]])
    await expect(getDashboardReceivables(event, userOf('tenant'), { data_scope: 'real' })).rejects.toMatchObject({ statusCode: 403 })
  })

  it('the building screen resolves the building first, so out of scope stays 404', async () => {
    const { getBuildingReceivables } = await import('../../../server/domains/property')
    holder.get.mockResolvedValueOnce({ id: IDS[0] })
    const result = await getBuildingReceivables(event, owner, { buildingIdentifier: 'vinh-tan' })
    expect(result!.buildings.map(b => b.buildingId)).toEqual([IDS[0]])
    const fake = install()
    holder.get.mockRejectedValueOnce(Object.assign(new Error('x'), { statusCode: 404 }))
    await expect(getBuildingReceivables(event, owner, { buildingIdentifier: 'other' })).rejects.toMatchObject({ statusCode: 404 })
    expect(fake.calls).toHaveLength(0)
  })
})
