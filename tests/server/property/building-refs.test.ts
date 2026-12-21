import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { createFakeSupabase, type FakeChainOp } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

// tests/setup.ts stubs visibility; reporting scope needs the real QA/hidden lookups.
vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

const holder = vi.hoisted(() => ({ fake: null as unknown }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

interface BuildingRow {
  id: string
  slug: string
  name: string
  address: string
  status: 'active' | 'inactive'
  updated_at: string
  is_qa: boolean
  is_hidden: boolean
}

function building(n: number, overrides: Partial<BuildingRow> = {}): BuildingRow {
  const id = `building-${String(n).padStart(3, '0')}`
  return {
    id, slug: id, name: `Tòa ${String(n).padStart(3, '0')}`, address: `${n} Đường A`,
    status: 'active', updated_at: '2026-12-01T00:00:00.000Z', is_qa: false, is_hidden: false, ...overrides,
  }
}

const REAL_120 = Array.from({ length: 120 }, (_, i) => building(i + 1))

const without = (ops: FakeChainOp[], method: string) => ops.filter(op => op.method !== method)

function install(
  rows: BuildingRow[],
  assignments: Array<{ user_id: string, building_id: string }> = [],
  options: { noCount?: boolean } = {},
) {
  const fake = createFakeSupabase({
    tables: {
      buildings: ops => applyPostgrestOps(rows as never, ops) as never,
      user_building_assignments: ops => applyPostgrestOps(assignments as never, ops) as never,
    },
    // `count: 'exact'` is the filtered total before `range`.
    counts: { buildings: ops => options.noCount ? null as never : applyPostgrestOps(rows as never, without(ops, 'range')).length },
  })
  holder.fake = fake
  return fake
}

const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as AuthUser
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser
const newEvent = () => ({ method: 'GET', context: {} }) as unknown as H3Event

async function property() {
  return import('../../../server/domains/property')
}

describe('property building refs (MM-G23)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    holder.fake = null
  })

  it('pages 120 buildings in scope with a separate total and hasMore', async () => {
    install(REAL_120)
    const { listBuildingRefs } = await property()

    const first = await listBuildingRefs(newEvent(), admin, { scope: 'real', page: 1, pageSize: 50 })
    expect(first.items).toHaveLength(50)
    expect(first).toMatchObject({ total: 120, page: 1, pageSize: 50, hasMore: true })
    expect(first.items[0]).toEqual({ id: 'building-001', slug: 'building-001', name: 'Tòa 001', status: 'active' })

    const third = await listBuildingRefs(newEvent(), admin, { scope: 'real', page: 3, pageSize: 50 })
    expect(third.items).toHaveLength(20)
    expect(third).toMatchObject({ total: 120, page: 3, hasMore: false })
  })

  it('selects only ref columns with an exact count and a stable order', async () => {
    const fake = install(REAL_120)
    const { listBuildingRefs } = await property()
    await listBuildingRefs(newEvent(), admin, { scope: 'visible', page: 2, pageSize: 10 })
    const ops = fake.operations.filter(op => op.name === 'buildings')
    expect(ops).toContainEqual(expect.objectContaining({ method: 'select', args: ['id,slug,name,status', { count: 'exact' }] }))
    expect(ops.filter(op => op.method === 'order').map(op => op.args[0])).toEqual(['name', 'id'])
    expect(ops).toContainEqual(expect.objectContaining({ method: 'range', args: [10, 19] }))
  })

  it('listAllBuildingRefs returns every building in scope, not the first 100', async () => {
    install(REAL_120)
    const { listAllBuildingRefs } = await property()
    const all = await listAllBuildingRefs(newEvent(), admin, { scope: 'real' })
    expect(all).toHaveLength(120)
    expect(new Set(all.map(ref => ref.id)).size).toBe(120)
  })

  it('listAllBuildingRefs keeps reading past 1,000 rows when the count is missing (stops only on a short page)', async () => {
    const many = Array.from({ length: 1_200 }, (_, i) => building(i + 1))
    const fake = install(many, [], { noCount: true })
    const { listAllBuildingRefs } = await property()

    const all = await listAllBuildingRefs(newEvent(), admin, { scope: 'real' })

    expect(all).toHaveLength(1_200)
    expect(new Set(all.map(ref => ref.id)).size).toBe(1_200)
    const ranges = fake.operations.filter(op => op.name === 'buildings' && op.method === 'range').map(op => op.args)
    expect(ranges).toEqual([[0, 999], [1_000, 1_999]])
  })

  it('data scope real drops QA buildings while the visible scope keeps them', async () => {
    install([building(1), building(2), building(3, { is_qa: true, name: 'Tòa QA' })])
    const { listBuildingRefs } = await property()

    const real = await listBuildingRefs(newEvent(), admin, { scope: 'real', page: 1, pageSize: 50 })
    expect(real.total).toBe(2)
    expect(real.items.map(ref => ref.id)).not.toContain('building-003')

    const visible = await listBuildingRefs(newEvent(), admin, { scope: 'visible', page: 1, pageSize: 50 })
    expect(visible.total).toBe(3)
    expect(visible.items.map(ref => ref.id)).toContain('building-003')
  })

  it('a manager assigned one building sees total 1', async () => {
    install(REAL_120, [{ user_id: manager.id, building_id: 'building-007' }])
    const { listBuildingRefs } = await property()
    const page = await listBuildingRefs(newEvent(), manager, { scope: 'real', page: 1, pageSize: 50 })
    expect(page).toMatchObject({ total: 1, hasMore: false })
    expect(page.items.map(ref => ref.id)).toEqual(['building-007'])
  })

  it('rejects pageSize 51 before querying', async () => {
    const fake = install(REAL_120)
    const { listBuildingRefs } = await property()
    await expect(listBuildingRefs(newEvent(), admin, { scope: 'real', page: 1, pageSize: 51 }))
      .rejects.toMatchObject({ statusCode: 422 })
    expect(fake.calls).toEqual([])
  })
})
