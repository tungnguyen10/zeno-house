import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingRoomStats, DashboardSummary, DashboardSummaryMeta } from '~/types/dashboard'
import type { Occupancy } from '~/types/property'
import type { DataScope } from '~/utils/constants/data-scope'
import type { DashboardSummaryQuery } from '~/utils/validators/data-scope'
import { DashboardRepository, type DashboardRoomRow } from '../../repositories/dashboard'
import { computeOccupancy, propertySummaryV2Enabled } from '../../domains/property'
import { vietnamDateISO } from '../../utils/date'
import { roleOf } from '../../utils/roles'
import { getReportingDataVersion } from '../../utils/reporting-data-version'
import { getReportingScope } from '../../utils/scope'
import { TtlCache } from '../../utils/ttl-cache'

type DashboardResult = Awaited<ReturnType<typeof DashboardRepository.getSummary>>
interface DashboardCacheEntry {
  /** Exact resolved scope the result was computed for; checked on every hit. */
  scopeFingerprint: string
  result: DashboardResult
  /** Unknown room statuses were already reported for this entry; cache hits stay quiet. */
  unknownStatusWarned?: boolean
}
const dashboardCache = new TtlCache<DashboardCacheEntry>(250)
const DASHBOARD_CACHE_TTL_MS = 20_000

function toRoomStats(occupancy: Occupancy): BuildingRoomStats {
  return {
    total: occupancy.total,
    available: occupancy.available,
    occupied: occupancy.occupied,
    maintenance: occupancy.maintenance,
  }
}

/** Counts rooms with the shared Property rule (archived excluded). */
function occupancyRoomStats(rooms: DashboardRoomRow[]): {
  total: BuildingRoomStats
  byBuilding: Map<string, BuildingRoomStats>
  warnings: ReturnType<typeof computeOccupancy>['warnings']
} {
  const grouped = new Map<string, DashboardRoomRow[]>()
  for (const room of rooms) {
    const list = grouped.get(room.building_id)
    if (list) list.push(room)
    else grouped.set(room.building_id, [room])
  }
  const byBuilding = new Map<string, BuildingRoomStats>()
  for (const [buildingId, list] of grouped) {
    byBuilding.set(buildingId, toRoomStats(computeOccupancy(list).occupancy))
  }
  const all = computeOccupancy(rooms)
  return { total: toRoomStats(all.occupancy), byBuilding, warnings: all.warnings }
}

function emptyRoomStats(): BuildingRoomStats {
  return { total: 0, available: 0, occupied: 0, maintenance: 0 }
}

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
  // Same Vietnam business day the repository uses for `today` / expiring windows.
  const day = vietnamDateISO(input.now ?? new Date())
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
    const { summary, rooms, generatedAt } = entry.result
    // Flag read per request (not cached) so toggling it takes effect on the next call.
    // Rollback path is the flag: off keeps the repository's legacy counters. The Array.isArray
    // guard only tolerates legacy-shaped repository mocks in tests; the real repository always returns rooms.
    const occupancy = Array.isArray(rooms) && propertySummaryV2Enabled() ? occupancyRoomStats(rooms) : null
    if (occupancy && !entry.unknownStatusWarned) {
      entry.unknownStatusWarned = true
      for (const warning of occupancy.warnings) {
        console.warn('[property] UNKNOWN_ROOM_STATUS', { count: warning.count, statuses: warning.statuses })
      }
    }
    return {
      data: {
        ...summary,
        ...(occupancy ? { rooms: occupancy.total } : {}),
        buildingBreakdown: summary.buildingBreakdown.map(b => ({
          ...b,
          ...(occupancy ? { rooms: occupancy.byBuilding.get(b.id) ?? emptyRoomStats() } : {}),
          isQa: qaSet.has(b.id),
        })),
      },
      meta: { generatedAt, dataScope: query.data_scope, qaBuildingsAvailable: can(user, 'reporting.qa-scope') && scope.qaBuildingIds.length > 0 },
    }
  },
}

export function clearDashboardSummaryCache(): void {
  dashboardCache.clear()
}
