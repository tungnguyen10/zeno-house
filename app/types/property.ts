import type { BuildingFinance } from '~/types/finance'
import type { DataScope } from '~/utils/constants/data-scope'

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
}
