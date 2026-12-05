import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { BuildingVisibilityRepository } from '../../repositories/buildings/visibility'
import { SearchRepository, type ListMatchType } from '../../repositories/search'
import { getAssignedBuildingIds, getVisibleBuildingIds } from '../../utils/scope'

export const LIST_MATCH_CAP = 400

interface ListMatchOptions {
  includeHidden?: boolean
  sensitiveTenantIds?: string[]
}

/** Accent-insensitive ids for a list `q`; null = keep the legacy ilike filter (blank term or too many matches). */
export async function listMatchIds(
  event: H3Event,
  user: AuthUser,
  type: ListMatchType,
  rawTerm: string | undefined,
  opts: ListMatchOptions = {},
): Promise<string[] | null> {
  const term = (rawTerm ?? '').replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!term) return null

  // Explicit ids only: the RPC treats null/empty as "nothing", so the admin's unscoped null becomes a list.
  let buildingIds: string[]
  if (opts.includeHidden) {
    const assigned = await getAssignedBuildingIds(event, user)
    buildingIds = assigned ?? [
      ...await BuildingVisibilityRepository.findVisibleIds(event),
      ...await BuildingVisibilityRepository.findHiddenIds(event),
    ]
  }
  else {
    const visible = await getVisibleBuildingIds(event, user)
    buildingIds = visible ?? await BuildingVisibilityRepository.findVisibleIds(event)
  }
  // Tenants are not building-owned: a user without buildings can still see tenants they created.
  if (buildingIds.length === 0) return type === 'tenant' ? null : []

  const ids = await SearchRepository.matchIds(event, {
    type,
    term,
    buildingIds,
    sensitiveTenantIds: opts.sensitiveTenantIds ?? [],
    sensitiveAll: type === 'tenant' && user.app_metadata.role === 'admin',
  })
  return ids.length > LIST_MATCH_CAP ? null : ids
}
