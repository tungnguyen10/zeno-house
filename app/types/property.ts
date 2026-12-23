import type { BuildingFinance } from '~/types/finance'
import type { DataScope } from '~/utils/constants/data-scope'
import type { Room } from '~/types/rooms'

export interface Occupancy {
  total: number
  occupied: number
  available: number
  maintenance: number
  other: number
  rate: number | null
}

export interface UnknownRoomStatusWarning {
  code: 'UNKNOWN_ROOM_STATUS'
  count: number
  statuses: string[]
}

export type PropertyDataWarning =
  | UnknownRoomStatusWarning
  | { code: 'FINANCE_UNAVAILABLE' }
  | { code: 'FINANCE_RECONCILIATION_MISMATCH' }

export interface BuildingSummary {
  buildingId: string
  asOf: string
  dataScope: DataScope
  period: string
  occupancy: Occupancy | null
  dataWarnings: PropertyDataWarning[]
  /** Present only with billing.read and the flag on; null when nothing is in scope. */
  finance?: BuildingFinance | null
  /**
   * Present with `?include=rooms`: every non-archived room. Read by permission scope, so a hidden building
   * opened by direct link still shows its rooms (the room list would hide them).
   */
  rooms?: Room[]
}

/** Building reference for lists and name resolution: no figures, no tenant data (MM-G23). */
export interface BuildingRef {
  id: string
  slug: string
  name: string
  status: 'active' | 'inactive'
}

export interface BuildingRefPage {
  items: BuildingRef[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

/** `visible` = the browse scope (QA included, as planners always had); a DataScope = the Dashboard scope. */
export type BuildingRefScope = 'visible' | DataScope

/** A resolved reference keeps `address` and `updatedAt`: planners use `updatedAt` as the resource version. */
export interface BuildingRefMatch extends BuildingRef {
  address: string
  updatedAt: string
}

export type BuildingRefResolution =
  | { status: 'resolved', building: BuildingRefMatch }
  | { status: 'ambiguous', candidates: BuildingRefMatch[] }
  | { status: 'not_found' }
