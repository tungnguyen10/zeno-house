import type { RoomStatus } from '~/types/rooms'

export interface PropertyFixtureRoom {
  id: string
  building_id: string
  room_number: string
  status: RoomStatus
}

export interface PropertyFixtureBuilding {
  id: string
  name: string
  rooms: PropertyFixtureRoom[]
}

function buildRooms(
  buildingId: string,
  counts: { occupied: number, available: number, maintenance: number },
): PropertyFixtureRoom[] {
  const rooms: PropertyFixtureRoom[] = []
  let roomNumber = 101
  const statuses: RoomStatus[] = ['occupied', 'available', 'maintenance']
  for (const status of statuses) {
    for (let i = 1; i <= counts[status as keyof typeof counts]; i++) {
      rooms.push({ id: `${buildingId}-${status}-${i}`, building_id: buildingId, room_number: String(roomNumber++), status })
    }
  }
  return rooms
}

function buildBuilding(
  id: string,
  name: string,
  counts: { occupied: number, available: number, maintenance: number },
): PropertyFixtureBuilding {
  return { id, name, rooms: buildRooms(id, counts) }
}

export const propertyFixture: Record<'vinhTan' | 'thaoDien' | 'binhThanh', PropertyFixtureBuilding> = {
  vinhTan: buildBuilding('building-vinh-tan', 'Vĩnh Tân', { occupied: 14, available: 1, maintenance: 1 }),
  thaoDien: buildBuilding('building-thao-dien', 'Thảo Điền', { occupied: 10, available: 2, maintenance: 0 }),
  binhThanh: buildBuilding('building-binh-thanh', 'Bình Thạnh', { occupied: 18, available: 1, maintenance: 1 }),
}

export function withArchived(rooms: PropertyFixtureRoom[], n: number): PropertyFixtureRoom[] {
  const buildingId = rooms[0]?.building_id ?? 'building-unknown'
  const archived: PropertyFixtureRoom[] = []
  for (let i = 1; i <= n; i++) {
    archived.push({ id: `${buildingId}-archived-${i}`, building_id: buildingId, room_number: `A${i}`, status: 'archived' })
  }
  return [...rooms, ...archived]
}
