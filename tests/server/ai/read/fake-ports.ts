import { vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { DashboardSummary, DashboardSummaryMeta } from '~/types/dashboard'
import type { BuildingRef, BuildingSummary } from '~/types/property'
import type { DataScope } from '~/utils/constants/data-scope'
import { hasCapability } from '~/utils/constants/permissions'
import { BI_AS_OF_INSTANT, toDashboardSnapshot, type BiBuildingKey } from '../../../__fixtures__/property/finance'
import { propertyFixture } from '../../../__fixtures__/property/buildings'
import { computeOccupancy } from '../../../../server/domains/property/rules'
import type { AiReadPorts } from '../../../../server/services/ai/read/ports'

export const event = { method: 'POST', context: {} } as unknown as H3Event

export function makeUser(role: 'admin' | 'owner' | 'manager', id = `user-${role}`): AuthUser {
  return { id, app_metadata: { role } } as unknown as AuthUser
}

export const owner = makeUser('owner')
export const manager = makeUser('manager')

/** Real role capabilities, minus an optional deny list; replaces the always-true test stub. */
export function stubCapabilities(deny: string[] = []): void {
  vi.stubGlobal('can', (user: AuthUser, capability: string) =>
    !deny.includes(capability) && hasCapability(user.app_metadata.role, capability))
}

export const BI_KEYS: BiBuildingKey[] = ['vinhTan', 'thaoDien', 'binhThanh']

export function fixtureRef(key: BiBuildingKey): BuildingRef {
  const b = propertyFixture[key]
  return { id: b.id, slug: b.id.replace(/^building-/, ''), name: b.name, status: 'active' }
}

/** Runs the real Dashboard repository over the BI snapshot (rpc mocked by the caller's `#supabase/server` mock). */
export async function dashboardFromFixture(
  rpc: ReturnType<typeof vi.fn>,
  buildings: BiBuildingKey[],
): Promise<{ data: DashboardSummary, meta: DashboardSummaryMeta }> {
  rpc.mockResolvedValueOnce({ data: toDashboardSnapshot({ buildings }), error: null })
  const { DashboardRepository } = await import('../../../../server/repositories/dashboard')
  const result = await DashboardRepository.getSummary(event, null)
  return {
    data: { ...result.summary, buildingBreakdown: result.summary.buildingBreakdown.map(b => ({ ...b, isQa: false })) },
    meta: { generatedAt: result.generatedAt, dataScope: 'real', qaBuildingsAvailable: false },
  }
}

export function buildingSummaryFor(buildingId: string): BuildingSummary {
  const key = BI_KEYS.find(k => propertyFixture[k].id === buildingId)
  if (!key) throw Object.assign(new Error('Not found'), { statusCode: 404 })
  const { occupancy, warnings } = computeOccupancy(propertyFixture[key].rooms)
  return {
    buildingId,
    asOf: BI_AS_OF_INSTANT,
    dataScope: 'real',
    period: '2026-12',
    occupancy,
    dataWarnings: warnings,
  }
}

export interface FakePortsOptions {
  /** Dashboard per role (owner sees all three, manager only Vĩnh Tân). */
  dashboards: Partial<Record<'owner' | 'manager' | 'admin', { data: DashboardSummary, meta: DashboardSummaryMeta }>>
  /** Building refs per role; defaults to the BI buildings in that role's scope. */
  refs?: Partial<Record<'owner' | 'manager' | 'admin', BuildingRef[]>>
  propertyV2?: boolean
}

export function defaultRefs(role: string): BuildingRef[] {
  return role === 'manager' ? [fixtureRef('vinhTan')] : BI_KEYS.map(fixtureRef)
}

export function makeFakePorts(options: FakePortsOptions) {
  const refsFor = (user: AuthUser) => {
    const role = user.app_metadata.role as 'owner' | 'manager' | 'admin'
    return options.refs?.[role] ?? defaultRefs(role)
  }
  const ports = {
    getDashboardSummary: vi.fn(async (_e: H3Event, user: AuthUser, query: { data_scope: DataScope }) => {
      const role = user.app_metadata.role as 'owner' | 'manager' | 'admin'
      const dash = options.dashboards[role]
      if (!dash) throw new Error(`no dashboard for ${role}`)
      return { data: dash.data, meta: { ...dash.meta, dataScope: query.data_scope } }
    }),
    getBuildingSummary: vi.fn(async (_e: H3Event, user: AuthUser, input: { buildingIdentifier: string }) => {
      if (!refsFor(user).some(r => r.id === input.buildingIdentifier)) {
        throw Object.assign(new Error('Not found'), { statusCode: 404 })
      }
      return buildingSummaryFor(input.buildingIdentifier)
    }),
    listBuildingRefs: vi.fn(async (_e: H3Event, user: AuthUser, input: { scope: string, page: number, pageSize: number }) => {
      const all = refsFor(user)
      const from = (input.page - 1) * input.pageSize
      const items = all.slice(from, from + input.pageSize)
      return { items, total: all.length, page: input.page, pageSize: input.pageSize, hasMore: from + items.length < all.length }
    }),
    listAllBuildingRefs: vi.fn(async (_e: H3Event, user: AuthUser) => refsFor(user)),
    propertySummaryV2Enabled: vi.fn(() => options.propertyV2 ?? true),
  }
  return ports as typeof ports & AiReadPorts
}

export function portCallCount(ports: ReturnType<typeof makeFakePorts>): number {
  return ports.getDashboardSummary.mock.calls.length
    + ports.getBuildingSummary.mock.calls.length
    + ports.listBuildingRefs.mock.calls.length
    + ports.listAllBuildingRefs.mock.calls.length
}
