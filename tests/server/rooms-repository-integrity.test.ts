import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomRepository } from '../../server/repositories/rooms'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('../../server/utils/db', () => ({ db: () => ({ from, rpc }) }))

const event = {} as never
const buildingId = 'building'
const room = {
  id: 'room-id', building_id: buildingId, floor: 1, status: 'available',
  room_number: 'Phòng 201', slug: '101', code: 'building-101',
}

function query(data: unknown = null, error: unknown = null, count: number | null = null) {
  const response = { data, error, count }
  const result = {
    select: vi.fn(() => result),
    eq: vi.fn(() => result),
    order: vi.fn(() => result),
    update: vi.fn(() => result),
    maybeSingle: vi.fn().mockResolvedValue(response),
    single: vi.fn().mockResolvedValue(response),
    range: vi.fn().mockResolvedValue(response),
    then: (resolve: (value: typeof response) => void) => resolve(response),
  }
  from.mockReturnValueOnce(result)
  return result
}

describe('room repository integrity', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  it('uses the indexed stored slug in an existing nested link after a display rename', async () => {
    const lookup = query(room)
    await expect(RoomRepository.findByBuildingAndRoomSlug(event, buildingId, room.slug)).resolves.toMatchObject({
      roomNumber: 'Phòng 201', code: room.code,
    })
    expect(lookup.eq.mock.calls).toEqual([['building_id', buildingId], ['slug', room.slug]])
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('resolves previously derived Vietnamese slugs beyond the first page', async () => {
    query(null)
    const first = query(Array.from({ length: 200 }, (_, index) => ({ id: String(index), room_number: `Legacy ${index}` })))
    const next = query([room])
    const found = query(room)
    await expect(RoomRepository.findByBuildingAndRoomSlug(event, buildingId, 'phong-201')).resolves.toMatchObject({ code: room.code })
    expect(first.range).toHaveBeenCalledWith(0, 199)
    expect(next.range).toHaveBeenCalledWith(200, 399)
    expect(found.eq.mock.calls).toEqual([['building_id', buildingId], ['id', room.id]])
  })

  it('keeps a canonical room code and stored slug when updating its display name', async () => {
    const updated = query(room)
    await expect(RoomRepository.update(event, room.id, { room_number: room.room_number })).resolves.toMatchObject({
      code: room.code, slug: room.slug,
    })
    expect(updated.update).toHaveBeenCalledWith({ room_number: room.room_number })
  })

  it('maps an occupancy violation to an actionable status conflict', async () => {
    query(null, { code: '23514', message: 'ROOM_HAS_ACTIVE_CONTRACTS' })
    await expect(RoomRepository.update(event, room.id, { status: 'maintenance' })).rejects.toMatchObject({
      statusCode: 409,
      data: { error: { details: { reason: 'ROOM_HAS_ACTIVE_CONTRACTS' } } },
    })
  })

  it.each(['available', 'occupied'] as const)('only reconciles contract occupancy while the room is still %s', async (currentStatus) => {
    const update = query(null)
    const targetStatus = currentStatus === 'available' ? 'occupied' : 'available'
    await expect(RoomRepository.reconcileContractOccupancy(event, room.id, targetStatus)).resolves.toBeNull()
    expect(update.update).toHaveBeenCalledWith({ status: targetStatus })
    expect(update.eq.mock.calls).toEqual([['id', room.id], ['status', currentStatus]])
  })

  it.each([
    ['available', 'ROOM_HAS_ACTIVE_CONTRACTS'],
    ['occupied', 'ROOM_ACTIVE_CONTRACT_REQUIRED'],
  ] as const)('leaves room status unchanged if a later contract change supersedes reconciliation to %s', async (status, message) => {
    query(null, { code: '23514', message })
    await expect(RoomRepository.reconcileContractOccupancy(event, room.id, status)).resolves.toBeNull()
  })

  it.each(['PGRST202', '42883'])('fails closed when the audited delete RPC is unavailable (%s)', async (code) => {
    rpc.mockResolvedValue({ data: null, error: { code } })
    await expect(RoomRepository.removeWithAudit(event, room.id, buildingId, 'actor-id', 'cleanup')).rejects.toMatchObject({
      statusCode: 503,
      data: { error: { code: 'AUDITED_DELETE_UNAVAILABLE' } },
    })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_room_with_audit', {
      p_room_id: room.id,
      p_building_id: buildingId,
      p_actor_id: 'actor-id',
      p_reason: 'cleanup',
    })
    expect(from).not.toHaveBeenCalled()
  })

  it('reports not found when a room disappears before the audited delete', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    await expect(RoomRepository.removeWithAudit(event, room.id, buildingId, 'actor-id', 'cleanup')).rejects.toMatchObject({
      statusCode: 404,
      data: { error: { code: 'NOT_FOUND' } },
    })
  })

  it('maps a newly attached room history reference to a conflict instead of an internal error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23503', message: 'ROOM_HAS_CONTRACT_HISTORY' } })
    await expect(RoomRepository.removeWithAudit(event, room.id, buildingId, 'actor-id', 'cleanup')).rejects.toMatchObject({
      statusCode: 409,
      data: { error: { details: { reason: 'ROOM_HAS_CONTRACT_HISTORY' } } },
    })
  })
})
