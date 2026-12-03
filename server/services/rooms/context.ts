import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { RoomContext } from '~/types/rooms'
import { ContractRepository } from '../../repositories/contracts'
import { RoomService } from './index'

export async function getRoomContext(event: H3Event, user: AuthUser, identifier: string): Promise<RoomContext> {
  requireCapability(user, 'contracts.read', 'Không có quyền xem hợp đồng')
  const room = await RoomService.get(event, user, identifier)
  const contracts = await ContractRepository.findActiveContextByRoom(event, room.id, room.buildingId)
  if (contracts.length > 1) {
    throwConflict('Phòng có nhiều hợp đồng đang hiệu lực. Cần đối soát trước khi tiếp tục.', {
      reason: 'ROOM_MULTIPLE_ACTIVE_CONTRACTS',
    })
  }
  return { room, activeContract: contracts[0] ?? null }
}
