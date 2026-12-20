import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingSummary } from '~/types/property'
import { BuildingService } from '../../services/buildings'
import { RoomService } from '../../services/rooms'
import { RoomRepository } from '../../repositories/rooms'
import { vietnamDateISO } from '../../utils/date'
import { getBuildingFinance } from '../finance'
import { computeOccupancy } from './rules'

export { computeOccupancy, sumOccupancy } from './rules'
export { propertySummaryV2Enabled } from './flags'

export const listBuildings = BuildingService.list
export const getBuilding = BuildingService.get
export const listRooms = RoomService.list
export const getRoom = RoomService.get

export async function getBuildingSummary(
  event: H3Event,
  user: AuthUser,
  input: { buildingIdentifier: string },
): Promise<BuildingSummary> {
  // Building lookup first: checks buildings.read and scope, so out-of-scope callers get 404.
  const building = await BuildingService.get(event, user, input.buildingIdentifier)
  requireCapability(user, 'rooms.read', 'Không có quyền xem phòng')

  const rooms = await RoomRepository.listByBuilding(event, building.id)
  const computed = rooms.length > 0 ? computeOccupancy(rooms) : null

  const { finance, warnings: financeWarnings } = await getBuildingFinance(event, user, { buildingId: building.id })

  return {
    buildingId: building.id,
    asOf: new Date().toISOString(),
    dataScope: building.isQa ? 'qa' : 'real',
    period: vietnamDateISO().slice(0, 7),
    occupancy: computed?.occupancy ?? null,
    dataWarnings: [...(computed?.warnings ?? []), ...financeWarnings],
    ...(finance !== undefined ? { finance } : {}),
  }
}
