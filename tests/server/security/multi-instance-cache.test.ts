import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { can as realCan } from '../../../server/utils/permissions'
import {
  B1, admin, assignments, managerB1, newEvent, resetAssignments,
} from '../../__fixtures__/security/actors'

/**
 * MM-G24. Characterizes how stale another instance can be after a write, and that a revoked
 * building assignment takes effect on the next request. One shared "database" (the hoisted
 * repository mocks) is read by several module graphs, each with its own in-process caches.
 */

const mocks = vi.hoisted(() => ({
  building: { findById: vi.fn(), findByIdentifier: vi.fn(), findAll: vi.fn() },
  assignment: { findBuildingIdsByUser: vi.fn(), findByUserAndBuilding: vi.fn() },
  visibility: { findHiddenIds: vi.fn(), findVisibleIds: vi.fn(), findQaIds: vi.fn() },
  dashboard: { getSummary: vi.fn() },
  report: { fetchSnapshot: vi.fn(), fetchFinanceSnapshot: vi.fn() },
  users: { getAuthAccount: vi.fn() },
}))

vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: mocks.building }))
vi.mock('../../../server/repositories/assignments', () => ({ AssignmentRepository: mocks.assignment }))
vi.mock('../../../server/repositories/buildings/visibility', () => ({ BuildingVisibilityRepository: mocks.visibility }))
vi.mock('../../../server/repositories/dashboard', () => ({ DashboardRepository: mocks.dashboard }))
vi.mock('../../../server/repositories/operations-report/report', () => ({ OperationsReportRepository: mocks.report }))
vi.mock('../../../server/repositories/users', () => ({ UserRepository: mocks.users }))

const T0 = new Date('2026-12-04T03:00:00Z')
const CLOSED_REPORT_TTL_MS = 300_000

/** Shared "database" state. */
const db = {
  dashboardTotal: 10,
  collected: 0,
  closureStatus: 'closed' as 'open' | 'closed',
  accounts: new Map<string, { role: string, deletedAt: string | null, bannedUntil: null }>(),
}

type Event = ReturnType<typeof newEvent>
interface Instance {
  dashboard: (user: typeof admin, dataScope?: 'real') => Promise<number>
  report: () => Promise<number>
  request: (userId: string, role: string) => Promise<'ok' | number>
  write: () => void
}

