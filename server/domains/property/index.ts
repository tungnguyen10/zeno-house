import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { ReceivablesOverview } from '~/types/finance'
import type {
  BuildingRef,
  BuildingRefMatch,
  BuildingRefPage,
  BuildingRefResolution,
  BuildingRefScope,
  BuildingSummary,
} from '~/types/property'
import { buildingRefPageSchema } from '~/utils/validators/buildings'
import { BuildingService } from '../../services/buildings'
import { RoomService } from '../../services/rooms'
import { RoomRepository } from '../../repositories/rooms'
import { BuildingRefRepository, type BuildingRefRange } from '../../repositories/buildings/refs'
import { vietnamDateISO } from '../../utils/date'
import { getReportingScope, getVisibleBuildingIds } from '../../utils/scope'
import { getBuildingFinance, getReceivablesOverview } from '../finance'
import { computeOccupancy } from './rules'

export { computeOccupancy, sumOccupancy } from './rules'
export { propertySummaryV2Enabled } from './flags'

export const listBuildings = BuildingService.list
export const getBuilding = BuildingService.get
export const listRooms = RoomService.list
export const getRoom = RoomService.get

export async function getBuildingSummary(
  event: H3Event,
  user: AuthUser,
  /** `includeRooms`: also return the rooms, for the floor map of the building screen. */
  input: { buildingIdentifier: string, includeRooms?: boolean },
): Promise<BuildingSummary> {
  // Building lookup first: checks buildings.read and scope, so out-of-scope callers get 404.
  const building = await BuildingService.get(event, user, input.buildingIdentifier)
  requireCapability(user, 'rooms.read', 'Không có quyền xem phòng')

  const rooms = await RoomRepository.listByBuilding(event, building.id)
  const computed = rooms.length > 0 ? computeOccupancy(rooms) : null

  const { finance, warnings: financeWarnings } = await getBuildingFinance(event, user, { buildingId: building.id })

  return {
    buildingId: building.id,
    asOf: new Date().toISOString(),
    dataScope: building.isQa ? 'qa' : 'real',
    period: vietnamDateISO().slice(0, 7),
    occupancy: computed?.occupancy ?? null,
    dataWarnings: [...(computed?.warnings ?? []), ...financeWarnings],
    ...(finance !== undefined ? { finance } : {}),
    ...(input.includeRooms ? { rooms } : {}),
  }
}

/** Receivables of one building with every overdue invoice, so the room map can mark the rooms. */
export async function getBuildingReceivables(
  event: H3Event,
  user: AuthUser,
  input: { buildingIdentifier: string },
): Promise<ReceivablesOverview | null> {
  // Building lookup first: checks buildings.read and scope, so out-of-scope callers get 404.
  const building = await BuildingService.get(event, user, input.buildingIdentifier)
  return getReceivablesOverview(event, user, { buildingIds: [building.id], allOverdue: true })
}

/** Name resolution reads the whole scope in pages of this size (MM-G23: never cut at 100). */
const ALL_REFS_PAGE_SIZE = 1000

/** `visible` = browse scope (planners, QA included); a DataScope = the Dashboard reporting scope. */
async function scopedBuildingIds(event: H3Event, user: AuthUser, scope: BuildingRefScope): Promise<string[] | null> {
  if (scope === 'visible') return getVisibleBuildingIds(event, user)
  return (await getReportingScope(event, user, scope)).buildingIds
}

async function listPage<T>(
  event: H3Event,
  user: AuthUser,
  input: { scope: BuildingRefScope, page: number, pageSize: number },
  read: (ids: string[] | null, range: BuildingRefRange) => Promise<{ rows: T[], total: number }>,
): Promise<{ items: T[], total: number, page: number, pageSize: number, hasMore: boolean }> {
  requireCapability(user, 'buildings.read', 'Không có quyền xem danh sách tòa nhà')
  const parsed = buildingRefPageSchema.safeParse(input)
  if (!parsed.success) throwValidationError('Tham số phân trang tòa nhà không hợp lệ', parsed.error.flatten())
  const { scope, page, pageSize } = parsed.data
  const ids = await scopedBuildingIds(event, user, scope)
  const from = (page - 1) * pageSize
  const { rows, total } = await read(ids, { from, to: from + pageSize - 1 })
  return { items: rows, total, page, pageSize, hasMore: from + rows.length < total }
}

/** One page of building refs in scope with a separate exact total (MM-G23). */
export function listBuildingRefs(
  event: H3Event,
  user: AuthUser,
  input: { scope: BuildingRefScope, page: number, pageSize: number },
): Promise<BuildingRefPage> {
  return listPage(event, user, input, (ids, range) => BuildingRefRepository.listRefs(event, ids, range))
}

/**
 * Same page with `address` and `updatedAt`, for the MM-05B planners that use the building as a
 * resource version. Not for answers: prefer `listBuildingRefs`.
 */
export function listBuildingRefMatches(
  event: H3Event,
  user: AuthUser,
  input: { scope: BuildingRefScope, page: number, pageSize: number },
): Promise<{ items: BuildingRefMatch[], total: number, page: number, pageSize: number, hasMore: boolean }> {
  return listPage(event, user, input, (ids, range) => BuildingRefRepository.listMatches(event, ids, range))
}

/**
 * Every building ref in scope, read 1,000 rows at a time until a short page. The total is not trusted as a stop:
 * when the count is missing the repository falls back to the page length, which would cut the list at 1,000.
 */
export async function listAllBuildingRefs(
  event: H3Event,
  user: AuthUser,
  input: { scope: BuildingRefScope },
): Promise<BuildingRef[]> {
  requireCapability(user, 'buildings.read', 'Không có quyền xem danh sách tòa nhà')
  const ids = await scopedBuildingIds(event, user, input.scope)
  const refs: BuildingRef[] = []
  for (let from = 0; ; from += ALL_REFS_PAGE_SIZE) {
    const { rows } = await BuildingRefRepository.listRefs(event, ids, { from, to: from + ALL_REFS_PAGE_SIZE - 1 })
    refs.push(...rows)
    if (rows.length < ALL_REFS_PAGE_SIZE) return refs
  }
}

/**
 * uuid → slug → exact name inside the scope. Out of scope and missing look the same (`not_found`),
 * so a manager cannot learn that a building exists.
 */
export async function resolveBuildingRef(
  event: H3Event,
  user: AuthUser,
  input: { reference: string, scope: BuildingRefScope },
): Promise<BuildingRefResolution> {
  requireCapability(user, 'buildings.read', 'Không có quyền xem tòa nhà')
  const ids = await scopedBuildingIds(event, user, input.scope)
  const matches = await BuildingRefRepository.resolve(event, input.reference, ids)
  if (matches.length === 0) return { status: 'not_found' }
  if (matches.length > 1) return { status: 'ambiguous', candidates: matches }
  return { status: 'resolved', building: matches[0]! }
}
