import type { H3Event } from 'h3'
import { db } from '../utils/db'

// Shared by every list that filters by `q` (buildings, rooms, tenants, contracts, invoices).
export type ListMatchType = 'building' | 'room' | 'tenant' | 'contract_tenant' | 'contract_room' | 'invoice_tenant'

export interface ListMatchIdsArgs {
  type: ListMatchType
  term: string
  buildingIds: string[]
  sensitiveTenantIds: string[]
  sensitiveAll: boolean
}

export const ListMatchRepository = {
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
