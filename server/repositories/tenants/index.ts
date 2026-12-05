import { isTenantCodeViolation, throwIfTenantIdentityViolation, throwTenantCodeConflict, type TenantIdentityField } from './identity-errors'
import { db as serverSupabaseClient } from '../../utils/db'
import type { H3Event } from 'h3'
import type { Tenant, TenantStatus } from '~/types/tenants'
import type { TenantCreateInput, TenantUpdateInput } from '~/utils/validators/tenants'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import { mapTenant } from '~/utils/mappers/tenants'
import { isUuid } from '~/utils/format/slug'
import { nameInitialsFromFullName } from '~/utils/format/codes'

export type { TenantIdentityField } from './identity-errors'
export interface TenantIdentityMatch { tenantId: string; field: TenantIdentityField; value: string }

export interface TenantAccessFacts {
  activeBuildingIds: string[]
  historicalBuildingIds: string[]
  everContracted: boolean
}

export interface TenantFilters {
  q?: string
  match_ids?: string[] | null
  building_id?: string
  buildingIds?: string[] | null
  include_ids?: string[]
  sensitive_search_ids?: string[]
  contract_state?: 'with_contract' | 'without_contract'
  status?: TenantStatus[]
  sort?: 'full_name' | 'created_at' | 'code'
  order?: 'asc' | 'desc'
  page?: number
  limit?: number
  active_scope_only?: boolean
  available?: boolean
  excludeContractId?: string
}

interface TenantAssignment {
  contractId: string
  roomId: string
  roomNumber: string
  buildingId: string
  buildingName: string
  buildingSlug: string | null
  assignmentRole: 'primary' | 'roommate'
  primaryTenantName: string | null
}

interface ContractAssignmentRow {
  id: string
  tenant_id: string
  room_id: string
  building_id: string
  rooms: {
    room_number?: string | null
    buildings?: { name?: string | null; slug?: string | null } | null
  } | null
}

interface TenantIdImagePathUpdate {
  id_card_front_path?: string | null
  id_card_back_path?: string | null
}

// Same-initials creates race on `tenants_code_uq`, which Postgres checks before the identity
// indexes; retrying with a fresh code surfaces the real identity conflict (or succeeds).
const TENANT_CODE_ATTEMPTS = 3

function tenantInsertPayload(input: TenantCreateInput) {
  return {
    full_name: input.full_name,
    phone: input.phone,
    email: input.email ?? null,
    id_number: input.id_number ?? null,
    date_of_birth: input.date_of_birth ?? null,
    permanent_address: input.permanent_address ?? null,
    notes: input.notes ?? null,
    gender: input.gender ?? null,
    occupation: input.occupation ?? null,
    id_issued_date: input.id_issued_date ?? null,
    id_issued_place: input.id_issued_place ?? null,
    id_card_front_path: null,
    id_card_back_path: null,
    emergency_contact_name: input.emergency_contact_name ?? null,
    emergency_contact_phone: input.emergency_contact_phone ?? null,
  }
}

function sequenceFromTenantCode(prefix: string, code: string): number {
  if (!code.startsWith(`${prefix}-`)) return 0
  const sequence = Number(code.slice(prefix.length + 1))
  return Number.isInteger(sequence) ? sequence : 0
}

async function buildUniqueTenantCode(
  event: H3Event,
  fullName: string,
  createdAt: string,
): Promise<string> {
  const client = await serverSupabaseClient(event)
  const initials = nameInitialsFromFullName(fullName) || 'kh'
  const year = new Date(createdAt).getUTCFullYear()
  const prefix = `${initials}-${year}`

  const { data, error } = await client
    .from('tenants')
    .select('code')
    .ilike('code', `${prefix}-%`)

  if (error) throwDbError(error, 'tenants.buildUniqueTenantCode')

  const used = new Set((data ?? []).map(row => row.code).filter(Boolean))
  let next = (data ?? []).reduce((max, row) => {
    if (!row.code?.startsWith(`${prefix}-`)) return max
    const seq = Number(row.code.slice(prefix.length + 1))
    return Number.isFinite(seq) && seq > max ? seq : max
  }, 0) + 1

  while (used.has(`${prefix}-${String(next).padStart(4, '0')}`)) next++
  return `${prefix}-${String(next).padStart(4, '0')}`
}

