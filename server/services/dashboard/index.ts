import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { DashboardSummary, DashboardSummaryMeta } from '~/types/dashboard'
import type { DataScope } from '~/utils/constants/data-scope'
import type { DashboardSummaryQuery } from '~/utils/validators/data-scope'
import { DashboardRepository } from '../../repositories/dashboard'
import { roleOf } from '../../utils/roles'
import { getReportingDataVersion } from '../../utils/reporting-data-version'
import { getReportingScope } from '../../utils/scope'
import { TtlCache } from '../../utils/ttl-cache'

type DashboardResult = Awaited<ReturnType<typeof DashboardRepository.getSummary>>
interface DashboardCacheEntry {
  /** Exact resolved scope the result was computed for; checked on every hit. */
  scopeFingerprint: string
  result: DashboardResult
}
const dashboardCache = new TtlCache<DashboardCacheEntry>(250)
const DASHBOARD_CACHE_TTL_MS = 20_000

export function dashboardScopeFingerprint(buildingIds: string[] | null): string {
  return buildingIds === null ? '*' : `[${[...buildingIds].sort().join(',')}]`
}

export function dashboardCacheKey(input: {
  buildingIds: string[] | null
  dataScope: DataScope
  role: string
  version: number
  now?: Date
}): string {
  // Same UTC day the repository uses for `today` / expiring windows.
  const day = (input.now ?? new Date()).toISOString().slice(0, 10)
  const scope = createHash('sha256').update(dashboardScopeFingerprint(input.buildingIds)).digest('hex')
  return ['dashboard', 'v2', day, input.dataScope, input.role, `v${input.version}`, scope].join(':')
}

export const DashboardService = {
  async getSummary(
    event: H3Event,
    user: AuthUser,
    query: DashboardSummaryQuery,
  ): Promise<{ data: DashboardSummary; meta: DashboardSummaryMeta }> {
    if (!can(user, 'dashboard.read')) throwForbidden('Không có quyền xem dashboard')
    // Read the version before loading so an overlapping write can only invalidate, never be masked.
    const version = getReportingDataVersion()
    const scope = await getReportingScope(event, user, query.data_scope)
    const fingerprint = dashboardScopeFingerprint(scope.buildingIds)
    const key = dashboardCacheKey({
      buildingIds: scope.buildingIds,
      dataScope: query.data_scope,
      role: roleOf(user) ?? 'none',
      version,
    })
    let entry = dashboardCache.get(key)
    if (!entry || entry.scopeFingerprint !== fingerprint) {
      entry = { scopeFingerprint: fingerprint, result: await DashboardRepository.getSummary(event, scope.buildingIds) }
      dashboardCache.set(key, entry, DASHBOARD_CACHE_TTL_MS)
    }
    const qaSet = new Set(scope.qaBuildingIds)
    const { summary, generatedAt } = entry.result
    return {
      data: {
        ...summary,
        buildingBreakdown: summary.buildingBreakdown.map(b => ({ ...b, isQa: qaSet.has(b.id) })),
      },
      meta: { generatedAt, dataScope: query.data_scope, qaBuildingsAvailable: can(user, 'reporting.qa-scope') && scope.qaBuildingIds.length > 0 },
    }
  },
}

export function clearDashboardSummaryCache(): void {
  dashboardCache.clear()
}
