import type { LocationQuery } from 'vue-router'
import type { DataScope } from '~/utils/constants/data-scope'
import type { SearchEntityType } from '~/utils/constants/search'
import { parseDataScope } from '~/utils/data-scope'

export const ROUTE_CONTEXT_KEYS = {
  buildingId: 'building_id',
  periodYear: 'period_year',
  periodMonth: 'period_month',
  dataScope: 'data_scope',
} as const

// Old links still in bookmarks and chat history. Read as a fallback, never written.
const LEGACY_KEYS = ['building', 'year'] as const

export interface RouteContext {
  buildingId?: string | null
  periodYear?: number | null
  periodMonth?: number | null
  dataScope?: DataScope | null
}

export type RouteQueryInput = Record<string, string | number | null | undefined | readonly string[]>

function first(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined
}

function boundedInt(value: unknown, min: number, max: number): number | undefined {
  const raw = first(value)
  if (!raw || !/^\d+$/.test(raw)) return undefined
  const parsed = Number(raw)
  return parsed >= min && parsed <= max ? parsed : undefined
}

export function readRouteContext(query: LocationQuery): RouteContext {
  const periodYear = boundedInt(query.period_year ?? query.year, 2000, 2100)
  return {
    buildingId: first(query.building_id) ?? first(query.building),
    periodYear,
    periodMonth: periodYear === undefined ? undefined : boundedInt(query.period_month, 1, 12),
    dataScope: parseDataScope(first(query.data_scope)),
  }
}

export function contextQuery(context: RouteContext): Record<string, string | undefined> {
  const year = context.periodYear ?? undefined
  return {
    building_id: context.buildingId || undefined,
    period_year: year ? String(year) : undefined,
    period_month: year && context.periodMonth ? String(context.periodMonth) : undefined,
    data_scope: context.dataScope && context.dataScope !== 'real' ? context.dataScope : undefined,
  }
}

export function mergeContextQuery(
  current: LocationQuery,
  context: RouteContext,
  extra: Record<string, string | readonly string[] | undefined> = {},
): Record<string, string | string[]> {
  const overrides = Object.entries({ ...contextQuery(context), ...extra })
  const cleared = new Set(overrides
    .filter(([, value]) => value === undefined || (Array.isArray(value) && value.length === 0))
    .map(([key]) => key))
  const next: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(current)) {
    if ((LEGACY_KEYS as readonly string[]).includes(key) || value == null || cleared.has(key)) continue
    if (Array.isArray(value)) {
      const items = value.filter((item): item is string => typeof item === 'string')
      if (items.length) next[key] = items
    }
    else next[key] = value
  }
  for (const [key, value] of overrides) {
    if (cleared.has(key)) continue
    next[key] = Array.isArray(value) ? [...value] : value as string
  }
  return next
}

function normalize(query: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(query).filter(key => query[key] !== undefined).sort().map(key => [key, query[key]]))
}

export function isSameQuery(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return normalize(a) === normalize(b)
}

export function withQuery(path: string, query: RouteQueryInput, hash?: string): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach(item => item && params.append(key, item))
    else params.append(key, String(value))
  }
  const search = params.toString()
  return `${path}${search ? `?${search}` : ''}${hash ? `#${hash}` : ''}`
}

export function roomsListPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/rooms', { building_id: filters.buildingId })
}

export function contractsListPath(filters: { buildingId?: string | null, status?: readonly string[] } = {}): string {
  return withQuery('/dashboard/contracts', { building_id: filters.buildingId, status: filters.status })
}

export function tenantsListPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/tenants', { building_id: filters.buildingId })
}

/** `allYears` writes `period_year=all` (every year, as the overdue drill-down opens it) and drops the period. */
export function invoicesListPath(filters: RouteContext & { status?: readonly string[], allYears?: boolean } = {}): string {
  const context = filters.allYears ? { ...filters, periodYear: null, periodMonth: null } : filters
  return withQuery('/dashboard/invoices', {
    ...contextQuery({ ...context, dataScope: null }),
    ...(filters.allYears ? { period_year: 'all' } : {}),
    status: filters.status,
  })
}

export function billingPeriodsPath(filters: { buildingId?: string | null, periodYear?: number | null, status?: string | null } = {}): string {
  return withQuery('/dashboard/billing', { building_id: filters.buildingId, period_year: filters.periodYear, status: filters.status })
}

export function operationsReportPath(context: RouteContext = {}): string {
  return withQuery('/dashboard/operations-report', contextQuery(context))
}

/** `roomId` accepts the room code or id, like the create page's `room_id` reader. */
export function contractCreatePath(input: { buildingId?: string | null, roomId?: string | null } = {}): string {
  return withQuery('/dashboard/contracts/create', { building_id: input.buildingId, room_id: input.roomId })
}

export function depositReconciliationPath(filters: { buildingId?: string | null } = {}): string {
  return withQuery('/dashboard/contracts/deposit-reconciliation', { building_id: filters.buildingId })
}

export function tenantAccountsPath(input: { provision: string } | { q: string }): string {
  return withQuery('/dashboard/settings/tenant-accounts', input)
}

const SEARCH_MORE_PATHS: Partial<Record<SearchEntityType, string>> = {
  building: '/dashboard/buildings',
  room: '/dashboard/rooms',
  tenant: '/dashboard/tenants',
  contract: '/dashboard/contracts',
}

/** "See all" target for a search group; invoices have no text-filtered list. */
export function searchMorePath(type: SearchEntityType, term: string): string | null {
  const path = SEARCH_MORE_PATHS[type]
  return path ? withQuery(path, { q: term }) : null
}
