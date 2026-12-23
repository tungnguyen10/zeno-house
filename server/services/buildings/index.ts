import type { H3Event } from 'h3'
import { randomUUID } from 'node:crypto'
import type { AuthUser } from '~/types/auth'
import type { Building } from '~/types/buildings'
import type {
  BuildingBulkActionInput,
  BuildingCreateWithRoomsInput,
  BuildingUpdateInput,
  BuildingVisibilityInput,
} from '~/utils/validators/buildings'
import { BuildingRepository } from '../../repositories/buildings'
import { BulkActionRepository } from '../../repositories/bulk-actions'
import { assertBuildingScope, getAssignedBuildingIds, getVisibleBuildingIds } from '../../utils/scope'
import { assertPhase01BuildingCreationAllowed, assertPhase01WriteAllowed } from '../../utils/phase01-write-guard'
import { NONPROD_WRITE_BLOCKED } from '../../utils/tenant-facing-write-guard'
import { AuditService } from '../audit'
import { listMatchIds } from '../../utils/list-match'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'

export interface BuildingListOptions {
  page: number
  limit: number
  q?: string
  status?: ('active' | 'inactive')[]
  include_hidden?: boolean
  sort?: 'name' | 'created_at' | 'total_rooms'
  order?: 'asc' | 'desc'
  buildingIds?: string[] | null
}

export interface BuildingBulkResult {
  succeeded: string[]
  failed: { id: string; reason: string }[]
}

