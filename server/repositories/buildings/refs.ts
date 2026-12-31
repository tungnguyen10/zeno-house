import type { H3Event } from 'h3'
import type { BuildingRef, BuildingRefMatch } from '~/types/property'
import { isUuid } from '~/utils/format/slug'
import { db } from '../../utils/db'

/**
 * Building references for lists and name resolution (MM-G06, MM-G23). Moved from the AI module
 * (`server/repositories/ai/buildings.ts`) into Property. Callers pass an already-resolved scope:
 * `null` = every building, `[]` = nothing.
 */

const REF_SELECT = 'id,slug,name,status'
const MATCH_SELECT = 'id,slug,name,address,status,updated_at'

interface RefRow {
  id: string
  slug: string
  name: string
  status: string
}

interface MatchRow extends RefRow {
  address: string
  updated_at: string
}

function mapRef(row: RefRow): BuildingRef {
  return { id: row.id, slug: row.slug, name: row.name, status: row.status as BuildingRef['status'] }
}

function mapMatch(row: MatchRow): BuildingRefMatch {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    address: row.address,
    status: row.status as BuildingRefMatch['status'],
    updatedAt: row.updated_at,
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, match => `\\${match}`)
}

function applyScope<T extends { in: (column: string, values: string[]) => T }>(query: T, buildingIds: string[] | null): T {
  return buildingIds === null ? query : query.in('id', buildingIds)
}

export interface BuildingRefRange {
  from: number
  to: number
}

async function listRange<T>(
  event: H3Event,
  buildingIds: string[] | null,
  range: BuildingRefRange,
  select: string,
  map: (row: never) => T,
  context: string,
): Promise<{ rows: T[], total: number }> {
  if (buildingIds?.length === 0) return { rows: [], total: 0 }
  let query = db(event)
    .from('buildings')
    .select(select, { count: 'exact' })
    .order('name', { ascending: true })
    .order('id', { ascending: true })
    .range(range.from, range.to)
  query = applyScope(query, buildingIds)
  const { data, error, count } = await query
  if (error) throwDbError(error, context)
  const rows = (data ?? []).map(row => map(row as never))
  return { rows, total: count ?? rows.length }
}

export const BuildingRefRepository = {
  /** One page of `id,slug,name,status` with the exact total of the scope. */
  listRefs(event: H3Event, buildingIds: string[] | null, range: BuildingRefRange) {
    return listRange<BuildingRef>(event, buildingIds, range, REF_SELECT, mapRef, 'buildings.refs.list')
  },

  /** Same page with `address` and `updated_at`, for planners that need the resource version. */
  listMatches(event: H3Event, buildingIds: string[] | null, range: BuildingRefRange) {
    return listRange<BuildingRefMatch>(event, buildingIds, range, MATCH_SELECT, mapMatch, 'buildings.refs.listMatches')
  },

  /** uuid → exact slug → exact case-insensitive name (escaped), always inside the scope. */
  async resolve(event: H3Event, reference: string, buildingIds: string[] | null): Promise<BuildingRefMatch[]> {
    if (buildingIds?.length === 0) return []
    const value = reference.trim()
    if (!value) return []

    if (isUuid(value)) {
      let query = db(event).from('buildings').select(MATCH_SELECT).eq('id', value).limit(1)
      query = applyScope(query, buildingIds)
      const { data, error } = await query
      if (error) throwDbError(error, 'buildings.refs.resolveUuid')
      return (data ?? []).map(row => mapMatch(row as MatchRow))
    }

    let slugQuery = db(event).from('buildings').select(MATCH_SELECT).eq('slug', value).limit(1)
    slugQuery = applyScope(slugQuery, buildingIds)
    const { data: slugRows, error: slugError } = await slugQuery
    if (slugError) throwDbError(slugError, 'buildings.refs.resolveSlug')
    if (slugRows?.[0]) return [mapMatch(slugRows[0] as MatchRow)]

    let nameQuery = db(event)
      .from('buildings')
      .select(MATCH_SELECT)
      .ilike('name', escapeLike(value))
      .order('slug', { ascending: true })
      .limit(10)
    nameQuery = applyScope(nameQuery, buildingIds)
    const { data: nameRows, error: nameError } = await nameQuery
    if (nameError) throwDbError(nameError, 'buildings.refs.resolveName')
    return (nameRows ?? []).map(row => mapMatch(row as MatchRow))
  },
}
