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

export type ListMatchType = 'building' | 'room' | 'tenant' | 'contract_tenant' | 'contract_room' | 'invoice_tenant'

export interface ListMatchIdsArgs {
  type: ListMatchType
  term: string
  buildingIds: string[]
  sensitiveTenantIds: string[]
  sensitiveAll: boolean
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

  async matchIds(event: H3Event, args: ListMatchIdsArgs): Promise<string[]> {
    const { data, error } = await db(event).rpc('search_match_ids', {
      p_type: args.type,
      p_term: args.term,
      p_building_ids: args.buildingIds,
      p_sensitive_tenant_ids: args.sensitiveTenantIds,
      p_sensitive_all: args.sensitiveAll,
    })
    if (error) throwDbError(error, 'search.matchIds')
    return (data ?? []) as string[]
  },
}
