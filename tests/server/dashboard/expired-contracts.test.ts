import { vi } from 'vitest'
import type { H3Event } from 'h3'
import { createFakeSupabase, type FakeChainOp } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

// A contract whose end_date has passed stays `active` until someone renews it or checks the room out.
const holder = vi.hoisted(() => ({ fake: null as unknown }))

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => holder.fake),
  serverSupabaseClient: vi.fn(() => holder.fake),
}))

const SNAPSHOT = {
  buildings: [{ id: 'b1', slug: 'toa-a', name: 'Tòa A' }, { id: 'b2', slug: 'toa-b', name: 'Tòa B' }],
  rooms: [],
  tenant_count: 0,
  active_contract_count: 6,
  expiring_contract_count: 1,
  urgent_contract_count: 1,
  periods: [],
  invoices: [],
}

type ContractRow = { id: string, building_id: string, status: string, end_date: string }

const CONTRACTS: ContractRow[] = [
  { id: 'c1', building_id: 'b1', status: 'active', end_date: '2026-12-31' },
  { id: 'c2', building_id: 'b1', status: 'active', end_date: '2026-10-15' },
  { id: 'c3', building_id: 'b1', status: 'active', end_date: '2027-01-01' },
  { id: 'c4', building_id: 'b1', status: 'renewed', end_date: '2026-12-31' },
  { id: 'c5', building_id: 'b1', status: 'terminated', end_date: '2026-12-31' },
  { id: 'c6', building_id: 'b2', status: 'active', end_date: '2026-12-31' },
  { id: 'c7', building_id: 'b2', status: 'active', end_date: '2027-12-31' },
  { id: 'c8', building_id: 'b3', status: 'active', end_date: '2026-12-31' },
]

function install(contracts: ContractRow[] = CONTRACTS) {
  const fake = createFakeSupabase({
    tables: { contracts: (ops: FakeChainOp[]) => applyPostgrestOps(contracts, ops) },
    rpc: { dashboard_source_snapshot: SNAPSHOT },
  })
  holder.fake = fake
  return fake
}

async function summaryFor(buildingIds: string[] | null) {
  const { DashboardRepository } = await import('../../../server/repositories/dashboard')
  const event = { method: 'GET', context: {} } as unknown as H3Event
  return (await DashboardRepository.getSummary(event, buildingIds)).summary
}

describe('expired contracts still marked active', () => {
  beforeEach(() => {
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: {} }))
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01/01/2027 00:30 in Vietnam, still 31/12/2026 in UTC.
    vi.setSystemTime(new Date('2026-12-31T17:30:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('raises one danger alert per building, with the oldest end month', async () => {
    install()
    const summary = await summaryFor(['b1', 'b2'])
    expect(summary.pendingOperations).toEqual([
      { type: 'expired_contracts', building: { id: 'b2', slug: 'toa-b', name: 'Tòa B' }, period: '2026-12', count: 1, severity: 'danger' },
      { type: 'expired_contracts', building: { id: 'b1', slug: 'toa-a', name: 'Tòa A' }, period: '2026-10', count: 2, severity: 'danger' },
    ])
    expect(summary.contracts.expired).toBe(3)
  })

  it('does not count a contract on its last day', async () => {
    vi.setSystemTime(new Date('2026-12-31T16:30:00.000Z'))
    install()
    const summary = await summaryFor(['b1', 'b2'])
    expect(summary.contracts.expired).toBe(1)
  })

  it('stays inside the authorized buildings', async () => {
    install()
    const summary = await summaryFor(['b2'])
    expect(summary.contracts.expired).toBe(1)
  })

  it('counts past the 1000-row page limit', async () => {
    install(Array.from({ length: 2300 }, (_, i) => ({ id: `c${i}`, building_id: 'b1', status: 'active', end_date: '2026-12-31' })))
    expect((await summaryFor(null)).contracts.expired).toBe(2300)
  })

  it('reports zero and no alert when nothing has expired', async () => {
    install([])
    const summary = await summaryFor(null)
    expect(summary.contracts.expired).toBe(0)
    expect(summary.pendingOperations).toEqual([])
  })
})
