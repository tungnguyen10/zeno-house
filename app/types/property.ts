import type { DataScope } from '~/utils/constants/data-scope'

export interface Occupancy {
  total: number
  occupied: number
  available: number
  maintenance: number
  other: number
  rate: number | null
}

export interface PropertyDataWarning {
  code: 'UNKNOWN_ROOM_STATUS'
  count: number
  statuses: string[]
}

export interface BuildingSummary {
  buildingId: string
  asOf: string
  dataScope: DataScope
  period: string
  occupancy: Occupancy | null
  dataWarnings: PropertyDataWarning[]
}
