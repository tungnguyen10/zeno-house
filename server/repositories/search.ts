import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SearchEntityType } from '~/utils/constants/search'
import type { SearchRpcResult } from '~/utils/mappers/search'
import { db } from '../utils/db'

// The generated cloud schema can be refreshed after migration rollout.
type SearchDatabase = {
  public: {
    Tables: Record<never, never>
    Views: Record<never, never>
    Functions: {
      search_core_entities: {
        Args: {
          p_term: string
          p_types: string[]
          p_building_ids: string[]
          p_tenant_ids: string[]
          p_full_tenant_ids: string[]
          p_limit: number
        }
        Returns: SearchRpcResult
      }
    }
  }
}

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
    const client = db(event) as unknown as SupabaseClient<SearchDatabase>
    const { data, error } = await client.rpc('search_core_entities', {
      p_term: args.term,
      p_types: args.types,
      p_building_ids: args.buildingIds,
      p_tenant_ids: args.tenantIds,
      p_full_tenant_ids: args.fullTenantIds,
      p_limit: args.limit,
    })
    if (error) throwDbError(error, 'search.coreEntities')
    return data as SearchRpcResult
  },
}
