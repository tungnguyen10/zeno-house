import type { H3Event } from 'h3'
import type { TenantContractSummary } from '~/types/tenant-portal'
import { mapTenantContractSummary, type TenantRoomMemberRow } from '~/utils/mappers/tenant-portal'
import { db } from '../../utils/db'

export interface TenantHousingContext {
  contractId: string
  buildingId: string
  primaryTenantId: string
  assignmentRole: 'primary' | 'roommate'
  primaryTenantName: string | null
  contract: TenantContractSummary
}

interface HousingBuildingRow {
  name: string | null
  payment_due_day: number | null
}

interface ManagementContactRow {
  management_contact_phone: string | null
  management_contact_zalo: string | null
}

interface ContractRow {
  id: string
  tenant_id: string
  building_id: string
  contract_code: string
  start_date: string
  end_date: string
  monthly_rent: number
  deposit: number
  payment_due_day: number | null
  occupant_count: number
  discount_amount: number
  surcharge_amount: number
  status: string
  tenants: { full_name: string | null } | Array<{ full_name: string | null }> | null
  rooms: {
    room_number: string | null
    buildings: HousingBuildingRow | HousingBuildingRow[] | null
  } | Array<{
    room_number: string | null
    buildings: HousingBuildingRow | HousingBuildingRow[] | null
  }> | null
}

interface OccupancyRow {
  contracts: ContractRow | ContractRow[] | null
}

const CONTRACT_SELECT = `
  id,
  tenant_id,
  building_id,
  contract_code,
  start_date,
  end_date,
  monthly_rent,
  deposit,
  payment_due_day,
  occupant_count,
  discount_amount,
  surcharge_amount,
  status,
  tenants(full_name),
  rooms!inner(room_number, buildings!inner(name, payment_due_day))
`

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value
}

function primaryName(row: ContractRow): string | null {
  return one(row.tenants)?.full_name ?? null
}

function contextFromContract(
  row: ContractRow,
  assignmentRole: TenantHousingContext['assignmentRole'],
): TenantHousingContext {
  const name = primaryName(row)
  return {
    contractId: row.id,
    buildingId: row.building_id,
    primaryTenantId: row.tenant_id,
    assignmentRole,
    primaryTenantName: name,
    contract: mapTenantContractSummary(row as never, assignmentRole, name),
  }
}

// PostgREST/Postgres "unknown column": the contact migration is not applied yet.
function isMissingContactColumn(error: { code?: string, message?: string }): boolean {
  return error.code === '42703'
    || error.code === 'PGRST204'
    || (/management_contact_\w+/.test(error.message ?? '') && /does not exist|could not find/i.test(error.message ?? ''))
}

/**
 * Reads the published management contact separately from the contract query so the portal
 * keeps working whether or not 20261206090000_building_management_contact.sql is applied.
 * Display-only: housing/scope resolution never calls it.
 */
async function loadManagementContact(
  event: H3Event,
  buildingId: string,
): Promise<TenantContractSummary['managementContact']> {
  const { data, error } = await db(event)
    .from('buildings')
    .select('management_contact_phone, management_contact_zalo' as never)
    .eq('id', buildingId)
    .maybeSingle()

  if (error) {
    if (isMissingContactColumn(error)) return null
    throwDbError(error, 'tenantPortal.housing.managementContact')
  }
  const row = data as unknown as ManagementContactRow | null
  const phone = row?.management_contact_phone ?? null
  const zalo = row?.management_contact_zalo ?? null
  return phone || zalo ? { phone, zalo } : null
}

async function resolveContractUncached(
  event: H3Event,
  tenantId: string,
  today: string,
): Promise<TenantHousingContext | null> {
  const { data: primary, error: primaryError } = await db(event)
    .from('contracts')
    .select(CONTRACT_SELECT)
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .lte('start_date', today)
    .gte('end_date', today)
    .order('start_date', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (primaryError) throwDbError(primaryError, 'tenantPortal.housing.resolveActive.primary')
  if (primary) return contextFromContract(primary as unknown as ContractRow, 'primary')

  const { data: occupancy, error: occupancyError } = await db(event)
    .from('contract_occupants')
    .select(`contracts!inner(${CONTRACT_SELECT})`)
    .eq('tenant_id', tenantId)
    .lte('move_in_date', today)
    .is('move_out_date', null)
    .eq('contracts.status', 'active')
    .lte('contracts.start_date', today)
    .gte('contracts.end_date', today)
    .order('move_in_date', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (occupancyError) throwDbError(occupancyError, 'tenantPortal.housing.resolveActive.roommate')
  const contract = one((occupancy as unknown as OccupancyRow | null)?.contracts ?? null)
  return contract ? contextFromContract(contract, 'roommate') : null
}

async function listRoomMembers(event: H3Event, contractId: string, today: string): Promise<TenantRoomMemberRow[]> {
  const { data, error } = await db(event)
    .from('contract_occupants')
    .select('id, tenant_id, role, move_in_date, tenants(full_name)')
    .eq('contract_id', contractId)
    .lte('move_in_date', today)
    .is('move_out_date', null)
    .order('move_in_date', { ascending: true })
    .limit(20)
  if (error) throwDbError(error, 'tenantPortal.housing.roomMembers')
  return (data ?? []) as unknown as TenantRoomMemberRow[]
}

export const TenantHousingRepository = {
  loadManagementContact,
  listRoomMembers,

  async resolveActive(
    event: H3Event,
    tenantId: string,
    today: string,
  ): Promise<TenantHousingContext | null> {
    const target = event as H3Event & { context?: H3Event['context'] }
    const context = target.context ?? (target.context = {} as H3Event['context'])
    const cache = context.__tenantHousing ??= new Map()
    const key = `${tenantId}:${today}`
    const existing = cache.get(key)
    if (existing) return existing

    const lookup = resolveContractUncached(event, tenantId, today)
    cache.set(key, lookup)
    try {
      return await lookup
    }
    catch (error) {
      cache.delete(key)
      throw error
    }
  },
}
