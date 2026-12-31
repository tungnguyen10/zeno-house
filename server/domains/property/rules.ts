import type { Occupancy, UnknownRoomStatusWarning } from '~/types/property'

function rateOf(occupied: number, total: number): number | null {
  return total === 0 ? null : occupied / total
}

/** Archived rooms are excluded; unknown statuses count as `other` with one warning. */
export function computeOccupancy(
  rooms: ReadonlyArray<{ status: string }>,
): { occupancy: Occupancy, warnings: UnknownRoomStatusWarning[] } {
  let occupied = 0
  let available = 0
  let maintenance = 0
  let other = 0
  const unknown = new Set<string>()

  for (const room of rooms) {
    switch (room.status) {
      case 'archived':
        break
      case 'occupied':
        occupied++
        break
      case 'available':
        available++
        break
      case 'maintenance':
        maintenance++
        break
      default:
        other++
        unknown.add(room.status)
    }
  }

  const total = occupied + available + maintenance + other
  const warnings: UnknownRoomStatusWarning[] = other > 0
    ? [{ code: 'UNKNOWN_ROOM_STATUS', count: other, statuses: [...unknown].sort() }]
    : []

  return {
    occupancy: { total, occupied, available, maintenance, other, rate: rateOf(occupied, total) },
    warnings,
  }
}

/** Adds numerators and denominators, then recomputes the rate. */
export function sumOccupancy(list: ReadonlyArray<Occupancy>): Occupancy {
  const sum = { total: 0, occupied: 0, available: 0, maintenance: 0, other: 0 }
  for (const item of list) {
    sum.total += item.total
    sum.occupied += item.occupied
    sum.available += item.available
    sum.maintenance += item.maintenance
    sum.other += item.other
  }
  return { ...sum, rate: rateOf(sum.occupied, sum.total) }
}
