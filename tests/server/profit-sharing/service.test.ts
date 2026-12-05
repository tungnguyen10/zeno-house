import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { can } from '../../../server/utils/permissions'

const m = vi.hoisted(() => ({
  assertBuildingScope: vi.fn(), findBuilding: vi.fn(), getReport: vi.fn(),
  repo: {
    listShareholders: vi.fn(), findEffectivePlan: vi.fn(), listAllocations: vi.fn(), listDistributions: vi.fn(), findLatestAllocatedPeriod: vi.fn(),
    findDistribution: vi.fn(), savePlan: vi.fn(), lockAllocation: vi.fn(), mutateDistribution: vi.fn(),
  },
}))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope: m.assertBuildingScope }))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: { findById: m.findBuilding } }))
vi.mock('../../../server/services/operations-report/report', () => ({ OperationsReportService: { getReport: m.getReport } }))
vi.mock('../../../server/repositories/profit-sharing', () => ({ ProfitSharingRepository: m.repo }))

const event = { context: {} } as never
const admin = { id: 'ad-1', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'm-1', app_metadata: { role: 'manager' } } as AuthUser
const B = '8a1efdab-74cc-4c82-b3cb-c56e37382ed3'
const OP = 'eab7f3d0-57ec-47cc-a05a-9f6da429652a'
const query = { building_id: B, period_year: 2026, period_month: 11 }
const closedReport = {
  metrics: { profitByRevenue: 1_100_000.6, issuedRevenue: 2_000_000, otherIncomeProfitTotal: 0, totalOperatingRevenue: 2_000_000, totalExpense: 899_999.4 },
  reserveFund: { effectiveRatePercent: 10, monthlyAccrual: 100_000, monthlyAccrualEstimated: 0 },
  finance: { cashFlow: { net: 900_000 } },
  closure: { status: 'closed', closedAt: '2026-12-01T00:00:00.123456+00:00' },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', can)
  m.findBuilding.mockResolvedValue({ id: B, isQa: false })
  m.assertBuildingScope.mockResolvedValue(undefined)
  m.getReport.mockResolvedValue(closedReport)
  for (const fn of Object.values(m.repo)) fn.mockResolvedValue(null)
  m.repo.listShareholders.mockResolvedValue([])
  m.repo.listAllocations.mockResolvedValue([])
  m.repo.listDistributions.mockResolvedValue([])
})

const load = async () => (await import('../../../server/services/profit-sharing')).ProfitSharingService

describe('ProfitSharingService', () => {
  it('rejects managers before any read', async () => {
    const service = await load()
    await expect(service.getPeriod(event, manager, query)).rejects.toMatchObject({ statusCode: 403 })
    expect(m.assertBuildingScope).not.toHaveBeenCalled()
    expect(m.getReport).not.toHaveBeenCalled()
  })

  it('checks building scope before reading profit data', async () => {
    m.assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    const service = await load()
    await expect(service.getPeriod(event, owner, query)).rejects.toMatchObject({ statusCode: 403 })
    for (const fn of Object.values(m.repo)) expect(fn).not.toHaveBeenCalled()
    expect(m.getReport).not.toHaveBeenCalled()
  })

  it('reads a QA building report with the QA data scope', async () => {
    m.findBuilding.mockResolvedValue({ id: B, isQa: true })
    const service = await load()
    await service.getPeriod(event, admin, query)
    expect(m.getReport).toHaveBeenCalledWith(event, admin, { ...query, data_scope: 'qa' })
  })

  it('returns the latest allocated month of the building with the period', async () => {
    m.repo.findLatestAllocatedPeriod.mockResolvedValue({ year: 2026, month: 12 })
    const service = await load()
    const view = await service.getPeriod(event, owner, query)
    expect(m.repo.findLatestAllocatedPeriod).toHaveBeenCalledWith(event, B)
    expect(view.latestAllocatedPeriod).toEqual({ year: 2026, month: 12 })
  })

  it('locks with the server-derived basis and the close instant it read', async () => {
    const service = await load()
    await service.lockAllocation(event, admin, { ...query, operation_id: OP, supersede_reason: undefined })
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, admin, B, 'write')
    expect(m.repo.lockAllocation).toHaveBeenCalledWith(event, admin.id, expect.objectContaining({
      building_id: B, period_year: 2026, period_month: 11, operation_id: OP,
      profit_basis: 1_100_001, expected_closed_at: '2026-12-01T00:00:00.123456+00:00',
      basis: expect.objectContaining({ profitByRevenue: 1_100_000.6, reserveRatePercent: 10, cashNet: 900_000 }),
    }))
  })

  it('refuses to lock an open report without calling the RPC', async () => {
    m.getReport.mockResolvedValue({ ...closedReport, closure: { status: 'open', closedAt: null } })
    const service = await load()
    await expect(service.lockAllocation(event, admin, { ...query, operation_id: OP })).rejects.toMatchObject({ statusCode: 409 })
    expect(m.repo.lockAllocation).not.toHaveBeenCalled()
  })

  it('lets owners save plans and record, but not lock (R9)', async () => {
    const service = await load()
    await expect(service.lockAllocation(event, owner, { ...query, operation_id: OP })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.repo.lockAllocation).not.toHaveBeenCalled()
    const plan = { building_id: B, effective_year: 2026, effective_month: 11, operation_id: OP, lines: [] } as never
    await service.savePlan(event, owner, plan)
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, owner, B, 'write')
    expect(m.repo.savePlan).toHaveBeenCalledWith(event, owner.id, plan)
    await expect(service.savePlan(event, manager, plan)).rejects.toMatchObject({ statusCode: 403 })
    const input = { ...query, shareholder_id: OP, operation_id: OP, amount: 1000, paid_date: '2026-12-05' }
    await service.recordDistribution(event, owner, input)
    await service.recordDistribution(event, owner, input)
    expect(m.repo.mutateDistribution.mock.calls[0]).toEqual(m.repo.mutateDistribution.mock.calls[1])
    expect(m.repo.mutateDistribution).toHaveBeenCalledWith(event, { p_action: 'create', p_distribution_id: null, p_payload: input, p_actor_id: owner.id })
  })

  it('voids only inside the caller scope', async () => {
    m.repo.findDistribution.mockResolvedValue({ id: 'd-1', buildingId: 'other' })
    m.assertBuildingScope.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }))
    const service = await load()
    await expect(service.voidDistribution(event, owner, 'd-1', { void_reason: 'Nhập nhầm' })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.assertBuildingScope).toHaveBeenCalledWith(event, owner, 'other', 'write')
    expect(m.repo.mutateDistribution).not.toHaveBeenCalled()
  })
})
