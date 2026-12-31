import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { createFakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

// The service now resolves through the property facade (MM-G06); run it on a fake Supabase.
vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

const holder = vi.hoisted(() => ({ fake: null as unknown }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

function row(id: string, slug: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    id, slug, name, address: `${slug} address`, status: 'active', updated_at: '2026-07-14T00:00:00.000Z',
    is_qa: false, is_hidden: false, ...extra,
  }
}

const CENTRAL_1 = row('00000000-0000-4000-8000-000000000001', 'zeno-central', 'Zeno Central')
const CENTRAL_2 = row('00000000-0000-4000-8000-000000000002', 'zeno-central-2', 'Zeno Central')
const SECRET = row('00000000-0000-4000-8000-000000000003', 'secret', 'Secret Building')
const QA = row('00000000-0000-4000-8000-000000000004', 'qa-copy', 'QA Copy', { is_qa: true })
const ROWS = [CENTRAL_1, CENTRAL_2, SECRET, QA]

const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser

function install(assigned: string[]) {
  const fake = createFakeSupabase({
    tables: {
      buildings: ops => applyPostgrestOps(ROWS as never, ops) as never,
      user_building_assignments: assigned.map(building_id => ({ user_id: manager.id, building_id })),
    },
  })
  holder.fake = fake
  return fake
}

const newEvent = () => ({ method: 'GET', context: {} }) as unknown as H3Event
const summary = (r: typeof CENTRAL_1) => ({
  id: r.id, slug: r.slug, name: r.name, address: r.address, status: 'active', updatedAt: r.updated_at,
})

async function service() {
  return (await import('../../../server/services/ai/buildings')).AiBuildingService
}

describe('AiBuildingService through the property facade', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', () => true)
  })

  it('returns ambiguous with both candidates when two scoped buildings share a name', async () => {
    install([CENTRAL_1.id, CENTRAL_2.id, QA.id])
    const AiBuildingService = await service()
    await expect(AiBuildingService.resolve(newEvent(), manager, 'zeno central')).resolves.toEqual({
      status: 'ambiguous', candidates: [summary(CENTRAL_1), summary(CENTRAL_2)],
    })
  })

  it('resolves a slug or uuid inside scope with the planner fields', async () => {
    install([CENTRAL_1.id])
    const AiBuildingService = await service()
    await expect(AiBuildingService.resolve(newEvent(), manager, 'zeno-central')).resolves.toEqual({
      status: 'resolved', building: summary(CENTRAL_1),
    })
    await expect(AiBuildingService.resolve(newEvent(), manager, CENTRAL_1.id)).resolves.toEqual({
      status: 'resolved', building: summary(CENTRAL_1),
    })
  })

  it('returns not_found for a building outside scope, by name, slug or uuid', async () => {
    install([CENTRAL_1.id])
    const AiBuildingService = await service()
    for (const reference of ['Secret Building', 'secret', SECRET.id]) {
      await expect(AiBuildingService.resolve(newEvent(), manager, reference)).resolves.toEqual({ status: 'not_found' })
    }
  })

  it('keeps the visible scope (QA included) for planners', async () => {
    install([CENTRAL_1.id, QA.id])
    const AiBuildingService = await service()
    const buildings = await AiBuildingService.list(newEvent(), manager)
    expect(buildings.map(b => b.id)).toEqual([CENTRAL_1.id, QA.id])
    expect(buildings[0]).toEqual(summary(CENTRAL_1))
  })

  it('rejects users without building read capability before querying', async () => {
    const fake = install([CENTRAL_1.id])
    vi.stubGlobal('can', () => false)
    const AiBuildingService = await service()
    await expect(AiBuildingService.resolve(newEvent(), manager, 'Zeno Central')).rejects.toMatchObject({ statusCode: 403 })
    expect(fake.calls).toEqual([])
  })
})
