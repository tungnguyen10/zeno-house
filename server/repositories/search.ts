import type { H3Event } from 'h3'
import type { SearchEntityType } from '~/utils/constants/search'
import type { SearchRpcResult } from '~/utils/mappers/search'
import { db } from '../utils/db'

export interface SearchCoreEntitiesArgs {
  term: string
  types: SearchEntityType[]
  buildingIds: string[]
  tenantIds: string[]
  fullTenantIds: string[]
  limit: number
}

export const SearchRepository = {
  async searchCoreEntities(event: H3Event, args: SearchCoreEntitiesArgs): Promise<SearchRpcResult> {
    const { data, error } = await db(event).rpc('search_core_entities', {
      p_term: args.term,
      p_types: args.types,
      p_building_ids: args.buildingIds,
      p_tenant_ids: args.tenantIds,
      p_full_tenant_ids: args.fullTenantIds,
      p_limit: args.limit,
    })
    if (error) throwDbError(error, 'search.coreEntities')
    return data as unknown as SearchRpcResult
  },
}