export const BuildingService = {
  async list(
    event: H3Event,
    user: AuthUser,
    opts: BuildingListOptions,
  ): Promise<{ items: Building[]; total: number }> {
    requireCapability(user, 'buildings.read', 'Không có quyền xem danh sách tòa nhà')
    if (opts.include_hidden) {
      requireCapability(user, 'buildings.visibility.manage', 'Không có quyền xem tòa nhà đang ẩn')
    }
    const buildingIds = opts.include_hidden
      ? await getAssignedBuildingIds(event, user)
      : await getVisibleBuildingIds(event, user)
    const match_ids = await listMatchIds(event, user, 'building', opts.q, { includeHidden: opts.include_hidden }) ?? undefined
    return BuildingRepository.findAll(event, { ...opts, buildingIds, match_ids })
  },

  async get(event: H3Event, user: AuthUser, id: string): Promise<Building> {
    requireCapability(user, 'buildings.read', 'Không có quyền xem tòa nhà')
    const building = await BuildingRepository.findByIdentifier(event, id)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, building.id, 'read')
    return building
  },

  async create(
    event: H3Event,
    user: AuthUser,
    input: BuildingCreateWithRoomsInput,
  ): Promise<{ building: Building; roomCount: number }> {
    requireCapability(user, 'buildings.create', 'Không có quyền tạo tòa nhà')
    const { rooms = [], request_id: requestId, ...buildingInput } = input
    if (rooms.length > 0) requireCapability(user, 'rooms.create', 'Không có quyền tạo phòng')

    assertPhase01BuildingCreationAllowed(event)
    const owner = isOwner(user)
    // Building + owner assignment + rooms are created in one atomic RPC; the
    // owner is assigned inside the same transaction so there is no partial state.
    const result = await BuildingRepository.createWithRooms(event, buildingInput, rooms, {
      actorId: user.id,
      ownerUserId: owner ? user.id : null,
      requestId: requestId ?? randomUUID(),
    })
    // Invalidate the per-request scope cache so a follow-up read in the same
    // request includes the newly created building.
    event.context.__buildingScope = undefined

    if (!result.replayed && !result.audited) {
      const buildingId = result.building.id
      if (owner) {
        await AuditService.append(event, user, {
          building_id: buildingId,
          action: AUDIT_ACTIONS.USER_ASSIGNMENT_ADDED,
          entity_type: 'user',
          entity_id: user.id,
          metadata: { building_id: buildingId, self_assigned: true },
        })
      }
      await AuditService.append(event, user, {
        building_id: buildingId,
        action: AUDIT_ACTIONS.BUILDING_CREATED,
        entity_type: 'building',
        entity_id: buildingId,
        after_data: result.building,
        metadata: { room_count: result.rooms.length, request_id: requestId ?? null },
      })
      if (result.rooms.length > 0) {
        await AuditService.appendBulk(event, user, {
          building_id: buildingId,
          entity_type: 'room',
          aggregate_action: 'room.bulk_create',
          items: result.rooms.map(room => ({ entity_id: room.id, action: AUDIT_ACTIONS.ROOM_CREATED, after_data: room })),
          succeeded: result.rooms.map(room => room.id),
          total: result.rooms.length,
          failed: 0,
        })
      }
    }
    return { building: result.building, roomCount: result.rooms.length }
  },

  async update(
    event: H3Event,
    user: AuthUser,
    id: string,
    input: BuildingUpdateInput,
  ): Promise<Building> {
    requireCapability(user, 'buildings.update', 'Không có quyền cập nhật tòa nhà')
    const existing = await BuildingRepository.findByIdentifier(event, id)
    if (!existing) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, existing.id, 'write')
    await assertPhase01WriteAllowed(event, existing.id)
    const updated = await BuildingRepository.update(event, existing.id, input)
    await AuditService.append(event, user, {
      building_id: updated.id,
      action: AUDIT_ACTIONS.BUILDING_UPDATED,
      entity_type: 'building',
      entity_id: updated.id,
      before_data: existing,
      after_data: updated,
    })
    return updated
  },

  async setVisibility(
    event: H3Event,
    user: AuthUser,
    id: string,
    input: BuildingVisibilityInput,
  ): Promise<Building> {
    // Hiding removes a building from every list and aggregate for every user, so
    // it is gated separately from `buildings.update`.
    requireCapability(user, 'buildings.visibility.manage', 'Không có quyền đổi hiển thị tòa nhà')
    const existing = await BuildingRepository.findByIdentifier(event, id)
    if (!existing) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, existing.id, 'write')
    if (existing.isHidden === input.is_hidden) return existing
    await assertPhase01WriteAllowed(event, existing.id)

    const updated = await BuildingRepository.setVisibility(event, existing.id, input.is_hidden)
    event.context.__visibleBuildingScope = undefined
    event.context.__qaBuildingIds = undefined
    event.context.__hiddenBuildingIds = undefined

    await AuditService.append(event, user, {
      building_id: updated.id,
      action: AUDIT_ACTIONS.BUILDING_VISIBILITY_CHANGED,
      entity_type: 'building',
      entity_id: updated.id,
      before_data: { is_hidden: existing.isHidden },
      after_data: { is_hidden: updated.isHidden },
    })
    return updated
  },

  async remove(
    event: H3Event,
    user: AuthUser,
    id: string,
    opts: { force?: boolean } = {},
  ): Promise<Building | undefined> {
    requireCapability(user, 'buildings.delete', 'Không có quyền xoá tòa nhà')
    const existing = await BuildingRepository.findByIdentifier(event, id)
    if (!existing) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, existing.id, 'write')

    await assertPhase01WriteAllowed(event, existing.id)

    if (opts.force) {
      const archived = await BuildingRepository.softArchive(event, existing.id)
      await AuditService.append(event, user, {
        building_id: existing.id,
        action: AUDIT_ACTIONS.BUILDING_ARCHIVED,
        entity_type: 'building',
        entity_id: existing.id,
        before_data: existing,
        after_data: archived,
      })
      return archived
    }

    const [rooms, activeContracts] = await Promise.all([
      BuildingRepository.countRoomsForBuilding(event, existing.id),
      BuildingRepository.countActiveContractsForBuilding(event, existing.id),
    ])

    if (rooms > 0 || activeContracts > 0) {
      throw createError({
        statusCode: 409,
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Toà nhà còn ràng buộc, không thể xoá',
            details: { rooms, activeContracts },
          },
        },
      })
    }

    await BuildingRepository.removeWithAudit(event, existing.id, user.id, randomUUID())
    return undefined
  },

  async bulkAction(
    event: H3Event,
    user: AuthUser,
    input: BuildingBulkActionInput,
  ): Promise<BuildingBulkResult> {
    requireCapability(user, 'buildings.delete', 'Không có quyền thao tác hàng loạt')

    const succeeded: string[] = []
    const failed: { id: string; reason: string }[] = []
    const allowed: { id: string; buildingId: string }[] = []

    for (const id of input.ids) {
      try {
        const existing = await BuildingRepository.findByIdentifier(event, id)
        if (!existing) {
          failed.push({ id, reason: 'not_found' })
          continue
        }
        await assertBuildingScope(event, user, existing.id, 'write')
        await assertPhase01WriteAllowed(event, existing.id)
        allowed.push({ id, buildingId: existing.id })
      }
      catch (error: unknown) {
        const detail = error as { data?: { error?: { code?: string } }; message?: string }
        const reason = detail?.data?.error?.code === NONPROD_WRITE_BLOCKED ? NONPROD_WRITE_BLOCKED : detail?.message ?? 'error'
        failed.push({ id, reason })
      }
    }

    if (allowed.length === 0) return { succeeded, failed }
    const beforeSnapshots = input.action === 'delete'
      ? new Map<string, Record<string, unknown>>()
      : await BulkActionRepository.resolveSnapshots(event, 'building', allowed.map(({ buildingId }) => buildingId))
    const succeededBuildingIds: string[] = []

    for (const { id, buildingId } of allowed) {
      try {
        if (input.action === 'delete') {
          await BuildingService.remove(event, user, buildingId)
        }
        else if (input.action === 'archive') {
          await BuildingRepository.softArchive(event, buildingId)
        }
        else if (input.action === 'activate') {
          await BuildingRepository.update(event, buildingId, { status: 'active' })
        }
        succeeded.push(id)
        succeededBuildingIds.push(buildingId)
      }
      catch (err: unknown) {
        const e = err as { data?: { error?: { code?: string; details?: { rooms?: number; activeContracts?: number } } }; message?: string }
        const code = e?.data?.error?.code
        if (code === 'CONFLICT') {
          const details = e?.data?.error?.details
          if (details?.rooms && details.rooms > 0) failed.push({ id, reason: 'has_rooms' })
          else if (details?.activeContracts && details.activeContracts > 0) failed.push({ id, reason: 'has_active_contracts' })
          else failed.push({ id, reason: 'conflict' })
        }
        else if (code === NONPROD_WRITE_BLOCKED) {
          failed.push({ id, reason: code })
        }
        else if (code === 'NOT_FOUND') {
          failed.push({ id, reason: 'not_found' })
        }
        else {
          failed.push({ id, reason: e?.message ?? 'error' })
        }
      }
    }

    if (succeeded.length === 0) return { succeeded, failed }
    const afterSnapshots = input.action === 'delete'
      ? new Map<string, Record<string, unknown>>()
      : await BulkActionRepository.resolveSnapshots(event, 'building', succeededBuildingIds)
    await AuditService.appendBulk(event, user, {
      building_id: null,
      entity_type: 'building',
      aggregate_action: `building.bulk_${input.action}`,
      // The per-building deletion events already committed within each delete RPC.
      items: input.action === 'delete' ? [] : succeededBuildingIds.map(id => ({
        entity_id: id,
        building_id: id,
        action: input.action === 'archive' ? AUDIT_ACTIONS.BUILDING_ARCHIVED : AUDIT_ACTIONS.BUILDING_ACTIVATED,
        before_data: beforeSnapshots.get(id),
        after_data: afterSnapshots.get(id),
      })),
      succeeded: succeededBuildingIds,
      total: input.ids.length,
      failed: failed.length,
    })

    return { succeeded, failed }
  },
}
