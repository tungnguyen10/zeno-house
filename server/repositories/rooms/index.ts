import { db as serverSupabaseClient } from '../../utils/db'
import type { H3Event } from 'h3'
import type { Room, RoomStatus } from '~/types/rooms'
import type { RoomCreateInput, RoomUpdateInput } from '~/utils/validators/rooms'
import type { QuickRoomInput } from '~/utils/validators/buildings'
import { mapRoom } from '~/utils/mappers/rooms'
import { isUuid, slugifyName } from '~/utils/format/slug'
import { throwBuildingSetupError } from '../buildings'

export interface RoomFilters {
  buildingId?: string
  buildingIds?: string[] | null
  status?: RoomStatus[]
  floor?: number
  page?: number
  limit?: number
  q?: string
  match_ids?: string[] | null
  sort?: 'room_number' | 'floor' | 'monthly_rent' | 'created_at'
  order?: 'asc' | 'desc'
}

export const RoomRepository = {
  async listByBuilding(event: H3Event, buildingId: string): Promise<Room[]> {
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('rooms')
      .select('*')
      .eq('building_id', buildingId)
      .neq('status', 'archived')
      .order('floor', { ascending: true })
      .order('room_number', { ascending: true })
    if (error) throwDbError(error, 'rooms.listByBuilding')
    return (data ?? []).map(mapRoom)
  },

  async findAll(
    event: H3Event,
    filters: RoomFilters = {},
  ): Promise<{ items: Room[]; total: number }> {
    if (filters.buildingIds && filters.buildingIds.length === 0) {
      return { items: [], total: 0 }
    }
    if (filters.match_ids && filters.match_ids.length === 0) {
      return { items: [], total: 0 }
    }

    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const page = filters.page ?? 1
    const limit = filters.limit ?? 20
    const { from, to } = calculatePaginationBounds(page, limit)
    const sort = filters.sort ?? 'floor'
    const order = filters.order ?? 'asc'
    const ascending = order === 'asc'

    let query = client
      .from('rooms')
      .select('*', { count: 'exact' })

    if (filters.buildingId) query = query.eq('building_id', filters.buildingId)
    else if (filters.buildingIds) query = query.in('building_id', filters.buildingIds)
    if (filters.status && filters.status.length > 0) {
      query = query.in('status', filters.status)
    }
    else {
      query = query.not('status', 'eq', 'archived')
    }
    if (filters.floor !== undefined) query = query.eq('floor', filters.floor)
    if (filters.match_ids) {
      query = query.in('id', filters.match_ids)
    }
    else if (filters.q && filters.q.trim()) {
      const term = filters.q.trim().replace(/[,()]/g, '')
      query = query.or(
        `room_number.ilike.%${term}%,code.ilike.%${term}%,description.ilike.%${term}%`,
      )
    }

    query = query.order(sort, { ascending })
    if (sort !== 'room_number') query = query.order('room_number', { ascending: true })
    if (sort !== 'floor') query = query.order('floor', { ascending: true })
    query = query.range(from, to)

    const { data, error, count } = await query

    if (error) throwDbError(error, 'rooms.findAll')
    return { items: (data ?? []).map(mapRoom), total: count ?? 0 }
  },

  async findById(event: H3Event, id: string): Promise<Room | null> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('rooms')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (error) throwDbError(error, 'rooms.findById')
    return data ? mapRoom(data) : null
  },

  async findByBuildingAndRoomSlug(
    event: H3Event,
    buildingId: string,
    roomSlug: string,
  ): Promise<Room | null> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('rooms')
      .select('*')
      .eq('building_id', buildingId)
      .eq('slug', roomSlug)
      .maybeSingle()

    if (error) throwDbError(error, 'rooms.findByBuildingAndRoomSlug')
    if (data) return mapRoom(data)

    // Older routes derived a slug from the display number. Check that fallback
    // in bounded pages for renamed rooms and for pre-normalization stored slugs.
    const pageSize = 200
    for (let offset = 0; ; offset += pageSize) {
      const { data: candidates, error: searchError } = await client
        .from('rooms')
        .select('id, room_number')
        .eq('building_id', buildingId)
        .order('id')
        .range(offset, offset + pageSize - 1)

      if (searchError) throwDbError(searchError, 'rooms.findByBuildingAndRoomSlug.legacy')
      const match = candidates?.find(room => slugifyName(room.room_number) === roomSlug)
      if (match) {
        const { data: row, error: rowError } = await client
          .from('rooms')
          .select('*')
          .eq('building_id', buildingId)
          .eq('id', match.id)
          .maybeSingle()
        if (rowError) throwDbError(rowError, 'rooms.findByBuildingAndRoomSlug.room')
        return row ? mapRoom(row) : null
      }
      if (!candidates || candidates.length < pageSize) return null
    }
  },

  async insert(event: H3Event, input: RoomCreateInput): Promise<Room> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)

    // Generate slug from room_number
    const roomSlug = slugifyName(input.room_number) || input.room_number.toLowerCase()

    // Fetch building code to compose room code
    const { data: buildingRow, error: buildingError } = await client
      .from('buildings')
      .select('code')
      .eq('id', input.building_id)
      .single()
    if (buildingError || !buildingRow) {
      throwInternal(buildingError, 'rooms.insert.resolveBuildingCode')
    }
    const roomCode = `${buildingRow.code}-${roomSlug}`

    const { data, error } = await client
      .from('rooms')
      .insert({
        building_id: input.building_id,
        room_number: input.room_number,
        slug: roomSlug,
        code: roomCode,
        floor: input.floor,
        status: input.status ?? 'available',
        monthly_rent: input.monthly_rent,
        area: input.area ?? null,
        description: input.description ?? null,
      })
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        throwConflict(`Số phòng "${input.room_number}" đã tồn tại trong tòa nhà này`)
      }
      throwDbError(error, 'rooms.insert')
    }
    return mapRoom(data)
  },

  async update(event: H3Event, id: string, input: RoomUpdateInput): Promise<Room> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('rooms')
      .update({
        ...(input.room_number !== undefined && { room_number: input.room_number }),
        ...(input.floor !== undefined && { floor: input.floor }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.monthly_rent !== undefined && { monthly_rent: input.monthly_rent }),
        ...(input.area !== undefined && { area: input.area }),
        ...(input.description !== undefined && { description: input.description }),
      })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        throwConflict(`Số phòng "${input.room_number}" đã tồn tại trong tòa nhà này`)
      }
      if (error.message === 'ROOM_HAS_ACTIVE_CONTRACTS') {
        throwConflict('Phòng có hợp đồng đang hiệu lực, không thể chuyển sang trống hoặc bảo trì.', { reason: error.message })
      }
      if (error.message === 'ROOM_ACTIVE_CONTRACT_REQUIRED') {
        throwConflict('Phòng phải có hợp đồng đang hiệu lực để chuyển sang đang thuê.', { reason: error.message })
      }
      if (error.code === 'PGRST116') throwNotFound('Không tìm thấy phòng')
      throwDbError(error, 'rooms.update')
    }
    return mapRoom(data)
  },

  async reconcileContractOccupancy(
    event: H3Event,
    id: string,
    targetStatus: 'available' | 'occupied',
  ): Promise<Room | null> {
    const { data, error } = await serverSupabaseClient(event)
      .from('rooms')
      .update({ status: targetStatus })
      .eq('id', id)
      .eq('status', targetStatus === 'available' ? 'occupied' : 'available')
      .select()
      .maybeSingle()

    // A newer contract change can supersede this reconciliation while it waits
    // for the room row lock. Leave the newer occupancy in place.
    if (error?.code === '23514' && (
      (targetStatus === 'available' && error.message === 'ROOM_HAS_ACTIVE_CONTRACTS')
      || (targetStatus === 'occupied' && error.message === 'ROOM_ACTIVE_CONTRACT_REQUIRED')
    )) return null
    if (error) throwDbError(error, 'rooms.reconcileContractOccupancy')
    return data ? mapRoom(data) : null
  },

  async removeWithAudit(event: H3Event, id: string, buildingId: string, actorId: string, reason: string): Promise<void> {
    const client = serverSupabaseClient(event)
    const { data, error } = await client.rpc('delete_room_with_audit' as never, {
      p_room_id: id,
      p_building_id: buildingId,
      p_actor_id: actorId,
      p_reason: reason,
    } as never)
    if (error?.code === '42883' || error?.code === 'PGRST202') {
      throw createError({
        statusCode: 503,
        data: { error: { code: 'AUDITED_DELETE_UNAVAILABLE', message: 'Tạm thời chưa thể xoá phòng. Vui lòng liên hệ quản trị viên để cập nhật cơ sở dữ liệu.' } },
      })
    }
    if (error?.code === '23503') {
      const reason = ['ROOM_HAS_ACTIVE_CONTRACTS', 'ROOM_HAS_METER_READINGS', 'ROOM_HAS_CONTRACT_HISTORY'].includes(error.message)
        ? error.message
        : 'ROOM_HAS_HISTORY'
      throwConflict('Phòng còn dữ liệu liên quan, không thể xoá. Có thể lưu trữ phòng để giữ lịch sử.', { reason })
    }
    if (error) throwDbError(error, 'rooms.removeWithAudit')
    if (!data) throwNotFound('Không tìm thấy phòng')
  },

  async countActiveContractsForRoom(event: H3Event, roomId: string): Promise<number> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { count, error } = await client
      .from('contracts')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', roomId)
      .eq('status', 'active')
    if (error) throwDbError(error, 'rooms.countActiveContractsForRoom')
    return count ?? 0
  },

  async countContractsForRoom(event: H3Event, roomId: string): Promise<number> {
    const { count, error } = await serverSupabaseClient(event)
      .from('contracts')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', roomId)
    if (error) throwDbError(error, 'rooms.countContractsForRoom')
    return count ?? 0
  },

  async countMeterReadingsForRoom(event: H3Event, roomId: string): Promise<number> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { count, error } = await client
      .from('meter_readings')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', roomId)
    if (error) throwDbError(error, 'rooms.countMeterReadingsForRoom')
    return count ?? 0
  },

  async countContractDocumentsForRoom(event: H3Event, roomId: string): Promise<number> {
    // Blocks hard-deleting a room whose contracts have issued documents (FK restrict).
    const client = serverSupabaseClient(event)
    const { data: contracts, error: contractsError } = await client
      .from('contracts')
      .select('id')
      .eq('room_id', roomId)
    if (contractsError) throwDbError(contractsError, 'rooms.countContractDocumentsForRoom.contracts')
    const ids = (contracts ?? []).map(c => c.id)
    if (ids.length === 0) return 0
    const { count, error } = await client
      .from('contract_documents')
      .select('id', { count: 'exact', head: true })
      .in('contract_id', ids)
    if (error) throwDbError(error, 'rooms.countContractDocumentsForRoom')
    return count ?? 0
  },

  async softArchive(event: H3Event, id: string): Promise<Room> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('rooms')
      .update({ status: 'archived' })
      .eq('id', id)
      .select()
      .single()

    if (error) throwDbError(error, 'rooms.softArchive')
    return mapRoom(data)
  },

  async findByIdentifier(event: H3Event, identifier: string): Promise<Room | null> {
    // Authorization and scope checks are enforced in RoomService.
    const client = serverSupabaseClient(event)
    const column = isUuid(identifier) ? 'id' : 'code'
    const { data, error } = await client
      .from('rooms')
      .select('*')
      .eq(column, identifier)
      .maybeSingle()

    if (error) throwDbError(error, 'rooms.findByIdentifier')
    return data ? mapRoom(data) : null
  },

  async createBatch(
    event: H3Event,
    buildingId: string,
    rooms: QuickRoomInput[],
    opts: { applyInventory: boolean; actorId: string; requestId: string },
  ): Promise<{ rooms: Room[]; replayed: boolean; audited?: boolean }> {
    // Authorization and scope checks are enforced in RoomService.
    const { data, error } = await serverSupabaseClient(event).rpc('create_rooms_batch_idempotent', {
      p_building_id: buildingId,
      p_rooms: rooms.map((room, index) => ({
        room_number: room.room_number,
        slug: slugifyName(room.room_number) || room.room_number.toLowerCase(),
        floor: room.floor,
        monthly_rent: room.monthly_rent,
        area: room.area,
        ...(index === 0 && { setup_atomic_audit: true }),
      })),
      p_apply_inventory: opts.applyInventory,
      p_actor_id: opts.actorId,
      p_request_id: opts.requestId,
    })
    if (error) {
      throwBuildingSetupError(error)
      throwDbError(error, 'rooms.createBatch')
    }
    const result = data as unknown as { rooms: Parameters<typeof mapRoom>[0][]; replayed: boolean; audited?: boolean }
    return { rooms: result.rooms.map(mapRoom), replayed: result.replayed, audited: result.audited === true }
  },
}