async function loadActiveAssignments(event: H3Event): Promise<Map<string, TenantAssignment>> {
  const client = await serverSupabaseClient(event)
  const { data: contracts, error: contractError } = await client
    .from('contracts')
    .select('id, tenant_id, room_id, building_id, rooms(room_number, buildings(name, slug))')
    .eq('status', 'active')

  if (contractError) throwDbError(contractError, 'tenants.loadActiveAssignments.contracts')

  const assignments = new Map<string, TenantAssignment>()
  const activeContracts = contracts ?? []
  const primaryTenantIds = [...new Set(activeContracts.map(contract => contract.tenant_id))]
  const primaryTenantNameMap = new Map<string, string>()

  if (primaryTenantIds.length > 0) {
    const { data: primaryTenants, error: primaryTenantError } = await client
      .from('tenants')
      .select('id, full_name')
      .in('id', primaryTenantIds)

    if (primaryTenantError) throwDbError(primaryTenantError, 'tenants.loadActiveAssignments.primaryTenants')

    for (const tenant of primaryTenants ?? []) {
      if (tenant.id && tenant.full_name) primaryTenantNameMap.set(tenant.id, tenant.full_name)
    }
  }

  for (const contract of activeContracts) {
    const room = contract.rooms as { room_number?: string | null; buildings?: { name?: string | null; slug?: string | null } | null } | null
    assignments.set(contract.tenant_id, {
      contractId: contract.id,
      roomId: contract.room_id,
      roomNumber: room?.room_number ?? '',
      buildingId: contract.building_id,
      buildingName: room?.buildings?.name ?? '',
      buildingSlug: room?.buildings?.slug ?? null,
      assignmentRole: 'primary',
      primaryTenantName: null,
    })
  }

  if (activeContracts.length === 0) return assignments

  const { data: occupants, error: occupantError } = await client
    .from('contract_occupants')
    .select('tenant_id, contract_id')
    .is('move_out_date', null)
    .in('contract_id', activeContracts.map(contract => contract.id))

  if (occupantError) throwDbError(occupantError, 'tenants.loadActiveAssignments.occupants')

  const contractById = new Map(activeContracts.map(contract => [contract.id, contract]))
  for (const occupant of occupants ?? []) {
    const contract = contractById.get(occupant.contract_id)
    if (!contract || assignments.has(occupant.tenant_id)) continue
    const room = contract.rooms as { room_number?: string | null; buildings?: { name?: string | null; slug?: string | null } | null } | null
    assignments.set(occupant.tenant_id, {
      contractId: contract.id,
      roomId: contract.room_id,
      roomNumber: room?.room_number ?? '',
      buildingId: contract.building_id,
      buildingName: room?.buildings?.name ?? '',
      buildingSlug: room?.buildings?.slug ?? null,
      assignmentRole: 'roommate',
      primaryTenantName: primaryTenantNameMap.get(contract.tenant_id) ?? null,
    })
  }

  return assignments
}

async function findTenantIdsForBuildings(event: H3Event, buildingIds: string[]): Promise<string[]> {
  if (buildingIds.length === 0) return []

  const client = await serverSupabaseClient(event)
  const { data: contracts, error: contractError } = await client
    .from('contracts')
    .select('id, tenant_id')
    .in('building_id', buildingIds)

  if (contractError) throwDbError(contractError, 'tenants.findTenantIdsForBuildings.contracts')

  const contractIds = (contracts ?? []).map(contract => contract.id)
  const primaryTenantIds = (contracts ?? []).map(contract => contract.tenant_id)
  let occupantTenantIds: string[] = []

  if (contractIds.length > 0) {
    const { data: occupants, error: occupantError } = await client
      .from('contract_occupants')
      .select('tenant_id')
      .in('contract_id', contractIds)

    if (occupantError) throwDbError(occupantError, 'tenants.findTenantIdsForBuildings.occupants')
    occupantTenantIds = (occupants ?? []).map(occupant => occupant.tenant_id)
  }

  return [...new Set([...primaryTenantIds, ...occupantTenantIds])]
}

