import { vi } from 'vitest'
import type { H3Event } from 'h3'
import { createFakeSupabase } from '../performance/fake-supabase'

// PR 05 Task 31: `dashboard_source_snapshot_v2` behind NUXT_DASHBOARD_SNAPSHOT_V2, falling back to v1.
const rpc = vi.hoisted(() => vi.fn())

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
  serverSupabaseClient: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
}))

const EMPTY = {
  buildings: [{ id: 'building-1', slug: 'one', name: 'One' }],
  rooms: [],
  tenant_count: 0,
  active_contract_count: 0,
  expiring_contract_count: 0,
  urgent_contract_count: 0,
  periods: [],
  invoices: [],
}

function setFlag(on: boolean) {
  vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: on, public: {} }))
}

async function loadRepository() {
  const { DashboardRepository } = await import('../../../server/repositories/dashboard')
  return DashboardRepository
}

function newEvent() {
  return { method: 'GET', context: {} } as unknown as H3Event
}

const names = () => rpc.mock.calls.map(call => call[0])

describe('dashboard snapshot version', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    rpc.mockResolvedValue({ data: EMPTY, error: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('calls v1 when the flag is off', async () => {
    setFlag(false)
    const repo = await loadRepository()
    await repo.getSummary(newEvent(), ['building-1'])
    expect(names()).toEqual(['dashboard_source_snapshot'])
  })

  it('calls v2 with the same arguments when the flag is on', async () => {
    setFlag(true)
    const repo = await loadRepository()
    await repo.getSummary(newEvent(), ['building-1'])
    expect(names()).toEqual(['dashboard_source_snapshot_v2'])
    const args = rpc.mock.calls[0]![1] as Record<string, unknown>
    expect(Object.keys(args).sort()).toEqual([
      'p_building_ids', 'p_current_month', 'p_current_year', 'p_expiring_soon', 'p_expiring_urgent', 'p_today',
    ])
    expect(args.p_building_ids).toEqual(['building-1'])
  })

  it.each(['PGRST202', '42883'])('falls back to v1 when v2 is missing (%s) and warns once per instance', async (code) => {
    setFlag(true)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockImplementation(async (name: string) => name === 'dashboard_source_snapshot_v2'
      ? { data: null, error: { code, message: 'function not found' } }
      : { data: EMPTY, error: null })
    const repo = await loadRepository()
    const first = await repo.getSummary(newEvent(), ['building-1'])
    const second = await repo.getSummary(newEvent(), ['building-1'])
    expect(first.summary.buildings.total).toBe(1)
    expect(second.summary.buildings.total).toBe(1)
    expect(names()).toEqual([
      'dashboard_source_snapshot_v2', 'dashboard_source_snapshot',
      'dashboard_source_snapshot_v2', 'dashboard_source_snapshot',
    ])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[dashboard] SNAPSHOT_V2_MISSING')
  })

  it('returns 500 on any other v2 error without calling v1', async () => {
    setFlag(true)
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } })
    const repo = await loadRepository()
    await expect(repo.getSummary(newEvent(), ['building-1'])).rejects.toMatchObject({ statusCode: 500 })
    expect(names()).toEqual(['dashboard_source_snapshot_v2'])
  })
})
