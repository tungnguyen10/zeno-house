import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { DataScope } from '~/utils/constants/data-scope'
import { AssignmentRepository } from '../repositories/assignments'
import { BuildingVisibilityRepository } from '../repositories/buildings/visibility'
import { getTenantIdForAuthUser } from '../repositories/tenant-portal/links'

export type ScopeMode = 'read' | 'write'

export async function resolveTenantId(event: H3Event, user: AuthUser): Promise<string> {
  const cache = event.context.__tenantScope ??= new Map()
  let lookup = cache.get(user.id)
  if (!lookup) {
    lookup = getTenantIdForAuthUser(event, user.id)
    cache.set(user.id, lookup)
  }
  const tenantId = await lookup
  if (!tenantId) throwNotFound('Không tìm thấy')
  return tenantId
}

export async function getAssignedBuildingIds(
  event: H3Event,
  user: AuthUser,
): Promise<string[] | null> {
  // Admin is global/unscoped. Owner and manager are scoped to their assignments;
  // a scoped user with no assignments resolves to an empty list (not global data).
  if (isAdmin(user)) return null

  if (event.context.__buildingScope !== undefined) {
    return event.context.__buildingScope
  }

  const ids = await AssignmentRepository.findBuildingIdsByUser(event, user.id)
  event.context.__buildingScope = ids
  return ids
}

async function getHiddenBuildingIds(event: H3Event): Promise<string[]> {
  if (event.context.__hiddenBuildingIds !== undefined) {
    return event.context.__hiddenBuildingIds
  }
  const ids = await BuildingVisibilityRepository.findHiddenIds(event)
  event.context.__hiddenBuildingIds = ids
  return ids
}

/**
 * Visibility-aware building scope for browsable lists and aggregates.
 *
 * Deliberately separate from `getAssignedBuildingIds`: permission scope decides
 * whether a record resolves at all, visibility only decides whether it shows up
 * in a collection. Keeping them apart is what lets a direct link to a record in
 * a hidden building keep working.
 */
export async function getVisibleBuildingIds(
  event: H3Event,
  user: AuthUser,
): Promise<string[] | null> {
  if (event.context.__visibleBuildingScope !== undefined) {
    return event.context.__visibleBuildingScope
  }

  const assigned = await getAssignedBuildingIds(event, user)
  const hidden = await getHiddenBuildingIds(event)

  let visible: string[] | null
  if (assigned === null) {
    // Admin stays unscoped while nothing is hidden, so the common case keeps
    // skipping the `in (...)` filter entirely.
    visible = hidden.length === 0 ? null : await BuildingVisibilityRepository.findVisibleIds(event)
  }
  else {
    const hiddenSet = new Set(hidden)
    visible = assigned.filter(id => !hiddenSet.has(id))
  }

  event.context.__visibleBuildingScope = visible
  return visible
}

/** Explicit ids of every building (visible, plus hidden when asked), for RPCs that read null as "nothing". */
export async function listUnscopedBuildingIds(
  event: H3Event,
  opts: { includeHidden?: boolean } = {},
): Promise<string[]> {
  const visible = await BuildingVisibilityRepository.findVisibleIds(event)
  if (!opts.includeHidden) return visible
  return [...visible, ...await BuildingVisibilityRepository.findHiddenIds(event)]
}

async function getQaBuildingIds(event: H3Event): Promise<string[]> {
  if (event.context.__qaBuildingIds !== undefined) return event.context.__qaBuildingIds
  const ids = await BuildingVisibilityRepository.findQaIds(event)
  event.context.__qaBuildingIds = ids
  return ids
}

/** QA and all scopes expose QA data, so only admins may request them. */
export function assertReportingScopeAllowed(user: AuthUser, dataScope: DataScope): void {
  if (dataScope === 'real') return
  if (!can(user, 'reporting.qa-scope')) throwForbidden('Chỉ quản trị viên được xem dữ liệu QA.')
}

export interface ReportingScope {
  /** Ids to aggregate; `null` = every building (only when no QA building must be excluded). */
  buildingIds: string[] | null
  dataScope: DataScope
  /** QA buildings inside the caller's visible scope, independent of `dataScope`. */
  qaBuildingIds: string[]
}

/**
 * Reporting scope (R-009): visibility scope narrowed by the QA flag. Never widens
 * `getVisibleBuildingIds`; `null` is returned only where it already meant "all".
 */
export async function getReportingScope(
  event: H3Event,
  user: AuthUser,
  dataScope: DataScope,
): Promise<ReportingScope> {
  assertReportingScopeAllowed(user, dataScope)
  const visible = await getVisibleBuildingIds(event, user)
  const qaIds = await getQaBuildingIds(event)
  const qaSet = new Set(qaIds)

  if (visible === null) {
    if (dataScope === 'all') return { buildingIds: null, dataScope, qaBuildingIds: qaIds }
    if (dataScope === 'qa') return { buildingIds: qaIds, dataScope, qaBuildingIds: qaIds }
    if (qaIds.length === 0) return { buildingIds: null, dataScope, qaBuildingIds: [] }
    const all = await BuildingVisibilityRepository.findVisibleIds(event)
    return { buildingIds: all.filter(id => !qaSet.has(id)), dataScope, qaBuildingIds: qaIds }
  }

  const qaInScope = visible.filter(id => qaSet.has(id))
  const buildingIds = dataScope === 'all'
    ? visible
    : dataScope === 'qa'
      ? qaInScope
      : visible.filter(id => !qaSet.has(id))
  return { buildingIds, dataScope, qaBuildingIds: qaInScope }
}

export async function assertBuildingScope(
  event: H3Event,
  user: AuthUser,
  buildingId: string,
  mode: ScopeMode,
): Promise<void> {
  const buildingIds = await getAssignedBuildingIds(event, user)
  if (buildingIds === null || buildingIds.includes(buildingId)) return

  if (mode === 'read') {
    throwNotFound('Không tìm thấy')
  }

  throwForbidden('Không có quyền thao tác với tòa nhà này')
}

export async function canDeleteMasterData(
  event: H3Event,
  user: AuthUser,
  buildingId: string,
): Promise<boolean> {
  if (isAdmin(user)) return true

  // Owners fully control master data in buildings within their scope. The
  // per-assignment `can_delete_master_data` flag is a manager-only grant.
  if (isOwner(user)) {
    const buildingIds = await getAssignedBuildingIds(event, user)
    return buildingIds === null || buildingIds.includes(buildingId)
  }

  if (!isManager(user)) return false

  const assignment = await AssignmentRepository.findByUserAndBuilding(event, user.id, buildingId)
  return assignment?.can_delete_master_data === true
}