const ACCESS_FACT_PAGE_SIZE = 1000
const ACCESS_FACT_TENANT_BATCH_SIZE = 100

async function collectAccessFactRows<T>(
  loadPage: (offset: number) => PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>,
  context: string,
): Promise<T[]> {
  const rows: T[] = []
  let total: number | null = null
  while (true) {
    const { data, count, error } = await loadPage(rows.length)
    if (error) throwDbError(error, context)
    // A short page can be the configured Data API cap, not the end of history.
    // Require a consistent exact count and advance by the actual returned size.
    if (!data || count === null || !Number.isSafeInteger(count) || count < 0
      || (total !== null && count !== total)
      || rows.length + data.length > count
      || (data.length === 0 && rows.length < count)) {
      throwDbError(new Error('Incomplete tenant relationship facts'), context)
    }
    total = count
    rows.push(...data)
    if (rows.length === total) return rows
  }
}

const ACTIVE_ID_PAGE_SIZE = 1000

export async function resolveScopedTenantIds(
  event: H3Event,
  scope: { buildingIds: string[], includeIds?: string[], activeScopeOnly?: boolean },
): Promise<string[]> {
  let tenantIds = await findTenantIdsForBuildings(event, scope.buildingIds)
  if (scope.activeScopeOnly) {
    const facts = await TenantRepository.findAccessFacts(event, tenantIds)
    tenantIds = tenantIds.filter(id => facts.get(id)?.activeBuildingIds.some(buildingId => scope.buildingIds.includes(buildingId)))
  }
  return [...new Set([...tenantIds, ...scope.includeIds ?? []])]
}

