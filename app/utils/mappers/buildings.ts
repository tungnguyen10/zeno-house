import type { Tables } from '~/types/database.types'
import type { Building, BuildingStatus, ElectricityPricingType, WaterPricingType } from '~/types/buildings'

export type BuildingRow = Tables<'buildings'>
  & { rooms: [{ count: number }] }
  & {
    operational_start_year?: number | null
    operational_start_month?: number | null
    // Added by 20261205090000_qa_building_clone.sql; not yet in the generated types.
    is_qa?: boolean | null
    qa_source_building_id?: string | null
    // Added by 20261206090000_building_management_contact.sql; not yet in the generated types.
    management_contact_phone?: string | null
    management_contact_zalo?: string | null
  }

export function mapBuilding(row: BuildingRow): Building {
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    name: row.name,
    address: row.address,
    description: row.description,
    status: row.status as BuildingStatus,
    isHidden: row.is_hidden ?? false,
    isQa: row.is_qa === true,
    qaSourceBuildingId: row.qa_source_building_id ?? null,
    managementContactPhone: row.management_contact_phone ?? null,
    managementContactZalo: row.management_contact_zalo ?? null,
    totalRooms: row.rooms[0]?.count ?? 0,
    serviceSummary: {
      totalCount: 0,
      activeCount: 0,
      activeNames: [],
    },
    electricityPricingType: row.electricity_pricing_type as ElectricityPricingType,
    defaultElectricityRate: row.default_electricity_rate,
    waterPricingType: row.water_pricing_type as WaterPricingType,
    defaultWaterRate: row.default_water_rate,
    meterReadingDay: row.meter_reading_day,
    billingGenerationDay: row.billing_generation_day,
    paymentDueDay: row.payment_due_day,
    gracePeriodDays: row.grace_period_days,
    operationalStartYear: row.operational_start_year ?? null,
    operationalStartMonth: row.operational_start_month ?? null,
    createdBy: row.created_by,
    ownerUserId: row.owner_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
