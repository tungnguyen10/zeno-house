import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { propertyFixture, withArchived } from '../../__fixtures__/property/buildings'
import { createFakeSupabase } from '../performance/fake-supabase'

const rpc = vi.hoisted(() => vi.fn())
const buildingRepoMocks = vi.hoisted(() => ({ findByIdentifier: vi.fn() }))
const roomRepoMocks = vi.hoisted(() => ({ listByBuilding: vi.fn() }))
const assignmentRepoMocks = vi.hoisted(() => ({
  findBuildingIdsByUser: vi.fn(),
  findByUserAndBuilding: vi.fn(),
}))
const getReportingScope = vi.hoisted(() => vi.fn())

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
}))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: buildingRepoMocks }))
vi.mock('../../../server/repositories/rooms', () => ({ RoomRepository: roomRepoMocks }))
vi.mock('../../../server/repositories/assignments', () => ({ AssignmentRepository: assignmentRepoMocks }))
vi.mock('../../../server/utils/scope', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../server/utils/scope')>()),
  getReportingScope,
}))

const owner = { id: 'user-owner', sub: 'user-owner', app_metadata: { role: 'owner' } } as never
const real = { data_scope: 'real' as const }
const VINH_TAN = propertyFixture.vinhTan.id
const THAO_DIEN = propertyFixture.thaoDien.id
const vinhTanRooms = withArchived(propertyFixture.vinhTan.rooms, 2)

function snapshot(rooms: Array<{ id: string, building_id: string, status: string }>) {
  return {
    buildings: [
      { id: VINH_TAN, slug: 'vinh-tan', name: 'Vĩnh Tân' },
      { id: THAO_DIEN, slug: 'thao-dien', name: 'Thảo Điền' },
      { id: 'building-empty', slug: 'empty', name: 'Empty' },
    ],
    rooms,
    tenant_count: 0,
    active_contract_count: 0,
    expiring_contract_count: 0,
    urgent_contract_count: 0,
    periods: [],
    invoices: [],
  }
}

function setFlag(on: boolean) {
  vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'production', public: { propertySummaryV2: on } }))
}

function makeEvent() {
  return { method: 'GET', context: {} } as never
}

async function loadDashboard() {
  const mod = await import('../../../server/services/dashboard')
  mod.clearDashboardSummaryCache()
  return mod.DashboardService
}

function breakdownOf(data: { buildingBreakdown: Array<{ id: string, rooms: unknown }> }, id: string) {
  return data.buildingBreakdown.find(b => b.id === id)?.rooms
}

describe('Dashboard occupancy with propertySummaryV2', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', () => true)
    rpc.mockResolvedValue({ data: snapshot([...vinhTanRooms, ...propertyFixture.thaoDien.rooms]), error: null })
    getReportingScope.mockResolvedValue({ buildingIds: [VINH_TAN, THAO_DIEN, 'building-empty'], dataScope: 'real', qaBuildingIds: [] })
    buildingRepoMocks.findByIdentifier.mockResolvedValue({ id: VINH_TAN, isQa: false })
    roomRepoMocks.listByBuilding.mockResolvedValue(vinhTanRooms.filter(r => r.status !== 'archived'))
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue([VINH_TAN])
    assignmentRepoMocks.findByUserAndBuilding.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('flag on: excludes archived rooms with the shared rule and calls the RPC once', async () => {
    setFlag(true)
    const DashboardService = await loadDashboard()
    const { data } = await DashboardService.getSummary(makeEvent(), owner, real)

    expect(breakdownOf(data, VINH_TAN)).toEqual({ total: 16, occupied: 14, available: 1, maintenance: 1 })
    expect(breakdownOf(data, THAO_DIEN)).toEqual({ total: 12, occupied: 10, available: 2, maintenance: 0 })
    expect(breakdownOf(data, 'building-empty')).toEqual({ total: 0, occupied: 0, available: 0, maintenance: 0 })
    expect(data.rooms).toEqual({ total: 28, occupied: 24, available: 3, maintenance: 1 })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('flag off: keeps the legacy count that includes archived rooms', async () => {
    setFlag(false)
    const DashboardService = await loadDashboard()
    const { data } = await DashboardService.getSummary(makeEvent(), owner, real)

    expect(breakdownOf(data, VINH_TAN)).toEqual({ total: 18, occupied: 14, available: 1, maintenance: 1 })
    expect(data.rooms.total).toBe(30)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('reads the flag per request, even on a cache hit', async () => {
    setFlag(false)
    const DashboardService = await loadDashboard()
    const off = await DashboardService.getSummary(makeEvent(), owner, real)
    setFlag(true)
    const on = await DashboardService.getSummary(makeEvent(), owner, real)

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(off.data.rooms.total).toBe(30)
    expect(on.data.rooms.total).toBe(28)
  })

  it('parity: Dashboard (flag on) and getBuildingSummary agree on occupied and total', async () => {
    setFlag(true)
    const DashboardService = await loadDashboard()
    const { getBuildingSummary } = await import('../../../server/domains/property')
    const { data } = await DashboardService.getSummary(makeEvent(), owner, real)
    const summary = await getBuildingSummary(makeEvent(), owner, { buildingIdentifier: 'vinh-tan' })

    const dashboardRooms = breakdownOf(data, VINH_TAN) as { total: number, occupied: number }
    expect(summary.occupancy?.occupied).toBe(dashboardRooms.occupied)
    expect(summary.occupancy?.total).toBe(dashboardRooms.total)
  })

  it('warns once about unknown statuses without building ids or names', async () => {
    setFlag(true)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockResolvedValue({
      data: snapshot([
        ...vinhTanRooms,
        { id: 'w1', building_id: VINH_TAN, status: 'weird' },
        { id: 'w2', building_id: THAO_DIEN, status: 'odd' },
        { id: 'w3', building_id: THAO_DIEN, status: 'weird' },
      ]),
      error: null,
    })
    const DashboardService = await loadDashboard()
    const { data } = await DashboardService.getSummary(makeEvent(), owner, real)

    const calls = warn.mock.calls.filter(call => call[0] === '[property] UNKNOWN_ROOM_STATUS')
    expect(calls).toHaveLength(1)
    expect(calls[0]![1]).toEqual({ count: 3, statuses: ['odd', 'weird'] })
    expect(JSON.stringify(calls[0])).not.toContain('building-')
    expect(JSON.stringify(calls[0])).not.toContain('Vĩnh Tân')
    // Unknown statuses count toward total (as `other`) but not the three named buckets.
    expect(breakdownOf(data, VINH_TAN)).toEqual({ total: 17, occupied: 14, available: 1, maintenance: 1 })
  })

  it('does not repeat the unknown status warning on cache hits, and still warns when the flag turns on later', async () => {
    setFlag(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const unknownWarnings = () => warn.mock.calls.filter(call => call[0] === '[property] UNKNOWN_ROOM_STATUS').length
    rpc.mockResolvedValue({
      data: snapshot([...vinhTanRooms, { id: 'w1', building_id: VINH_TAN, status: 'weird' }]),
      error: null,
    })
    const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    const DashboardService = await loadDashboard()
    await DashboardService.getSummary(makeEvent(), owner, real)
    expect(unknownWarnings()).toBe(0)

    setFlag(true)
    await DashboardService.getSummary(makeEvent(), owner, real)
    await DashboardService.getSummary(makeEvent(), owner, real)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(unknownWarnings()).toBe(1)

    // A fresh load is a new cache entry, so a problem that persists is reported again.
    clearDashboardSummaryCache()
    await DashboardService.getSummary(makeEvent(), owner, real)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(unknownWarnings()).toBe(2)
  })
})
