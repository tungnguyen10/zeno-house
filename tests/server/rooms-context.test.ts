import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { hasCapability } from '~/utils/constants/permissions'
import type { H3Event } from 'h3'
import handler from '../../server/api/rooms/[id]/context.get'

const from = vi.hoisted(() => vi.fn())
vi.mock('../../server/utils/db', () => ({ db: () => ({ from }) }))

const roomId = '00000000-0000-4000-8000-000000000001'
const buildingId = '00000000-0000-4000-8000-000000000002'
const room = { id: roomId, code: 'h-101', building_id: buildingId, room_number: '201', status: 'archived' }
const active = { id: 'active-contract', room_id: roomId, building_id: buildingId, status: 'active', contract_code: 'hd-001' }
vi.hoisted(() => vi.stubGlobal('defineEventHandler', (handler: (event: H3Event) => unknown) => handler))
const manager = { id: 'manager', app_metadata: { role: 'manager' } } as AuthUser

function query(data: unknown) {
  const result = {
    select: vi.fn(() => result),
    eq: vi.fn(() => result),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
    limit: vi.fn().mockResolvedValue({ data, error: null }),
  }
  from.mockReturnValueOnce(result)
  return result
}

async function getContext(identifier: string, buildings = [buildingId], user = manager) {
  vi.stubGlobal('requireAuth', vi.fn().mockResolvedValue(user))
  vi.stubGlobal('getRouterParam', () => identifier)
  return handler({ context: { __buildingScope: buildings } } as never)
}

describe('room current contract context endpoint', () => {
  beforeEach(() => {
    from.mockReset()
    vi.stubGlobal('can', (user: AuthUser, capability: string) => hasCapability(user.app_metadata?.role, capability))
  })

  it.each([roomId, room.code])('resolves %s and loads only active contracts in the authorized room', async (identifier) => {
    const lookup = query(room)
    const contracts = query([active])
    await expect(getContext(identifier)).resolves.toMatchObject({
      data: { room: { id: roomId, code: room.code, status: 'archived' }, activeContract: { id: active.id } },
    })
    expect(lookup.eq).toHaveBeenCalledWith(identifier === roomId ? 'id' : 'code', identifier)
    expect(from.mock.calls).toEqual([['rooms'], ['contracts']])
    expect(contracts.eq.mock.calls).toEqual([['room_id', roomId], ['building_id', buildingId], ['status', 'active']])
    expect(contracts.limit).toHaveBeenCalledWith(2)
  })

  it('returns null when there is no active contract', async () => {
    query(room)
    query([])
    await expect(getContext(roomId)).resolves.toMatchObject({ data: { activeContract: null } })
  })

  it('rejects ambiguous active contracts', async () => {
    query(room)
    query([active, { ...active, id: 'another-active' }])
    await expect(getContext(roomId)).rejects.toMatchObject({
      statusCode: 409,
      data: { error: { details: { reason: 'ROOM_MULTIPLE_ACTIVE_CONTRACTS' } } },
    })
  })

  it('conceals rooms outside the caller building scope before reading contracts', async () => {
    query(room)
    await expect(getContext(roomId, [])).rejects.toMatchObject({ statusCode: 404 })
    expect(from.mock.calls).toEqual([['rooms']])
  })

  it('denies the tenant role before querying room or contract data', async () => {
    await expect(getContext(roomId, [buildingId], {
      id: 'tenant', app_metadata: { role: 'tenant' },
    } as AuthUser)).rejects.toMatchObject({ statusCode: 403 })
    expect(from).not.toHaveBeenCalled()
  })
})
