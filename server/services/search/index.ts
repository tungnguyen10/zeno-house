import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { GlobalSearchGroup, GlobalSearchItem, GlobalSearchResponse } from '~/types/search'
import { SEARCH_CAPABILITY, SEARCH_ENTITY_TYPES, SEARCH_GROUP_LABELS, SEARCH_MIN_LENGTH, type SearchEntityType } from '~/utils/constants/search'
import {
  buildingSearchItem,
  contractSearchItem,
  invoiceSearchItem,
  roomSearchItem,
  tenantSearchItem,
} from '~/utils/mappers/search'
import { searchMorePath } from '~/utils/routes/context'
import type { GlobalSearchQuery } from '~/utils/validators/search'
import { BuildingVisibilityRepository } from '../../repositories/buildings/visibility'
import { SearchRepository } from '../../repositories/search'
import { getVisibleBuildingIds } from '../../utils/scope'
import { TenantService } from '../tenants'

export function normalizeSearchTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim()
}

export const GlobalSearchService = {
  async search(event: H3Event, user: AuthUser, input: GlobalSearchQuery): Promise<GlobalSearchResponse> {
    requireCapability(user, 'dashboard.read', 'Không có quyền tìm kiếm')
    const term = normalizeSearchTerm(input.q)
    const types = SEARCH_ENTITY_TYPES.filter(type => can(user, SEARCH_CAPABILITY[type]))
    if (term.length < SEARCH_MIN_LENGTH || types.length === 0) return { query: term, groups: [], partial: false }

    // Explicit ids only: the RPC treats null/empty as "nothing", so the admin's unscoped null becomes the visible list.
    const visible = await getVisibleBuildingIds(event, user)
    const buildingIds = visible ?? await BuildingVisibilityRepository.findVisibleIds(event)
    if (buildingIds.length === 0) return { query: term, groups: [], partial: false }
    const tenantScope = types.includes('tenant')
      ? await TenantService.searchScope(event, user)
      : { tenantIds: [], fullTenantIds: [] }

    const rows = await SearchRepository.searchCoreEntities(event, {
      term, types, buildingIds, tenantIds: tenantScope.tenantIds, fullTenantIds: tenantScope.fullTenantIds, limit: input.limit + 1,
    })
    const allowedTenants = new Set(tenantScope.tenantIds)
    const items: Record<SearchEntityType, GlobalSearchItem[]> = {
      building: rows.building.map(buildingSearchItem),
      room: rows.room.map(roomSearchItem),
      tenant: rows.tenant.filter(row => allowedTenants.has(row.id)).map(tenantSearchItem),
      contract: rows.contract.map(contractSearchItem),
      invoice: rows.invoice.map(invoiceSearchItem),
    }
    const groups = types.flatMap((type): GlobalSearchGroup[] => {
      const list = items[type]
      if (list.length === 0) return []
      const hasMore = list.length > input.limit
      return [{ type, label: SEARCH_GROUP_LABELS[type], items: list.slice(0, input.limit), hasMore, moreHref: hasMore ? searchMorePath(type, term) : null }]
    })
    return { query: term, groups, partial: false }
  },
}
