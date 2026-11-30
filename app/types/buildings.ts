export type BuildingStatus = 'active' | 'inactive'
export type ElectricityPricingType = 'per_kwh' | 'fixed' | 'tiered'
export type WaterPricingType = 'per_m3' | 'per_person' | 'fixed_per_room'

export interface ServiceFeeDefault {
  code: string
  name: string
  pricing_type: 'fixed_per_room' | 'per_vehicle' | 'per_person'
  amount: number
  enabled: boolean
}

export interface BuildingServiceSummary {
  totalCount: number
  activeCount: number
  activeNames: string[]
}

export interface Building {
  id: string
  slug: string
  code: string
  name: string
  address: string
  description: string | null
  status: BuildingStatus
  /** Admin-only switch: hidden buildings drop out of lists and aggregates, direct links still resolve. */
  isHidden: boolean
  /** QA copy with fake tenants (`buildings.is_qa`); fixed at creation, writable from local development. */
  isQa: boolean
  qaSourceBuildingId: string | null
  /** Optional numbers published to tenants (normalised 0 + 9 digits). */
  managementContactPhone: string | null
  managementContactZalo: string | null
  totalRooms: number
  serviceSummary: BuildingServiceSummary
  // Operational config
  electricityPricingType: ElectricityPricingType
  defaultElectricityRate: number | null
  waterPricingType: WaterPricingType
  defaultWaterRate: number | null
  meterReadingDay: number | null
  billingGenerationDay: number | null
  paymentDueDay: number | null
  gracePeriodDays: number
  operationalStartYear?: number | null
  operationalStartMonth?: number | null
  // Ownership provenance (non-sensitive identifiers). Access control still comes
  // from user_building_assignments, not these fields.
  createdBy: string | null
  ownerUserId: string | null
  createdAt: string
  updatedAt: string
}

export interface BuildingInput {
  name: string
  slug?: string
  address: string
  description?: string | null
  status?: BuildingStatus
  electricityPricingType?: ElectricityPricingType
  defaultElectricityRate?: number | null
  waterPricingType?: WaterPricingType
  defaultWaterRate?: number | null
  meterReadingDay?: number | null
  billingGenerationDay?: number | null
  paymentDueDay?: number | null
  gracePeriodDays?: number
  operationalStartYear?: number | null
  operationalStartMonth?: number | null
}

export type BuildingUpdateInput = Partial<BuildingInput>

export interface BuildingQaCloneResult {
  building: Building
  sourceBuildingId: string
  /** True when the same idempotency key already created this QA building. */
  replayed: boolean
  /** Copied row counts per kind, e.g. `{ room: 12, tenant: 9, invoice: 40 }`. */
  counts: Record<string, number>
}

/** Management contact published to the building's tenants (portal Phòng and dead-end states). */
export interface BuildingManagementContact {
  buildingId: string
  phone: string | null
  zalo: string | null
}
