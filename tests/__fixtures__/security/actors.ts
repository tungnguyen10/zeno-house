import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { UserRole } from '~/utils/constants/roles'

/** Fixed building ids for the R-019 actor matrix. `BQ` is a QA building. */
export const B1 = '00000000-0000-4000-8000-0000000000b1'
export const B2 = '00000000-0000-4000-8000-0000000000b2'
export const BQ = '00000000-0000-4000-8000-0000000000b9'

function actor(id: string, role: UserRole): AuthUser {
  return {
    id,
    email: `${id}@example.test`,
    app_metadata: { role },
    user_metadata: {},
  } as unknown as AuthUser
}

export const admin = actor('00000000-0000-4000-8000-00000000a001', 'admin')
export const ownerB1 = actor('00000000-0000-4000-8000-00000000a002', 'owner')
export const managerB1 = actor('00000000-0000-4000-8000-00000000a003', 'manager')
export const managerB1B2 = actor('00000000-0000-4000-8000-00000000a004', 'manager')
export const managerNone = actor('00000000-0000-4000-8000-00000000a005', 'manager')
export const managerMoved = actor('00000000-0000-4000-8000-00000000a006', 'manager')

/** Mutable assignment store; the mocked `findBuildingIdsByUser` reads from it on every call. */
export const assignments = new Map<string, string[]>()

export function resetAssignments(): void {
  assignments.clear()
  assignments.set(ownerB1.id, [B1])
  assignments.set(managerB1.id, [B1])
  assignments.set(managerB1B2.id, [B1, B2])
  assignments.set(managerNone.id, [])
  assignments.set(managerMoved.id, [B1])
}

/** A fresh `event.context` per request, so per-request scope caches never leak across requests. */
export function newEvent(): H3Event {
  return { context: {} } as unknown as H3Event
}