async function loadInstance(): Promise<Instance> {
  vi.resetModules()
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
  const { DashboardService } = await import('../../../server/services/dashboard')
  const { OperationsReportService } = await import('../../../server/services/operations-report/report')
  const namespace = (await import('../../../server/middleware/02.namespace')).default as unknown as (e: unknown) => unknown
  const version = await import('../../../server/utils/reporting-data-version')
  return {
    async dashboard(user) {
      const { data } = await DashboardService.getSummary(newEvent(), user, { data_scope: 'real' } as never)
      return (data as unknown as { marker: number }).marker
    },
    async report() {
      const report = await OperationsReportService.getReport(newEvent(), admin, {
        building_id: B1, period_year: 2026, period_month: 11, data_scope: 'real',
      } as never)
      return report.metrics.collectedCash
    },
    async request(userId, role) {
      const event: Event & { path: string } = Object.assign(newEvent(), {
        path: '/api/rooms',
        context: { user: { id: userId, app_metadata: { role } } },
      }) as never
      try {
        await namespace(event)
        return 'ok'
      }
      catch (error) {
        return (error as { statusCode?: number }).statusCode ?? 500
      }
    },
    // What a successful mutation does on the instance that served it.
    write: () => { version.bumpReportingDataVersion() },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  vi.stubGlobal('can', realCan)
  vi.clearAllMocks()
  resetAssignments()
  db.dashboardTotal = 10
  db.collected = 0
  db.closureStatus = 'closed'
  db.accounts.clear()

  mocks.assignment.findBuildingIdsByUser.mockImplementation(
    async (_e: unknown, userId: string) => assignments.get(userId) ?? [],
  )
  mocks.assignment.findByUserAndBuilding.mockResolvedValue(null)
  mocks.building.findById.mockResolvedValue({ id: B1, isQa: false })
  mocks.building.findByIdentifier.mockResolvedValue({ id: B1, isQa: false })
  mocks.visibility.findHiddenIds.mockResolvedValue([])
  mocks.visibility.findVisibleIds.mockResolvedValue([B1])
  mocks.visibility.findQaIds.mockResolvedValue([])
  mocks.dashboard.getSummary.mockImplementation(async (_e: unknown, buildingIds: string[] | null) => ({
    summary: { buildingBreakdown: [], marker: buildingIds?.length === 0 ? 0 : db.dashboardTotal },
    generatedAt: new Date().toISOString(),
  }))
  mocks.report.fetchSnapshot.mockImplementation(async () => ({
    billing: {
      periodStatus: 'open',
      invoices: [{ totalAmount: 100, collected: db.collected, balanceAmount: 100 - db.collected, charges: [] }],
    },
    fixedCosts: [],
    expenses: [],
    prepaidItems: [],
    otherIncomes: [],
    reserveTransactions: [],
    reserveRate: null,
    closure: { status: db.closureStatus },
  }))
  mocks.report.fetchFinanceSnapshot.mockResolvedValue(null)
  mocks.users.getAuthAccount.mockImplementation(async (_e: unknown, id: string) => db.accounts.get(id) ?? null)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('multi-instance cache bounds (MM-G24)', () => {
  it('dashboard on B serves the pre-write total for at most 20 s after a write on A', async () => {
    const a = await loadInstance()
    const b = await loadInstance()
    expect(await a.dashboard(admin)).toBe(10)
    expect(await b.dashboard(admin)).toBe(10)

    db.dashboardTotal = 11
    a.write()
    expect(await a.dashboard(admin)).toBe(11)

    vi.setSystemTime(T0.getTime() + 19_999)
    expect(await b.dashboard(admin)).toBe(10)
    vi.setSystemTime(T0.getTime() + 20_001)
    expect(await b.dashboard(admin)).toBe(11)
  })

  it('assignment revoke takes effect on B at the next request', async () => {
    const b = await loadInstance()
    expect(await b.dashboard(managerB1)).toBe(10)
    expect(mocks.dashboard.getSummary.mock.calls.at(-1)![1]).toEqual([B1])

    assignments.set(managerB1.id, [])

    expect(await b.dashboard(managerB1)).toBe(0)
    expect(mocks.dashboard.getSummary.mock.calls.at(-1)![1]).toEqual([])
  })

  it('a deleted account keeps passing on a warm instance for at most 15 s', async () => {
    const id = 'owner-to-delete'
    db.accounts.set(id, { role: 'owner', deletedAt: null, bannedUntil: null })
    const a = await loadInstance()
    const b = await loadInstance()
    expect(await b.request(id, 'owner')).toBe('ok')

    db.accounts.set(id, { role: 'owner', deletedAt: '2026-12-04T03:00:01Z', bannedUntil: null })

    vi.setSystemTime(T0.getTime() + 14_999)
    expect(await b.request(id, 'owner')).toBe('ok')
    // A cold instance has nothing cached and sees the deletion immediately.
    expect(await a.request(id, 'owner')).toBe(404)
    vi.setSystemTime(T0.getTime() + 15_001)
    expect(await b.request(id, 'owner')).toBe(404)
  })

  it('a closed operations report on B stays stale for up to CLOSED_REPORT_TTL_MS after a payment on A', async () => {
    const a = await loadInstance()
    const b = await loadInstance()
    expect(await a.report()).toBe(0)
    expect(await b.report()).toBe(0)

    db.collected = 40
    a.write()
    expect(await a.report()).toBe(40)

    vi.setSystemTime(T0.getTime() + CLOSED_REPORT_TTL_MS - 1)
    expect(await b.report()).toBe(0)
    vi.setSystemTime(T0.getTime() + CLOSED_REPORT_TTL_MS + 1)
    expect(await b.report()).toBe(40)
  })
})
