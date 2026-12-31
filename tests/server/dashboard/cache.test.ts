import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSummary = vi.fn()
const getReportingScope = vi.fn()
const versionState = vi.hoisted(() => ({ value: 1 }))

vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: { getSummary } }))
vi.mock('../../../server/utils/scope', () => ({ getReportingScope }))
vi.mock('../../../server/utils/reporting-data-version', () => ({
  getReportingDataVersion: () => versionState.value,
}))

const admin = { id: 'admin', app_metadata: { role: 'admin' } } as never
const owner = { id: 'owner', app_metadata: { role: 'owner' } } as never
const manager = { id: 'manager', app_metadata: { role: 'manager' } } as never
const real = { data_scope: 'real' as const }

function scope(buildingIds: string[] | null, dataScope = 'real', qaBuildingIds: string[] = []) {
  return { buildingIds, dataScope, qaBuildingIds }
}

describe('DashboardService scope-safe cache', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    versionState.value = 1
    vi.stubGlobal('can', vi.fn(() => true))
    const { clearDashboardSummaryCache } = await import('../../../server/services/dashboard')
    clearDashboardSummaryCache()
    getSummary.mockImplementation(async (_event, ids) => ({
      summary: { scope: ids, buildingBreakdown: (ids ?? ['x']).map((id: string) => ({ id, slug: id, name: id, rooms: {} })) },
      generatedAt: '2026-12-04T00:00:00Z',
    }))
  })

  it('reuses a permuted identical scope and isolates a different one', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope
      .mockResolvedValueOnce(scope(['b', 'a']))
      .mockResolvedValueOnce(scope(['a', 'b']))
      .mockResolvedValueOnce(scope(['c']))
    await DashboardService.getSummary({} as never, owner, real)
    await DashboardService.getSummary({} as never, owner, real)
    const third = await DashboardService.getSummary({} as never, owner, real)
    expect(getSummary).toHaveBeenCalledTimes(2)
    expect((third.data as unknown as { scope: string[] }).scope).toEqual(['c'])
  })

  it('keys the cache on the Vietnam business day', async () => {
    const { dashboardCacheKey } = await import('../../../server/services/dashboard')
    const key = dashboardCacheKey({ buildingIds: ['a'], dataScope: 'real', role: 'owner', version: 1, now: new Date('2026-12-19T18:00:00Z') })
    expect(key).toContain(':2026-12-20:')
  })

  it('passes exactly the resolved ids to the repository', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValueOnce(scope(['a']))
    await DashboardService.getSummary({} as never, admin, real)
    expect(getSummary).toHaveBeenCalledWith(expect.anything(), ['a'])
  })

  it('isolates data scopes, roles and null vs empty scopes', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope
      .mockResolvedValueOnce(scope(null, 'real'))
      .mockResolvedValueOnce(scope(null, 'all'))
      .mockResolvedValueOnce(scope(['a']))
      .mockResolvedValueOnce(scope(['a']))
      .mockResolvedValueOnce(scope([], 'qa'))
    await DashboardService.getSummary({} as never, admin, real)
    await DashboardService.getSummary({} as never, admin, { data_scope: 'all' })
    await DashboardService.getSummary({} as never, owner, real)
    await DashboardService.getSummary({} as never, manager, real)
    await DashboardService.getSummary({} as never, admin, { data_scope: 'qa' })
    expect(getSummary).toHaveBeenCalledTimes(5)
  })

  it('recomputes after a data version bump', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValue(scope(['a']))
    await DashboardService.getSummary({} as never, owner, real)
    versionState.value = 2
    await DashboardService.getSummary({} as never, owner, real)
    expect(getSummary).toHaveBeenCalledTimes(2)
  })

  it('marks QA buildings and reports scope metadata without mutating the cache', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    getReportingScope.mockResolvedValue(scope(['a', 'q'], 'all', ['q']))
    const first = await DashboardService.getSummary({} as never, owner, { data_scope: 'all' })
    expect(first.data.buildingBreakdown.map(b => [b.id, b.isQa])).toEqual([['a', false], ['q', true]])
    expect(first.meta).toMatchObject({ dataScope: 'all', qaBuildingsAvailable: true })
    getReportingScope.mockResolvedValue(scope(['a', 'q'], 'all', []))
    const second = await DashboardService.getSummary({} as never, owner, { data_scope: 'all' })
    expect(second.data.buildingBreakdown.every(b => b.isQa === false)).toBe(true)
  })

  it('builds keys that differ by day, version, role, scope and ids', async () => {
    const { dashboardCacheKey } = await import('../../../server/services/dashboard')
    const now = new Date('2026-12-04T10:00:00Z')
    const base = { buildingIds: ['a'], dataScope: 'real' as const, role: 'owner', version: 1, now }
    const key = dashboardCacheKey(base)
    for (const variant of [
      { ...base, now: new Date('2026-12-05T00:00:00Z') },
      { ...base, version: 2 },
      { ...base, role: 'manager' },
      { ...base, dataScope: 'all' as const },
      { ...base, buildingIds: ['b'] },
      { ...base, buildingIds: null },
      { ...base, buildingIds: [] },
    ]) expect(dashboardCacheKey(variant)).not.toBe(key)
  })
})
