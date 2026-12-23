import { beforeEach, describe, expect, it, vi } from 'vitest'
import { can as realCan } from '../../../server/utils/permissions'
import {
  B1, B2, BQ, admin, assignments, managerB1, managerB1B2, managerMoved, managerNone,
  newEvent, ownerB1, resetAssignments,
} from '../../__fixtures__/security/actors'

const mocks = vi.hoisted(() => ({
  building: { findByIdentifier: vi.fn(), findById: vi.fn(), findAll: vi.fn() },
  room: { findByIdentifier: vi.fn(), listByBuilding: vi.fn() },
  assignment: { findBuildingIdsByUser: vi.fn(), findByUserAndBuilding: vi.fn() },
  visibility: { findHiddenIds: vi.fn(), findVisibleIds: vi.fn(), findQaIds: vi.fn() },
  dashboard: { getSummary: vi.fn() },
  report: { fetchSnapshot: vi.fn(), fetchFinanceSnapshot: vi.fn() },
  cache: { get: vi.fn(), set: vi.fn() },
}))

vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: mocks.building }))
vi.mock('../../../server/repositories/rooms', () => ({ RoomRepository: mocks.room }))
vi.mock('../../../server/repositories/assignments', () => ({ AssignmentRepository: mocks.assignment }))
vi.mock('../../../server/repositories/buildings/visibility', () => ({ BuildingVisibilityRepository: mocks.visibility }))
vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: mocks.dashboard }))
vi.mock('../../../server/repositories/operations-report/report', () => ({ OperationsReportRepository: mocks.report }))
vi.mock('../../../server/repositories/list-match', () => ({ ListMatchRepository: { matchIds: vi.fn() } }))
vi.mock('../../../server/services/operations-report/cache', () => ({
  getCachedOperationsReport: mocks.cache.get,
  cacheOperationsReport: mocks.cache.set,
  invalidateOperationsReport: vi.fn(),
  operationsReportCacheKey: () => 'key',
}))

const buildings: Record<string, { id: string; isQa: boolean }> = {
  [B1]: { id: B1, isQa: false },
  [B2]: { id: B2, isQa: false },
  [BQ]: { id: BQ, isQa: true },
}

async function status(promise: Promise<unknown>): Promise<number | 'ok'> {
  try {
    await promise
    return 'ok'
  }
  catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', realCan)
  vi.stubGlobal('useRuntimeConfig', () => ({ buildingFinanceSummary: false, public: {} }))
  resetAssignments()
  mocks.assignment.findBuildingIdsByUser.mockImplementation(
    async (_event: unknown, userId: string) => assignments.get(userId) ?? [],
  )
  mocks.assignment.findByUserAndBuilding.mockResolvedValue(null)
  mocks.building.findByIdentifier.mockImplementation(async (_e: unknown, id: string) => buildings[id] ?? null)
  mocks.building.findById.mockImplementation(async (_e: unknown, id: string) => buildings[id] ?? null)
  mocks.building.findAll.mockResolvedValue({ items: [], total: 0 })
  mocks.room.listByBuilding.mockResolvedValue([])
  mocks.visibility.findHiddenIds.mockResolvedValue([])
  mocks.visibility.findVisibleIds.mockResolvedValue([B1, B2, BQ])
  mocks.visibility.findQaIds.mockResolvedValue([BQ])
  mocks.dashboard.getSummary.mockResolvedValue({
    summary: { buildingBreakdown: [] },
    generatedAt: '2026-12-04T00:00:00Z',
  })
  mocks.cache.get.mockReturnValue(null)
})

const listOpts = { page: 1, limit: 20 }