export const TenantRepository = {
  async findAccessFacts(event: H3Event, tenantIds: string[]): Promise<Map<string, TenantAccessFacts>> {
    const ids = [...new Set(tenantIds)]
    const facts = new Map(ids.map(id => [id, { activeBuildingIds: [] as string[], historicalBuildingIds: [] as string[], everContracted: false }]))
    if (!ids.length) return facts
    const client = await serverSupabaseClient(event)
    const add = (tenantId: string, buildingId: string | undefined, active: boolean) => {
      const fact = facts.get(tenantId)
      if (!fact) return
      fact.everContracted = true
      if (!buildingId) return
      fact.historicalBuildingIds.push(buildingId)
      if (active) fact.activeBuildingIds.push(buildingId)
    }
    for (let offset = 0; offset < ids.length; offset += ACCESS_FACT_TENANT_BATCH_SIZE) {
      const batch = ids.slice(offset, offset + ACCESS_FACT_TENANT_BATCH_SIZE)
      const [primary, occupants] = await Promise.all([
        collectAccessFactRows(pageOffset => client.from('contracts')
          .select('tenant_id, building_id, status', { count: 'exact' })
          .in('tenant_id', batch).order('id', { ascending: true })
          .range(pageOffset, pageOffset + ACCESS_FACT_PAGE_SIZE - 1), 'tenants.findAccessFacts.primary'),
        collectAccessFactRows(pageOffset => client.from('contract_occupants')
          .select('tenant_id, move_out_date, contracts!inner(building_id)', { count: 'exact' })
          .in('tenant_id', batch).order('id', { ascending: true })
          .range(pageOffset, pageOffset + ACCESS_FACT_PAGE_SIZE - 1), 'tenants.findAccessFacts.occupants'),
      ])
      for (const row of primary) add(row.tenant_id, row.building_id, row.status === 'active')
      for (const row of occupants) {
        const contract = row.contracts as { building_id?: string } | null
        add(row.tenant_id, contract?.building_id, row.move_out_date === null)
      }
    }
    for (const fact of facts.values()) {
      fact.activeBuildingIds = [...new Set(fact.activeBuildingIds)].sort()
      fact.historicalBuildingIds = [...new Set(fact.historicalBuildingIds)].sort()
    }
    return facts
  },
  async findIdentityMatches(
    event: H3Event,
    input: { phones: string[]; idNumbers: string[]; excludeId?: string },
  ): Promise<TenantIdentityMatch[]> {
    const phones = [...new Set(input.phones)]
    const idNumbers = [...new Set(input.idNumbers)]
    if (!phones.length && !idNumbers.length) return []
    const client = await serverSupabaseClient(event)
    const phoneQuery = () => {
      const query = client.from('tenants').select('id, phone').in('phone', phones)
      return input.excludeId ? query.neq('id', input.excludeId) : query
    }
    const idQuery = () => {
      const query = client.from('tenants').select('id, id_number').in('id_number', idNumbers)
      return input.excludeId ? query.neq('id', input.excludeId) : query
    }
    const [phoneResult, idResult] = await Promise.all([
      phones.length ? phoneQuery() : Promise.resolve({ data: [], error: null }),
      idNumbers.length ? idQuery() : Promise.resolve({ data: [], error: null }),
    ])
    if (phoneResult.error) throwDbError(phoneResult.error, 'tenants.findIdentityMatches.phones')
    if (idResult.error) throwDbError(idResult.error, 'tenants.findIdentityMatches.idNumbers')
    return [
      ...(phoneResult.data ?? []).map(row => ({ tenantId: row.id, field: 'phone' as const, value: row.phone })),
      ...(idResult.data ?? []).flatMap(row => row.id_number
        ? [{ tenantId: row.id, field: 'id_number' as const, value: row.id_number }]
        : []),
    ]
  },

  async insertMany(event: H3Event, inputs: TenantCreateInput[]): Promise<Tenant[]> {
    if (inputs.length === 0) return []
    const client = await serverSupabaseClient(event)
    const year = new Date().getUTCFullYear()
    for (let attempt = 1; ; attempt++) {
      const { data: existingCodes, error: codeError } = await client
        .from('tenants')
        .select('code')
        .like('code', `%-${year}-%`)
      if (codeError) throwDbError(codeError, 'tenants.insertMany.codes')

      const nextByPrefix = new Map<string, number>()
      for (const row of existingCodes ?? []) {
        if (!row.code) continue
        const prefix = row.code.replace(/-\d+$/, '')
        const sequence = sequenceFromTenantCode(prefix, row.code)
        nextByPrefix.set(prefix, Math.max(nextByPrefix.get(prefix) ?? 0, sequence + 1))
      }
      const payloads = inputs.map((input) => {
        const initials = nameInitialsFromFullName(input.full_name) || 'kh'
        const prefix = `${initials}-${year}`
        const next = nextByPrefix.get(prefix) ?? 1
        nextByPrefix.set(prefix, next + 1)
        return { code: `${prefix}-${String(next).padStart(4, '0')}`, ...tenantInsertPayload(input) }
      })
      const { data, error } = await client.from('tenants').insert(payloads as never).select()
      if (!error) return (data ?? []).map(mapTenant)
      throwIfTenantIdentityViolation(error)
      if (!isTenantCodeViolation(error)) throwDbError(error, 'tenants.insertMany')
      if (attempt >= TENANT_CODE_ATTEMPTS) throwTenantCodeConflict()
    }
  },
  async findAll(
    event: H3Event,
    filters: TenantFilters = {},
  ): Promise<{ items: Tenant[]; total: number }> {
    if (filters.buildingIds && filters.buildingIds.length === 0 && !filters.include_ids?.length) {
      return { items: [], total: 0 }
    }

    const client = await serverSupabaseClient(event)
    const page = filters.page ?? 1
    const limit = filters.limit ?? 20
    const { from, to } = calculatePaginationBounds(page, limit)
    const sort = filters.sort ?? 'full_name'
    const order = filters.order ?? 'asc'
    const ascending = order === 'asc'

    let query = client
      .from('tenants')
      .select('*', { count: 'exact' })
      .order(sort, { ascending })
      .range(from, to)

    const activeAssignments = await loadActiveAssignments(event)
    const occupiedIds = [...activeAssignments.keys()]

    const effectiveBuildingIds = filters.building_id
      ? [filters.building_id]
      : filters.buildingIds

    if (effectiveBuildingIds) {
      const includeIds = !filters.building_id ? (filters.include_ids ?? []) : []
      const scopedTenantIds = await resolveScopedTenantIds(event, {
        buildingIds: effectiveBuildingIds,
        includeIds,
        activeScopeOnly: filters.active_scope_only,
      })
      if (scopedTenantIds.length === 0) {
        return { items: [], total: 0 }
      }

      query = query.in('id', scopedTenantIds)
    }

    if (filters.match_ids) {
      if (filters.match_ids.length === 0) return { items: [], total: 0 }
      query = query.in('id', filters.match_ids)
    }
    else if (filters.q) {
      const term = filters.q.trim().replace(/[,()]/g, '')
      const safeSearch = `full_name.ilike.%${term}%,phone.ilike.%${term}%,code.ilike.%${term}%`
      const sensitiveSearch = `email.ilike.%${term}%,id_number.ilike.%${term}%`
      const fullIds = filters.sensitive_search_ids
      query = query.or(fullIds === undefined
        ? `${safeSearch},${sensitiveSearch}`
        : fullIds.length
          ? `${safeSearch},and(id.in.(${fullIds.join(',')}),or(${sensitiveSearch}))`
          : safeSearch)

    }

    if (filters.status && filters.status.length > 0) {
      query = query.in('status', filters.status)
    }
    else {
      query = query.neq('status', 'archived')
    }

    if (filters.contract_state === 'with_contract') {
      if (occupiedIds.length === 0) return { items: [], total: 0 }
      query = query.in('id', occupiedIds)
    }
    else if (filters.contract_state === 'without_contract' && occupiedIds.length > 0) {
      query = query.not('id', 'in', `(${occupiedIds.join(',')})`)
    }

    if (filters.available) {
      // Exclude tenants who are primary on another active contract
      let primaryQuery = client.from('contracts').select('tenant_id').eq('status', 'active')
      if (filters.excludeContractId) primaryQuery = primaryQuery.neq('id', filters.excludeContractId)
      const { data: primaryContracts } = await primaryQuery
      const primaryIds = (primaryContracts ?? []).map((c) => c.tenant_id)

      // Exclude tenants who are active occupants in another contract
      let occupantQuery = client.from('contract_occupants').select('tenant_id').is('move_out_date', null)
      if (filters.excludeContractId) occupantQuery = occupantQuery.neq('contract_id', filters.excludeContractId)
      const { data: activeOccupants } = await occupantQuery
      const occupantIds = (activeOccupants ?? []).map((o) => o.tenant_id)

      const occupiedIds = [...new Set([...primaryIds, ...occupantIds])]
      if (occupiedIds.length > 0) {
        query = query.not('id', 'in', `(${occupiedIds.join(',')})`)
      }
    }

    const { data, error, count } = await query
    if (error) throwDbError(error, 'tenants.findAll')
    return {
      items: (data ?? []).map((row) => {
        const tenant = mapTenant(row)
        const activeAssignment = activeAssignments.get(tenant.id) ?? null
        return {
          ...tenant,
          hasActiveContract: Boolean(activeAssignment),
          activeAssignment,
        }
      }),
      total: count ?? 0,
    }
  },

  async findById(event: H3Event, id: string): Promise<Tenant | null> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('tenants')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (error) throwDbError(error, 'tenants.findById')
    return data ? mapTenant(data) : null
  },

  async findByIds(event: H3Event, ids: string[]): Promise<Tenant[]> {
    // A non-UUID value would make Postgres reject the whole query; treat it as a missing tenant.
    const uuids = [...new Set(ids.filter(isUuid))]
    if (uuids.length === 0) return []
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('tenants')
      .select('*')
      .in('id', uuids)

    if (error) throwDbError(error, 'tenants.findByIds')
    return (data ?? []).map(mapTenant)
  },

  /** Public wrapper over the building→tenant resolver for scope filtering. */
  async findTenantIdsForBuildings(event: H3Event, buildingIds: string[]): Promise<string[]> {
    return findTenantIdsForBuildings(event, buildingIds)
  },

  resolveScopedTenantIds,

  async findAllActiveIds(event: H3Event): Promise<string[]> {
    const client = await serverSupabaseClient(event)
    const ids: string[] = []
    // Advance by the returned size and stop on an empty page: the Data API row cap may be below the page size.
    while (true) {
      const { data, error } = await client.from('tenants').select('id')
        .neq('status', 'archived').order('id', { ascending: true })
        .range(ids.length, ids.length + ACTIVE_ID_PAGE_SIZE - 1)
      if (error) throwDbError(error, 'tenants.findAllActiveIds')
      if (!data || data.length === 0) return ids
      ids.push(...data.map((row: { id: string }) => row.id))
    }
  },

  async findUnassignedTenantIds(event: H3Event): Promise<string[]> {
    const client = await serverSupabaseClient(event)
    const { data: contracts, error: contractError } = await client
      .from('contracts')
      .select('id, tenant_id')

    if (contractError) throwDbError(contractError, 'tenants.findUnassignedTenantIds.contracts')

    const contractIds = (contracts ?? []).map(contract => contract.id)
    const assignedTenantIds = new Set((contracts ?? []).map(contract => contract.tenant_id))

    if (contractIds.length > 0) {
      const { data: occupants, error: occupantError } = await client
        .from('contract_occupants')
        .select('tenant_id')
        .in('contract_id', contractIds)

      if (occupantError) throwDbError(occupantError, 'tenants.findUnassignedTenantIds.occupants')
      for (const occupant of occupants ?? []) assignedTenantIds.add(occupant.tenant_id)
    }

    const { data: tenants, error: tenantError } = await client
      .from('tenants')
      .select('id')

    if (tenantError) throwDbError(tenantError, 'tenants.findUnassignedTenantIds.tenants')
    return (tenants ?? [])
      .filter(tenant => !assignedTenantIds.has(tenant.id))
      .map(tenant => tenant.id)
  },

  async hasContractInBuildings(
    event: H3Event,
    tenantId: string,
    buildingIds: string[],
  ): Promise<boolean> {
    const tenantIds = await findTenantIdsForBuildings(event, buildingIds)
    return tenantIds.includes(tenantId)
  },

  async wasCreatedByActor(event: H3Event, tenantId: string, actorId: string): Promise<boolean> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('audit_events')
      .select('id')
      .eq('entity_type', 'tenant')
      .eq('entity_id', tenantId)
      .eq('action', AUDIT_ACTIONS.TENANT_CREATED)
      .eq('actor_id', actorId)
      .limit(1)
      .maybeSingle()

    if (error) throwDbError(error, 'tenants.wasCreatedByActor')
    return Boolean(data)
  },

  async findCreatedTenantIdsByActor(event: H3Event, actorId: string): Promise<string[]> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('audit_events')
      .select('entity_id')
      .eq('entity_type', 'tenant')
      .eq('action', AUDIT_ACTIONS.TENANT_CREATED)
      .eq('actor_id', actorId)
      .not('entity_id', 'is', null)

    if (error) throwDbError(error, 'tenants.findCreatedTenantIdsByActor')

    return [...new Set((data ?? []).map(row => row.entity_id).filter((id): id is string => Boolean(id)))]
  },

  async insert(event: H3Event, input: TenantCreateInput): Promise<Tenant> {
    const client = await serverSupabaseClient(event)
    for (let attempt = 1; ; attempt++) {
      const code = await buildUniqueTenantCode(event, input.full_name, new Date().toISOString())
      const { data, error } = await client
        .from('tenants')
        .insert({ code, ...tenantInsertPayload(input) } as never)
        .select()
        .single()
      if (!error) return mapTenant(data)
      throwIfTenantIdentityViolation(error)
      if (!isTenantCodeViolation(error)) throwDbError(error, 'tenants.insert')
      if (attempt >= TENANT_CODE_ATTEMPTS) throwTenantCodeConflict()
    }
  },

  async update(event: H3Event, id: string, input: TenantUpdateInput): Promise<Tenant> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('tenants')
      .update({
        ...(input.full_name !== undefined && { full_name: input.full_name }),
        ...(input.phone !== undefined && { phone: input.phone }),
        ...(input.email !== undefined && { email: input.email }),
        ...(input.id_number !== undefined && { id_number: input.id_number }),
        ...(input.date_of_birth !== undefined && { date_of_birth: input.date_of_birth }),
        ...(input.permanent_address !== undefined && { permanent_address: input.permanent_address }),
        ...(input.notes !== undefined && { notes: input.notes }),
        ...(input.gender !== undefined && { gender: input.gender }),
        ...(input.occupation !== undefined && { occupation: input.occupation }),
        ...(input.id_issued_date !== undefined && { id_issued_date: input.id_issued_date }),
        ...(input.id_issued_place !== undefined && { id_issued_place: input.id_issued_place }),
        ...(input.emergency_contact_name !== undefined && { emergency_contact_name: input.emergency_contact_name }),
        ...(input.emergency_contact_phone !== undefined && { emergency_contact_phone: input.emergency_contact_phone }),
      })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      throwIfTenantIdentityViolation(error)
      throwDbError(error, 'tenants.update')
    }
    return mapTenant(data)
  },

  async updateIdImagePath(
    event: H3Event,
    id: string,
    side: 'front' | 'back',
    path: string | null,
  ): Promise<Tenant> {
    const client = await serverSupabaseClient(event)
    const payload: TenantIdImagePathUpdate = side === 'front'
      ? { id_card_front_path: path }
      : { id_card_back_path: path }

    const { data, error } = await client
      .from('tenants')
      .update(payload as never)
      .eq('id', id)
      .select()
      .single()

    if (error) throwDbError(error, 'tenants.updateIdImagePath')
    return mapTenant(data)
  },

  async remove(event: H3Event, id: string): Promise<void> {
    const client = await serverSupabaseClient(event)
    const { error } = await client.from('tenants').delete().eq('id', id)
    if (error) throwDbError(error, 'tenants.remove')
  },

  async findByIdentifier(event: H3Event, identifier: string): Promise<Tenant | null> {
    const client = await serverSupabaseClient(event)
    const column = isUuid(identifier) ? 'id' : 'code'
    const { data, error } = await client
      .from('tenants')
      .select('*')
      .eq(column, identifier)
      .maybeSingle()

    if (error) throwDbError(error, 'tenants.findByIdentifier')
    return data ? mapTenant(data) : null
  },

  async findActiveAssignmentByTenantId(event: H3Event, tenantId: string): Promise<TenantAssignment | null> {
    const client = await serverSupabaseClient(event)

    const { data: primaryContract, error: primaryError } = await client
      .from('contracts')
      .select('id, tenant_id, room_id, building_id, rooms(room_number, buildings(name, slug))')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle()

    if (primaryError) throwDbError(primaryError, 'tenants.findActiveAssignmentByTenantId.primary')

    if (primaryContract) {
      const room = primaryContract.rooms as ContractAssignmentRow['rooms']
      return {
        contractId: primaryContract.id,
        roomId: primaryContract.room_id,
        roomNumber: room?.room_number ?? '',
        buildingId: primaryContract.building_id,
        buildingName: room?.buildings?.name ?? '',
        buildingSlug: room?.buildings?.slug ?? null,
        assignmentRole: 'primary',
        primaryTenantName: null,
      }
    }

    const { data: occupancy, error: occupancyError } = await client
      .from('contract_occupants')
      .select('contract_id, contracts!inner(id, tenant_id, room_id, building_id, status, rooms(room_number, buildings(name, slug)))')
      .eq('tenant_id', tenantId)
      .is('move_out_date', null)
      .limit(1)
      .maybeSingle()

    if (occupancyError) throwDbError(occupancyError, 'tenants.findActiveAssignmentByTenantId.occupancy')

    const contract = occupancy?.contracts as ContractAssignmentRow | null | undefined
    if (!contract || contract.tenant_id === tenantId) return null

    const { data: primaryTenant, error: primaryTenantError } = await client
      .from('tenants')
      .select('full_name')
      .eq('id', contract.tenant_id)
      .limit(1)
      .maybeSingle()

    if (primaryTenantError) throwDbError(primaryTenantError, 'tenants.findActiveAssignmentByTenantId.primaryTenant')

    const room = contract.rooms as ContractAssignmentRow['rooms']
    return {
      contractId: contract.id,
      roomId: contract.room_id,
      roomNumber: room?.room_number ?? '',
      buildingId: contract.building_id,
      buildingName: room?.buildings?.name ?? '',
      buildingSlug: room?.buildings?.slug ?? null,
      assignmentRole: 'roommate',
      primaryTenantName: primaryTenant?.full_name ?? null,
    }
  },

  async countActiveContractsForTenant(event: H3Event, tenantId: string): Promise<number> {
    const client = await serverSupabaseClient(event)
    const { count, error } = await client
      .from('contracts')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
    if (error) throwDbError(error, 'tenants.countActiveContractsForTenant')
    return count ?? 0
  },

  async countActiveOccupanciesForTenant(event: H3Event, tenantId: string): Promise<number> {
    const client = await serverSupabaseClient(event)
    const { count, error } = await client
      .from('contract_occupants')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .is('move_out_date', null)
    if (error) throwDbError(error, 'tenants.countActiveOccupanciesForTenant')
    return count ?? 0
  },

  async findActiveBuildingIdForTenant(event: H3Event, tenantId: string): Promise<string | null> {
    const client = await serverSupabaseClient(event)

    const { data: primaryContract, error: primaryError } = await client
      .from('contracts')
      .select('building_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (primaryError) throwDbError(primaryError, 'tenants.findActiveBuildingIdForTenant.primary')
    if (primaryContract?.building_id) return primaryContract.building_id

    const { data: occupancy, error: occupancyError } = await client
      .from('contract_occupants')
      .select('contracts!inner(building_id)')
      .eq('tenant_id', tenantId)
      .is('move_out_date', null)
      .limit(1)
      .maybeSingle()

    if (occupancyError) throwDbError(occupancyError, 'tenants.findActiveBuildingIdForTenant.occupancy')
    const contract = occupancy?.contracts as { building_id?: string | null } | null | undefined
    return contract?.building_id ?? null
  },

  async softArchive(event: H3Event, id: string): Promise<Tenant> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('tenants')
      .update({ status: 'archived' })
      .eq('id', id)
      .select()
      .single()

    if (error) throwDbError(error, 'tenants.softArchive')
    return mapTenant(data)
  },

  async setStatus(event: H3Event, id: string, status: TenantStatus): Promise<Tenant> {
    const client = await serverSupabaseClient(event)
    const { data, error } = await client
      .from('tenants')
      .update({ status })
      .eq('id', id)
      .select()
      .single()

    if (error) throwDbError(error, 'tenants.setStatus')
    return mapTenant(data)
  },
}
