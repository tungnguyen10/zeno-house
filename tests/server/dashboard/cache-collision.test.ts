import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSummary = vi.fn()
const getReportingScope = vi.fn()

vi.mock('node:crypto', () => {
  const createHash = () => ({ update: () => ({ digest: () => 'collision' }) })
  return { createHash, default: { createHash } }
})
vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: { getSummary } }))
vi.mock('../../../server/utils/scope', () => ({ getReportingScope }))
vi.mock('../../../server/utils/reporting-data-version', () => ({ getReportingDataVersion: () => 1 }))

describe('DashboardService cache under a forced key collision', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', vi.fn(() => true))
    getSummary.mockImplementation(async (_event, ids) => ({
      summary: { scope: ids, buildingBreakdown: [] }, generatedAt: '2026-12-04T00:00:00Z',
    }))
  })

  it('never returns another scope’s totals', async () => {
    const { DashboardService } = await import('../../../server/services/dashboard')
    const owner = { id: 'o', app_metadata: { role: 'owner' } } as never
    getReportingScope
      .mockResolvedValueOnce({ buildingIds: ['tenant-a-building'], dataScope: 'real', qaBuildingIds: [] })
      .mockResolvedValueOnce({ buildingIds: ['tenant-b-building'], dataScope: 'real', qaBuildingIds: [] })
    await DashboardService.getSummary({} as never, owner, { data_scope: 'real' })
    const second = await DashboardService.getSummary({} as never, owner, { data_scope: 'real' })
    expect((second.data as unknown as { scope: string[] }).scope).toEqual(['tenant-b-building'])
    expect(getSummary).toHaveBeenCalledTimes(2)
  })
})