describe('R-019 actor matrix (service layer)', () => {
  it('managerB1 reads B1, gets 404 on B2, and lists only B1', async () => {
    const { BuildingService } = await import('../../../server/services/buildings')
    expect((await BuildingService.get(newEvent(), managerB1, B1)).id).toBe(B1)
    expect(await status(BuildingService.get(newEvent(), managerB1, B2))).toBe(404)

    await BuildingService.list(newEvent(), managerB1, listOpts)
    expect(mocks.building.findAll.mock.calls[0]![1].buildingIds).toEqual([B1])
  })

  it('managerB1 gets 404 on a B2 summary and never loads its rooms', async () => {
    const { getBuildingSummary } = await import('../../../server/domains/property')
    expect(await status(getBuildingSummary(newEvent(), managerB1, { buildingIdentifier: B2 }))).toBe(404)
    expect(mocks.room.listByBuilding).not.toHaveBeenCalled()
    expect(await status(getBuildingSummary(newEvent(), managerB1, { buildingIdentifier: B1 }))).toBe('ok')
  })

  it('managerB1 gets 404 on a room in B2', async () => {
    mocks.room.findByIdentifier.mockResolvedValue({ id: 'room-b2', buildingId: B2 })
    const { RoomService } = await import('../../../server/services/rooms')
    expect(await status(RoomService.get(newEvent(), managerB1, 'room-b2'))).toBe(404)
    mocks.room.findByIdentifier.mockResolvedValue({ id: 'room-b1', buildingId: B1 })
    expect(await status(RoomService.get(newEvent(), managerB1, 'room-b1'))).toBe('ok')
  })

  it('managerB1B2 reads both B1 and B2', async () => {
    const { BuildingService } = await import('../../../server/services/buildings')
    expect((await BuildingService.get(newEvent(), managerB1B2, B1)).id).toBe(B1)
    expect((await BuildingService.get(newEvent(), managerB1B2, B2)).id).toBe(B2)
  })

  it('managerNone resolves to an empty scope, never null', async () => {
    const { getAssignedBuildingIds } = await import('../../../server/utils/scope')
    expect(await getAssignedBuildingIds(newEvent(), managerNone)).toEqual([])

    const { DashboardService } = await import('../../../server/services/dashboard')
    const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    clearDashboardSummaryCache()
    await DashboardService.getSummary(newEvent(), managerNone, { data_scope: 'real' })
    expect(mocks.dashboard.getSummary).toHaveBeenCalledWith(expect.anything(), [])

    const { BuildingService } = await import('../../../server/services/buildings')
    expect(await status(BuildingService.get(newEvent(), managerNone, B1))).toBe(404)
  })

  it('managerMoved: the next request uses the new assignment on the same instance', async () => {
    const { BuildingService } = await import('../../../server/services/buildings')
    expect((await BuildingService.get(newEvent(), managerMoved, B1)).id).toBe(B1)

    assignments.set(managerMoved.id, [B2])

    expect(await status(BuildingService.get(newEvent(), managerMoved, B1))).toBe(404)
    expect((await BuildingService.get(newEvent(), managerMoved, B2)).id).toBe(B2)
  })

  it('ownerB1 cannot request the QA data scope on the dashboard', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    await expect(DashboardService.getSummary(newEvent(), ownerB1, { data_scope: 'qa' }))
      .rejects.toMatchObject({ statusCode: 403, message: 'Chỉ quản trị viên được xem dữ liệu QA.' })
    expect(mocks.dashboard.getSummary).not.toHaveBeenCalled()
  })

  it('admin on the default real scope excludes the QA building', async () => {
    const { DashboardService, clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    clearDashboardSummaryCache()
    await DashboardService.getSummary(newEvent(), admin, { data_scope: 'real' })
    const ids = mocks.dashboard.getSummary.mock.calls[0]![1] as string[]
    expect(ids).not.toContain(BQ)
    expect([...ids].sort()).toEqual([B1, B2].sort())
  })

  it('managerB1 gets 404 on a B2 operations report without touching the snapshot or cache', async () => {
    const { OperationsReportService } = await import('../../../server/services/operations-report/report')
    const query = { building_id: B2, period_year: 2026, period_month: 11, data_scope: 'real' } as never
    expect(await status(OperationsReportService.getReport(newEvent(), managerB1, query))).toBe(404)
    expect(mocks.report.fetchSnapshot).not.toHaveBeenCalled()
    expect(mocks.cache.get).not.toHaveBeenCalled()
  })
})
