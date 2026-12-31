import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { Room } from '~/types/rooms'
import type {
  RoomBulkActionInput,
  RoomCreateInput,
  RoomUpdateInput,
} from '~/utils/validators/rooms'
import type { RoomBatchCreateInput } from '~/utils/validators/inventory'
import { RoomRepository, type RoomFilters } from '../../repositories/rooms'
import { BulkActionRepository } from '../../repositories/bulk-actions'
import { BuildingRepository } from '../../repositories/buildings'
import { assertBuildingScope, canDeleteMasterData, getVisibleBuildingIds } from '../../utils/scope'
import { assertPhase01WriteAllowed } from '../../utils/phase01-write-guard'
import { NONPROD_WRITE_BLOCKED } from '../../utils/tenant-facing-write-guard'
import { AuditService, sanitizeAuditPayload } from '../audit'
import { listMatchIds } from '../../utils/list-match'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'

export interface RoomBulkResult {
  succeeded: string[]
  failed: { id: string; reason: string }[]
}

export const RoomService = {
  async list(
    event: H3Event,
    user: AuthUser,
    filters: RoomFilters,
  ): Promise<{ items: Room[]; total: number }> {
    requireCapability(user, 'rooms.read', 'Không có quyền xem danh sách phòng')
    let buildingId = filters.buildingId
    const buildingIds = await getVisibleBuildingIds(event, user)
    if (buildingId) {
      const building = await BuildingRepository.findByIdentifier(event, buildingId)
      if (!building) throwNotFound('Không tìm thấy tòa nhà')
      if (buildingIds && !buildingIds.includes(building.id)) {
        return { items: [], total: 0 }
      }
      buildingId = building.id
    }
    const match_ids = await listMatchIds(event, user, 'room', filters.q) ?? undefined
    return RoomRepository.findAll(event, { ...filters, buildingId, buildingIds, match_ids })
  },

  async get(event: H3Event, user: AuthUser, id: string): Promise<Room> {
    requireCapability(user, 'rooms.read', 'Không có quyền xem phòng')
    const room = await RoomRepository.findByIdentifier(event, id)
    if (!room) throwNotFound('Không tìm thấy phòng')
    await assertBuildingScope(event, user, room.buildingId, 'read')
    return room
  },

  async getByBuildingAndRoomSlug(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    roomSlug: string,
  ): Promise<Room> {
    requireCapability(user, 'rooms.read', 'Không có quyền xem phòng')
    const building = await BuildingRepository.findByIdentifier(event, buildingIdentifier)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, building.id, 'read')
    const room = await RoomRepository.findByBuildingAndRoomSlug(event, building.id, roomSlug)
    if (!room) throwNotFound('Không tìm thấy phòng')
    return room
  },

  async create(event: H3Event, user: AuthUser, input: RoomCreateInput): Promise<Room> {
    requireCapability(user, 'rooms.create', 'Không có quyền tạo phòng')
    if (input.status === 'occupied') {
      throwConflict('Phòng chỉ chuyển sang đang thuê khi có hợp đồng đang hiệu lực.', { reason: 'ROOM_ACTIVE_CONTRACT_REQUIRED' })
    }
    const building = await BuildingRepository.findByIdentifier(event, input.building_id)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, building.id, 'write')
    await assertPhase01WriteAllowed(event, building.id)
    const result = await RoomRepository.insert(event, { ...input, building_id: building.id })
    await AuditService.append(event, user, {
      building_id: result.buildingId,
      action: AUDIT_ACTIONS.ROOM_CREATED,
      entity_type: 'room',
      entity_id: result.id,
      after_data: result,
    })
    return result
  },

  async update(event: H3Event, user: AuthUser, id: string, input: RoomUpdateInput): Promise<Room> {
    requireCapability(user, 'rooms.update', 'Không có quyền cập nhật phòng')
    const existing = await RoomRepository.findByIdentifier(event, id)
    if (!existing) throwNotFound('Không tìm thấy phòng')
    await assertBuildingScope(event, user, existing.buildingId, 'write')
    await assertPhase01WriteAllowed(event, existing.buildingId)
    const updated = await RoomRepository.update(event, existing.id, input)
    await AuditService.append(event, user, {
      building_id: updated.buildingId,
      action: AUDIT_ACTIONS.ROOM_UPDATED,
      entity_type: 'room',
      entity_id: updated.id,
      before_data: existing,
      after_data: updated,
    })
    return updated
  },

  async remove(
    event: H3Event,
    user: AuthUser,
    id: string,
    opts: { force?: boolean; reason: string },
  ): Promise<Room | undefined> {
    const existing = await RoomRepository.findByIdentifier(event, id)
    if (!existing) throwNotFound('Không tìm thấy phòng')
    await assertBuildingScope(event, user, existing.buildingId, 'write')
    if (!await canDeleteMasterData(event, user, existing.buildingId)) {
      throwForbidden('Không có quyền xoá phòng trong tòa nhà này')
    }

    await assertPhase01WriteAllowed(event, existing.buildingId)

    if (opts.force) {
      const archived = await RoomRepository.softArchive(event, existing.id)
      await AuditService.append(event, user, {
        building_id: existing.buildingId,
        action: AUDIT_ACTIONS.ROOM_ARCHIVED,
        entity_type: 'room',
        entity_id: existing.id,
        before_data: existing,
        after_data: archived,
        metadata: { reason: opts.reason },
      })
      return archived
    }

    const [activeContracts, meterReadings, contractDocuments, contracts] = await Promise.all([
      RoomRepository.countActiveContractsForRoom(event, existing.id),
      RoomRepository.countMeterReadingsForRoom(event, existing.id),
      RoomRepository.countContractDocumentsForRoom(event, existing.id),
      RoomRepository.countContractsForRoom(event, existing.id),
    ])

    if (activeContracts > 0 || meterReadings > 0 || contractDocuments > 0 || contracts > 0) {
      throw createError({
        statusCode: 409,
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Phòng còn ràng buộc, không thể xoá',
            details: { activeContracts, meterReadings, contractDocuments, ...(contracts > 0 && { contracts }) },
          },
        },
      })
    }

    const reason = sanitizeAuditPayload(opts.reason) as string | undefined
    await RoomRepository.removeWithAudit(event, existing.id, existing.buildingId, user.id, reason ?? '[đã ẩn]')
    return undefined
  },

  async bulkAction(
    event: H3Event,
    user: AuthUser,
    input: RoomBulkActionInput,
  ): Promise<RoomBulkResult> {
    requireCapability(user, 'rooms.update', 'Không có quyền thao tác hàng loạt')

    const succeeded: string[] = []
    const failed: { id: string; reason: string }[] = []
    const scopes = await BulkActionRepository.resolveBuildingScopes(event, 'room', input.ids)
    const buildingFailures = new Map<string, string | null>()
    const allowed: string[] = []
    for (const id of input.ids) {
      const buildingId = scopes.get(id)
      if (!buildingId) {
        failed.push({ id, reason: 'not_found' })
        continue
      }
      let reason = buildingFailures.get(buildingId)
      if (reason === undefined) {
        try {
          await assertBuildingScope(event, user, buildingId, 'write')
          if (input.action === 'delete' && !await canDeleteMasterData(event, user, buildingId)) {
            throwForbidden('Không có quyền xoá phòng trong tòa nhà này')
          }
          await assertPhase01WriteAllowed(event, buildingId)
          reason = null
        }
        catch (error: unknown) {
          const code = (error as { data?: { error?: { code?: string } } })?.data?.error?.code
          reason = code === NONPROD_WRITE_BLOCKED ? code : 'forbidden'
        }
        buildingFailures.set(buildingId, reason)
      }
      if (reason) failed.push({ id, reason })
      else allowed.push(id)
    }

    if (allowed.length === 0) return { succeeded, failed }
    if (input.action !== 'delete') {
      const beforeSnapshots = await BulkActionRepository.resolveSnapshots(event, 'room', allowed)
      const rows = await BulkActionRepository.execute(event, 'room', input.action, allowed)
      for (const row of rows) {
        if (row.succeeded) succeeded.push(row.id)
        else failed.push({ id: row.id, reason: row.reason ?? 'error' })
      }
      if (succeeded.length === 0) return { succeeded, failed }
      const bulkActionCode = input.action === 'archive'
        ? AUDIT_ACTIONS.ROOM_ARCHIVED
        : input.action === 'activate'
          ? AUDIT_ACTIONS.ROOM_ACTIVATED
          : AUDIT_ACTIONS.ROOM_MAINTENANCE_SET
      const afterSnapshots = await BulkActionRepository.resolveSnapshots(event, 'room', succeeded)
      await AuditService.appendBulk(event, user, {
        building_id: null,
        entity_type: 'room',
        aggregate_action: `room.bulk_${input.action}`,
        items: succeeded.map(id => ({
          entity_id: id,
          building_id: scopes.get(id) ?? null,
          action: bulkActionCode,
          before_data: beforeSnapshots.get(id),
          after_data: afterSnapshots.get(id),
        })),
        succeeded,
        total: input.ids.length,
        failed: failed.length,
      })
      return { succeeded, failed }
    }

    for (const id of allowed) {
      try {
        await RoomService.remove(event, user, id, { reason: input.reason! })
        succeeded.push(id)
      }
      catch (err: unknown) {
        const e = err as { data?: { error?: { code?: string; message?: string; details?: { activeContracts?: number; meterReadings?: number; contractDocuments?: number; contracts?: number; reason?: string } } }; message?: string }
        const code = e?.data?.error?.code
        if (code === 'CONFLICT') {
          const details = e?.data?.error?.details
          if (details?.activeContracts || details?.reason === 'ROOM_HAS_ACTIVE_CONTRACTS') failed.push({ id, reason: 'has_active_contracts' })
          else if (details?.meterReadings || details?.reason === 'ROOM_HAS_METER_READINGS') failed.push({ id, reason: 'has_meter_readings' })
          else if (details?.contractDocuments && details.contractDocuments > 0) failed.push({ id, reason: 'has_contract_documents' })
          else if (details?.contracts || details?.reason === 'ROOM_HAS_CONTRACT_HISTORY') failed.push({ id, reason: 'has_contract_history' })
          else failed.push({ id, reason: 'conflict' })
        }
        else if (code === 'NOT_FOUND') {
          failed.push({ id, reason: 'not_found' })
        }
        else if (code === NONPROD_WRITE_BLOCKED) {
          failed.push({ id, reason: code })
        }
        else if (code === 'FORBIDDEN') {
          failed.push({ id, reason: 'forbidden' })
        }
        else if (code === 'AUDITED_DELETE_UNAVAILABLE') {
          failed.push({ id, reason: e.data?.error?.message ?? code })
        }
        else {
          failed.push({ id, reason: e?.message || 'error' })
        }
      }
    }

    if (succeeded.length === 0) return { succeeded, failed }
    // The per-room deletion events already committed within each delete RPC.
    await AuditService.appendBulk(event, user, {
      building_id: null,
      entity_type: 'room',
      aggregate_action: `room.bulk_${input.action}`,
      items: [],
      succeeded,
      total: input.ids.length,
      failed: failed.length,
    })

    return { succeeded, failed }
  },

  async createBatch(event: H3Event, user: AuthUser, buildingIdentifier: string, input: RoomBatchCreateInput) {
    requireCapability(user, 'rooms.create', 'Không có quyền tạo phòng')
    const building = await BuildingRepository.findByIdentifier(event, buildingIdentifier)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, building.id, 'write')
    await assertPhase01WriteAllowed(event, building.id)
    const result = await RoomRepository.createBatch(event, building.id, input.rooms, {
      applyInventory: input.apply_inventory,
      actorId: user.id,
      requestId: input.request_id,
    })
    if (!result.replayed && !result.audited && result.rooms.length > 0) {
      await AuditService.appendBulk(event, user, {
        building_id: building.id,
        entity_type: 'room',
        aggregate_action: 'room.bulk_create',
        items: result.rooms.map(room => ({ entity_id: room.id, action: AUDIT_ACTIONS.ROOM_CREATED, after_data: room })),
        succeeded: result.rooms.map(room => room.id),
        total: result.rooms.length,
        failed: 0,
      })
    }
    return result
  },
}
