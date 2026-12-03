import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { InventoryItem } from '~/types/inventory'
import { mapInventoryItem, type InventoryRow } from '~/utils/mappers/inventory'
import type { InventoryApplyInput, InventoryItemInput } from '~/utils/validators/inventory'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import { BuildingRepository } from '../repositories/buildings'
import { RoomRepository } from '../repositories/rooms'
import { BulkActionRepository } from '../repositories/bulk-actions'
import { InventoryRepository } from '../repositories/inventory'
import { assertBuildingScope } from '../utils/scope'
import { assertPhase01WriteAllowed } from '../utils/phase01-write-guard'
import { AuditService } from './audit'

async function requireBuilding(event: H3Event, identifier: string) {
  const building = await BuildingRepository.findByIdentifier(event, identifier)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  return building
}

async function requireRoom(event: H3Event, identifier: string) {
  const room = await RoomRepository.findByIdentifier(event, identifier)
  if (!room) throwNotFound('Không tìm thấy phòng')
  return room
}

function diff(before: InventoryRow[], after: InventoryItemInput[]) {
  const key = (name: string) => name.trim().toLocaleLowerCase('vi')
  const old = new Map(before.map(r => [key(r.name), r]))
  const next = new Map(after.map(i => [key(i.name), i]))
  let added = 0, removed = 0, changed = 0
  for (const [k, item] of next) {
    const prev = old.get(k)
    if (!prev) added++
    else if (prev.quantity !== item.quantity || prev.condition !== item.condition
      || (prev.unit_value === null ? null : Number(prev.unit_value)) !== item.unit_value || prev.note !== item.note) changed++
  }
  for (const k of old.keys()) if (!next.has(k)) removed++
  return { added, removed, changed }
}

export const InventoryService = {
  async getTemplate(event: H3Event, user: AuthUser, buildingIdentifier: string): Promise<InventoryItem[]> {
    requireCapability(user, 'rooms.read', 'Không có quyền xem nội thất')
    const building = await requireBuilding(event, buildingIdentifier)
    await assertBuildingScope(event, user, building.id, 'read')
    return (await InventoryRepository.listTemplate(event, building.id)).map(mapInventoryItem)
  },

  async saveTemplate(event: H3Event, user: AuthUser, buildingIdentifier: string, items: InventoryItemInput[]): Promise<InventoryItem[]> {
    requireCapability(user, 'buildings.update', 'Không có quyền sửa nội thất mẫu')
    const building = await requireBuilding(event, buildingIdentifier)
    await assertBuildingScope(event, user, building.id, 'write')
    await assertPhase01WriteAllowed(event, building.id)
    const rows = await InventoryRepository.replaceTemplate(event, building.id, items)
    await AuditService.append(event, user, {
      building_id: building.id,
      action: AUDIT_ACTIONS.BUILDING_INVENTORY_TEMPLATE_UPDATED,
      entity_type: 'building',
      entity_id: building.id,
      metadata: { item_count: rows.length },
    })
    return rows.map(mapInventoryItem)
  },

  async applyTemplate(event: H3Event, user: AuthUser, buildingIdentifier: string, input: InventoryApplyInput) {
    requireCapability(user, 'rooms.update', 'Không có quyền cập nhật phòng')
    const building = await requireBuilding(event, buildingIdentifier)
    await assertBuildingScope(event, user, building.id, 'write')
    const roomScopes = await BulkActionRepository.resolveBuildingScopes(event, 'room', input.room_ids)
    if (input.room_ids.some(id => roomScopes.get(id.toLowerCase()) !== building.id)) {
      throwForbidden('Có phòng không thuộc tòa nhà này')
    }
    await assertPhase01WriteAllowed(event, building.id)
    const result = await InventoryRepository.applyTemplate(event, building.id, input.room_ids, input.mode)
    const addedItems = Object.values(result).reduce((s, n) => s + n, 0)
    await AuditService.append(event, user, {
      building_id: building.id,
      action: AUDIT_ACTIONS.ROOM_INVENTORY_TEMPLATE_APPLIED,
      entity_type: 'building',
      entity_id: building.id,
      metadata: { mode: input.mode, room_count: input.room_ids.length, added_items: addedItems },
    })
    return { appliedRooms: input.room_ids.length, addedItems }
  },

  async getRoom(event: H3Event, user: AuthUser, roomIdentifier: string): Promise<InventoryItem[]> {
    requireCapability(user, 'rooms.read', 'Không có quyền xem nội thất')
    const room = await requireRoom(event, roomIdentifier)
    await assertBuildingScope(event, user, room.buildingId, 'read')
    return (await InventoryRepository.listRoom(event, room.id)).map(mapInventoryItem)
  },

  async saveRoom(event: H3Event, user: AuthUser, roomIdentifier: string, items: InventoryItemInput[]): Promise<InventoryItem[]> {
    requireCapability(user, 'rooms.update', 'Không có quyền cập nhật phòng')
    const room = await requireRoom(event, roomIdentifier)
    await assertBuildingScope(event, user, room.buildingId, 'write')
    await assertPhase01WriteAllowed(event, room.buildingId)
    const before = await InventoryRepository.listRoom(event, room.id)
    const rows = await InventoryRepository.replaceRoom(event, room.id, items)
    await AuditService.append(event, user, {
      building_id: room.buildingId,
      action: AUDIT_ACTIONS.ROOM_INVENTORY_UPDATED,
      entity_type: 'room',
      entity_id: room.id,
      metadata: diff(before, items),
    })
    return rows.map(mapInventoryItem)
  },
}
