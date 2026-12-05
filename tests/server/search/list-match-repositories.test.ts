import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../../../server/utils/db', () => ({ db: () => ({ from: mocks.from }) }))
vi.mock('#supabase/server', () => ({
  serverSupabaseClient: () => ({ from: mocks.from }),
  serverSupabaseServiceRole: () => ({ from: mocks.from }),
}))

function listQuery() {
  const response = { data: [], count: 0, error: null }
  const query = {
    select: vi.fn(() => query), eq: vi.fn(() => query), in: vi.fn(() => query), not: vi.fn(() => query),
    or: vi.fn(() => query), order: vi.fn(() => query), range: vi.fn(() => query),
    then: (resolve: (value: typeof response) => void) => resolve(response),
  }
  mocks.from.mockReturnValue(query)
  return query
}

const LEGACY_BUILDING_OR = 'name.ilike.%toa%,address.ilike.%toa%,code.ilike.%toa%'
const LEGACY_ROOM_OR = 'room_number.ilike.%101%,code.ilike.%101%,description.ilike.%101%'

describe('list repositories with accent-insensitive match ids', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([
    ['page query', undefined],
    ['rooms-count sort', 'total_rooms' as const],
  ])('buildings (%s): ids replace ilike, [] is empty, null keeps ilike', async (_label, sort) => {
    const { BuildingRepository } = await import('../../../server/repositories/buildings')
    const base = { page: 1, limit: 20, q: 'toa', sort }

    const empty = listQuery()
    await expect(BuildingRepository.findAll({} as never, { ...base, match_ids: [] })).resolves.toEqual({ items: [], total: 0 })
    expect(empty.or).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalled()

    const matched = listQuery()
    await BuildingRepository.findAll({} as never, { ...base, match_ids: ['b-1'], buildingIds: ['b-1', 'b-2'] })
    expect(matched.in).toHaveBeenCalledWith('id', ['b-1'])
    expect(matched.in).toHaveBeenCalledWith('id', ['b-1', 'b-2'])
    expect(matched.or).not.toHaveBeenCalled()

    const legacy = listQuery()
    await BuildingRepository.findAll({} as never, { ...base, match_ids: null })
    expect(legacy.or).toHaveBeenCalledWith(LEGACY_BUILDING_OR)
  })

  it('rooms: ids replace ilike, [] is empty, null keeps ilike, scope filter stays', async () => {
    const { RoomRepository } = await import('../../../server/repositories/rooms')

    const empty = listQuery()
    await expect(RoomRepository.findAll({} as never, { q: '101', match_ids: [] })).resolves.toEqual({ items: [], total: 0 })
    expect(empty.or).not.toHaveBeenCalled()

    const matched = listQuery()
    await RoomRepository.findAll({} as never, { q: '101', match_ids: ['r-1'], buildingIds: ['b-1'] })
    expect(matched.in).toHaveBeenCalledWith('id', ['r-1'])
    expect(matched.in).toHaveBeenCalledWith('building_id', ['b-1'])
    expect(matched.or).not.toHaveBeenCalled()

    const legacy = listQuery()
    await RoomRepository.findAll({} as never, { q: '101', match_ids: null })
    expect(legacy.or).toHaveBeenCalledWith(LEGACY_ROOM_OR)
  })
})
