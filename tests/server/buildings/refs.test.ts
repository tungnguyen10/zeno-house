import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildingRefRepository } from '../../../server/repositories/buildings/refs'

const mocks = vi.hoisted(() => ({ db: vi.fn() }))
vi.mock('../../../server/utils/db', () => ({ db: mocks.db }))

const building = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'zeno-central',
  name: 'Zeno Central',
  address: '1 Main',
  status: 'active',
  updated_at: '2026-07-14T00:00:00.000Z',
}

function clientWith(results: unknown[][]) {
  const calls: Array<{ method: string; args: unknown[] }> = []
  class Query {
    private readonly result = results.shift() ?? []

    select(...args: unknown[]) { calls.push({ method: 'select', args }); return this }
    order(...args: unknown[]) { calls.push({ method: 'order', args }); return this }
    limit(...args: unknown[]) { calls.push({ method: 'limit', args }); return this }
    range(...args: unknown[]) { calls.push({ method: 'range', args }); return this }
    eq(...args: unknown[]) { calls.push({ method: 'eq', args }); return this }
    ilike(...args: unknown[]) { calls.push({ method: 'ilike', args }); return this }
    in(...args: unknown[]) { calls.push({ method: 'in', args }); return this }
    then<TResult1 = unknown>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null) {
      return Promise.resolve({ data: this.result, error: null, count: 42 }).then(onfulfilled)
    }
  }
  return { calls, client: { from: () => new Query() } }
}

describe('BuildingRefRepository scoped resolution', () => {
  beforeEach(() => vi.clearAllMocks())

  it('short-circuits an empty assigned scope without querying', async () => {
    await expect(BuildingRefRepository.resolve({} as never, 'Zeno Central', [])).resolves.toEqual([])
    expect(mocks.db).not.toHaveBeenCalled()
  })

  it('resolves a UUID inside the supplied scope filter', async () => {
    const mock = clientWith([[building]])
    mocks.db.mockReturnValue(mock.client)
    await expect(BuildingRefRepository.resolve(
      {} as never, building.id, [building.id],
    )).resolves.toMatchObject([{ id: building.id }])
    expect(mock.calls).toContainEqual({ method: 'eq', args: ['id', building.id] })
    expect(mock.calls).toContainEqual({ method: 'in', args: ['id', [building.id]] })
  })

  it('prefers an exact slug before querying an exact case-insensitive name', async () => {
    const slugMock = clientWith([[building]])
    mocks.db.mockReturnValue(slugMock.client)
    await expect(BuildingRefRepository.resolve(
      {} as never, building.slug, [building.id],
    )).resolves.toMatchObject([{ slug: building.slug }])
    expect(slugMock.calls).toContainEqual({ method: 'eq', args: ['slug', building.slug] })
    expect(slugMock.calls.some(call => call.method === 'ilike')).toBe(false)

    const nameMock = clientWith([[], [building, { ...building, id: 'building-2', slug: 'zeno-central-2' }]])
    mocks.db.mockReturnValue(nameMock.client)
    await expect(BuildingRefRepository.resolve(
      {} as never, building.name, [building.id, 'building-2'],
    )).resolves.toHaveLength(2)
    expect(nameMock.calls).toContainEqual({ method: 'ilike', args: ['name', building.name] })
    expect(nameMock.calls.filter(call => call.method === 'in')).toHaveLength(2)
  })
})

describe('BuildingRefRepository paged refs', () => {
  beforeEach(() => vi.clearAllMocks())

  it('short-circuits an empty scope to an empty page without querying', async () => {
    await expect(BuildingRefRepository.listRefs({} as never, [], { from: 0, to: 49 }))
      .resolves.toEqual({ rows: [], total: 0 })
    expect(mocks.db).not.toHaveBeenCalled()
  })

  it('selects ref columns with an exact count, orders by name then id, and ranges', async () => {
    const mock = clientWith([[building]])
    mocks.db.mockReturnValue(mock.client)
    await expect(BuildingRefRepository.listRefs({} as never, [building.id], { from: 50, to: 99 })).resolves.toEqual({
      rows: [{ id: building.id, slug: building.slug, name: building.name, status: 'active' }],
      total: 42,
    })
    expect(mock.calls).toContainEqual({ method: 'select', args: ['id,slug,name,status', { count: 'exact' }] })
    expect(mock.calls.filter(call => call.method === 'order').map(call => call.args[0])).toEqual(['name', 'id'])
    expect(mock.calls).toContainEqual({ method: 'range', args: [50, 99] })
    expect(mock.calls).toContainEqual({ method: 'in', args: ['id', [building.id]] })
  })

  it('does not filter when the scope is every building', async () => {
    const mock = clientWith([[building]])
    mocks.db.mockReturnValue(mock.client)
    await BuildingRefRepository.listRefs({} as never, null, { from: 0, to: 49 })
    expect(mock.calls.some(call => call.method === 'in')).toBe(false)
  })
})
