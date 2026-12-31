import type { H3Event } from 'h3'
import type { AiBuildingResolution, AiBuildingSummary } from '~/types/ai'
import type { AuthUser } from '~/types/auth'
import { listBuildingRefMatches, resolveBuildingRef } from '../../domains/property'

/** Planners keep the browse scope (`visible`, QA included) they always had (MM-G06). */
const PLANNER_SCOPE = 'visible' as const
/** Planners only need "exactly one building" or a short clarification list. */
const PLANNER_LIST_SIZE = 50

export const AiBuildingService = {
  async list(event: H3Event, user: AuthUser): Promise<AiBuildingSummary[]> {
    const page = await listBuildingRefMatches(event, user, { scope: PLANNER_SCOPE, page: 1, pageSize: PLANNER_LIST_SIZE })
    return page.items
  },

  resolve(event: H3Event, user: AuthUser, reference: string): Promise<AiBuildingResolution> {
    return resolveBuildingRef(event, user, { reference, scope: PLANNER_SCOPE })
  },
}
