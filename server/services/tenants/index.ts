import type { H3Event } from 'h3'
import { randomUUID } from 'node:crypto'
import type { AuthUser } from '~/types/auth'
import type { Tenant } from '~/types/tenants'
import type {
  TenantBulkActionInput,
  TenantBulkCreateInput,
  TenantBulkCreateRowInput,
  TenantCreateInput,
  TenantIdImageSideInput,
  TenantUpdateInput,
} from '~/utils/validators/tenants'
import { tenantCreateSchema } from '~/utils/validators/tenants'
import { TenantRepository, type TenantFilters } from '../../repositories/tenants'
import { TenantIdentityUniqueViolation } from '../../repositories/tenants/identity-errors'
import { TENANT_IDENTITY_CONFLICT_MESSAGE, TenantIdentityConflictService } from './identity-conflict'
import { redactTenantAuditData } from '../../utils/tenant-audit-redaction'
import { TenantAuthorizationService } from './authorization'
import { TenantBulkStatusRepository } from '../../repositories/tenants/bulk-status'
import { BulkActionRepository } from '../../repositories/bulk-actions'
import { BuildingRepository } from '../../repositories/buildings'
import { canDeleteMasterData, getVisibleBuildingIds } from '../../utils/scope'
import { AuditService } from '../audit'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import { db } from '../../utils/db'
import { SIGNED_URL_TTL } from '../../utils/signed-url-policy'
import { throwValidationError } from '../../utils/errors'
import { TenantAccountLinkRepository } from '../../repositories/tenant-portal/account-links'
import { AuditOperationService } from '../audit-operations'
import { listMatchIds } from '../../utils/list-match'

const TENANT_ID_IMAGE_BUCKET = 'tenant-id-images'
const MAX_TENANT_ID_IMAGE_BYTES = 5 * 1024 * 1024
const TENANT_ID_IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

async function signedTenantIdImageUrl(event: H3Event, path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const { data, error } = await db(event)
    .storage
    .from(TENANT_ID_IMAGE_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL.identityImage)
  if (error) throw createError({ statusCode: 500, message: error.message })
  return data.signedUrl
}

async function withSignedTenantIdImages(event: H3Event, tenant: Tenant): Promise<Tenant> {
  const [idCardFrontSignedUrl, idCardBackSignedUrl] = await Promise.all([
    signedTenantIdImageUrl(event, tenant.idCardFrontPath),
    signedTenantIdImageUrl(event, tenant.idCardBackPath),
  ])

  return {
    ...tenant,
    idCardFrontSignedUrl,
    idCardBackSignedUrl,
  }
}

export interface TenantBulkResult {
  succeeded: string[]
  failed: { id: string; reason: string }[]
}

export interface TenantBulkCreateFailure {
  line: number
  reason: 'validation_error' | 'duplicate_in_file' | 'duplicate_id_number' | 'duplicate_phone_in_file' | 'duplicate_phone' | 'identity_conflict' | 'unexpected_error'
  message: string
  fieldErrors?: Record<string, string[]>
}

export interface TenantBulkCreateResult {
  created: Tenant[]
  failed: TenantBulkCreateFailure[]
}

function normalizeBulkCreateRow(row: TenantBulkCreateRowInput): TenantCreateInput {
  const trimOrNull = (v: string | null | undefined): string | null => {
    if (v === null || v === undefined) return null
    const t = v.trim()
    return t === '' ? null : t
  }

  const genderRaw = trimOrNull(row.gender)
  const gender = genderRaw === 'male' || genderRaw === 'female' || genderRaw === 'other'
    ? genderRaw
    : null

  return {
    full_name: trimOrNull(row.full_name) ?? '',
    phone: trimOrNull(row.phone) ?? '',
    email: trimOrNull(row.email),
    id_number: trimOrNull(row.id_number),
    date_of_birth: trimOrNull(row.date_of_birth),
    permanent_address: trimOrNull(row.permanent_address),
    notes: trimOrNull(row.notes),
    gender,
    occupation: trimOrNull(row.occupation),
    id_issued_date: trimOrNull(row.id_issued_date),
    id_issued_place: trimOrNull(row.id_issued_place),
    emergency_contact_name: trimOrNull(row.emergency_contact_name),
    emergency_contact_phone: trimOrNull(row.emergency_contact_phone),
  }
}

function basicTenant(tenant: Tenant): Tenant {
  return { id: tenant.id, code: tenant.code, fullName: tenant.fullName, phone: tenant.phone, status: tenant.status, accessLevel: 'basic' }
}

function normalizeBulkReason(reason: string | null | undefined): string {
  return ['not_found', 'forbidden', 'conflict', 'has_active_contracts', 'has_active_occupancies'].includes(reason ?? '') ? reason! : 'unexpected_error'
}

interface TenantListScope {
  buildingId: string | undefined
  buildingIds: string[] | null
  includeIds: string[] | undefined
  activeScopeOnly: boolean
}

/** The building/include rules behind the tenant list; null when the requested building is out of scope. */
async function resolveTenantScope(event: H3Event, user: AuthUser, requestedBuilding?: string): Promise<TenantListScope | null> {
  let buildingId = requestedBuilding
  const buildingIds = await getVisibleBuildingIds(event, user)
  if (buildingId) {
    const building = await BuildingRepository.findByIdentifier(event, buildingId)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    if (buildingIds && !buildingIds.includes(building.id)) return null
    buildingId = building.id
  }

  let includeIds: string[] | undefined
  if (user.app_metadata.role === 'owner' && buildingIds && !buildingId) {
    const createdIds = await TenantRepository.findCreatedTenantIdsByActor(event, user.id)
    const facts = await TenantRepository.findAccessFacts(event, createdIds)
    includeIds = createdIds.filter(id => facts.get(id)?.everContracted === false)
  }
  else if (user.app_metadata.role === 'admin' && buildingIds !== null && !buildingId) {
    includeIds = await TenantRepository.findUnassignedTenantIds(event)
  }
  return { buildingId, buildingIds, includeIds, activeScopeOnly: user.app_metadata.role === 'owner' && !buildingId }
}

export const TenantService = {
  async list(
    event: H3Event,
    user: AuthUser,
    filters: TenantFilters,
  ): Promise<{ items: Tenant[]; total: number }> {
    requireCapability(user, 'tenants.read', 'Không có quyền xem danh sách khách thuê')
    const scope = await resolveTenantScope(event, user, filters.building_id)
    if (!scope) return { items: [], total: 0 }
    const { buildingId, buildingIds, includeIds } = scope

    let sensitiveSearchIds: string[] | undefined
    if (filters.q && user.app_metadata.role !== 'admin') {
      const candidateIds = await TenantRepository.findTenantIdsForBuildings(event, buildingId ? [buildingId] : buildingIds ?? [])
      const contexts = await TenantAuthorizationService.resolveAccessMany(event, user, [...new Set([...candidateIds, ...includeIds ?? []])])
      sensitiveSearchIds = [...contexts].filter(([, context]) => context.level === 'full').map(([id]) => id)
    }

    const match_ids = await listMatchIds(event, user, 'tenant', filters.q, { sensitiveTenantIds: sensitiveSearchIds }) ?? undefined
    const result = await TenantRepository.findAll(event, {
      ...filters,
      match_ids,
      building_id: buildingId,
      buildingIds,
      include_ids: includeIds,
      sensitive_search_ids: sensitiveSearchIds,
      active_scope_only: scope.activeScopeOnly && !filters.available,
    })
    const contexts = await TenantAuthorizationService.resolveTenants(event, user, result.items)
    const items = result.items.flatMap((tenant) => {
      const context = contexts.get(tenant.id)
      if (!context || context.level === 'none') return []
      return [context.level === 'basic' ? basicTenant(tenant) : { ...tenant, accessLevel: 'full' as const }]
    })
    return { items, total: result.total }
  },

  async searchScope(event: H3Event, user: AuthUser): Promise<{ tenantIds: string[], fullTenantIds: string[] }> {
    requireCapability(user, 'tenants.read', 'Không có quyền xem danh sách khách thuê')
    const scope = await resolveTenantScope(event, user)
    if (!scope) return { tenantIds: [], fullTenantIds: [] }
    const candidates = scope.buildingIds === null
      ? await TenantRepository.findAllActiveIds(event)
      : await TenantRepository.resolveScopedTenantIds(event, { buildingIds: scope.buildingIds, includeIds: scope.includeIds, activeScopeOnly: scope.activeScopeOnly })
    if (candidates.length === 0) return { tenantIds: [], fullTenantIds: [] }
    if (user.app_metadata.role === 'admin') return { tenantIds: candidates, fullTenantIds: candidates }
    const contexts = await TenantAuthorizationService.resolveAccessMany(event, user, candidates)
    const visible = candidates.filter(id => (contexts.get(id)?.level ?? 'none') !== 'none')
    return { tenantIds: visible, fullTenantIds: visible.filter(id => contexts.get(id)?.level === 'full') }
  },

  async get(event: H3Event, user: AuthUser, id: string): Promise<Tenant> {
    const context = await TenantAuthorizationService.assertAccess(event, user, id, 'read_profile')
    const tenant = context.tenant
    if (context.level === 'basic') return basicTenant(tenant)
    const activeAssignment = await TenantRepository.findActiveAssignmentByTenantId(event, tenant.id)
    const signedTenant = await withSignedTenantIdImages(event, tenant)
    return {
      ...signedTenant,
      accessLevel: 'full',
      hasActiveContract: Boolean(activeAssignment),
      activeAssignment,
    }
  },

  async create(event: H3Event, user: AuthUser, input: TenantCreateInput): Promise<Tenant> {
    requireCapability(user, 'tenants.create', 'Không có quyền tạo khách thuê')
    const candidate = { phone: input.phone, idNumber: input.id_number ?? null }
    await TenantIdentityConflictService.assertAvailable(event, user, candidate, 'create')
    let result: Tenant
    try {
      result = await TenantRepository.insert(event, input)
    }
    catch (error) {
      if (error instanceof TenantIdentityUniqueViolation) {
        return TenantIdentityConflictService.rejectUniqueViolation(event, user, candidate, 'create')
      }
      throw error
    }
    const redacted = redactTenantAuditData(null, result)
    await AuditService.append(event, user, {
      building_id: null,
      action: AUDIT_ACTIONS.TENANT_CREATED,
      entity_type: 'tenant',
      entity_id: result.id,
      after_data: redacted.after,
    })
    return withSignedTenantIdImages(event, result)
  },

  async bulkCreate(
    event: H3Event,
    user: AuthUser,
    input: TenantBulkCreateInput,
  ): Promise<TenantBulkCreateResult> {
    requireCapability(user, 'tenants.create', 'Không có quyền tạo khách thuê')
    await TenantIdentityConflictService.assertWithinLimit(event, user)

    const created: Tenant[] = []
    const failed: TenantBulkCreateFailure[] = []
    const seenIdNumbers = new Set<string>()
    const seenPhones = new Set<string>()
    const valid: Array<{ line: number, data: TenantCreateInput }> = []

    for (const row of input.rows) {
      const parsed = tenantCreateSchema.safeParse(normalizeBulkCreateRow(row))
      if (!parsed.success) {
        failed.push({
          line: row.line,
          reason: 'validation_error',
          message: 'Dữ liệu dòng không hợp lệ',
          fieldErrors: parsed.error.flatten().fieldErrors,
        })
        continue
      }
      if (seenPhones.has(parsed.data.phone)) {
        failed.push({
          line: row.line,
          reason: 'duplicate_phone_in_file',
          message: 'Số điện thoại bị trùng trong file nhập',
          fieldErrors: { phone: ['Số điện thoại bị trùng trong file nhập'] },
        })
        continue
      }
      seenPhones.add(parsed.data.phone)
      if (parsed.data.id_number && seenIdNumbers.has(parsed.data.id_number)) {
        failed.push({
          line: row.line,
          reason: 'duplicate_in_file',
          message: 'Số CMND/CCCD bị trùng trong file nhập',
          fieldErrors: { id_number: ['Số CMND/CCCD bị trùng trong file nhập'] },
        })
        continue
      }
      if (parsed.data.id_number) seenIdNumbers.add(parsed.data.id_number)
      valid.push({ line: row.line, data: parsed.data })
    }

    const matches = await TenantRepository.findIdentityMatches(event, {
      phones: valid.map(item => item.data.phone),
      idNumbers: valid.flatMap(item => item.data.id_number ? [item.data.id_number] : []),
    })
    const { specific, generic } = await TenantIdentityConflictService.classify(event, user, matches, 'import')
    const valuesOf = (list: typeof matches, field: 'phone' | 'id_number') =>
      new Set(list.filter(match => match.field === field).map(match => match.value))
    const genericPhones = valuesOf(generic, 'phone')
    const genericIds = valuesOf(generic, 'id_number')
    const specificPhones = valuesOf(specific, 'phone')
    const specificIds = valuesOf(specific, 'id_number')
    let conflictRows = 0
    const insertable = valid.filter((item) => {
      const idNumber = item.data.id_number
      if (genericPhones.has(item.data.phone) || (idNumber && genericIds.has(idNumber))) {
        conflictRows++
        failed.push({ line: item.line, reason: 'identity_conflict', message: TENANT_IDENTITY_CONFLICT_MESSAGE })
        return false
      }
      if (specificPhones.has(item.data.phone)) {
        conflictRows++
        failed.push({
          line: item.line,
          reason: 'duplicate_phone',
          message: 'Số điện thoại đã tồn tại trong hệ thống',
          fieldErrors: { phone: ['Số điện thoại đã tồn tại trong hệ thống'] },
        })
        return false
      }
      if (idNumber && specificIds.has(idNumber)) {
        conflictRows++
        failed.push({
          line: item.line,
          reason: 'duplicate_id_number',
          message: 'Số CMND/CCCD đã tồn tại trong hệ thống',
          fieldErrors: { id_number: ['Số CMND/CCCD đã tồn tại trong hệ thống'] },
        })
        return false
      }
      return true
    })
    await TenantIdentityConflictService.recordConflicts(event, user, generic, 'import', conflictRows)

    if (insertable.length > 0) {
      try {
        created.push(...await TenantRepository.insertMany(event, insertable.map(item => item.data)))
      }
      catch {
        for (const item of insertable) {
          failed.push({ line: item.line, reason: 'unexpected_error', message: 'Không thể tạo khách thuê ở dòng này' })
        }
      }
    }

    if (created.length > 0) {
      await AuditService.appendBulk(event, user, {
        building_id: null,
        entity_type: 'tenant',
        aggregate_action: 'tenant.bulk_create',
        items: created.map(tenant => ({ entity_id: tenant.id, action: AUDIT_ACTIONS.TENANT_CREATED })),
        succeeded: created.map(tenant => tenant.id),
        total: input.rows.length,
        failed: failed.length,
      })
    }

    return { created, failed }
  },

  async update(event: H3Event, user: AuthUser, id: string, input: TenantUpdateInput): Promise<Tenant> {
    const { tenant: existing } = await TenantAuthorizationService.assertAccess(event, user, id, 'update_profile')
    const candidate = { phone: input.phone, idNumber: input.id_number ?? null, excludeId: existing.id }
    await TenantIdentityConflictService.assertAvailable(event, user, candidate, 'update')
    let updated: Tenant
    try {
      updated = await TenantRepository.update(event, existing.id, input)
    }
    catch (error) {
      if (error instanceof TenantIdentityUniqueViolation) {
        return TenantIdentityConflictService.rejectUniqueViolation(event, user, candidate, 'update')
      }
      throw error
    }
    const redacted = redactTenantAuditData(existing, updated)
    await AuditService.append(event, user, {
      building_id: null,
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entity_type: 'tenant',
      entity_id: updated.id,
      before_data: redacted.before,
      after_data: redacted.after,
    })
    return withSignedTenantIdImages(event, updated)
  },

  async uploadIdImage(
    event: H3Event,
    user: AuthUser,
    id: string,
    side: TenantIdImageSideInput,
    file: { filename?: string, type?: string, data: Buffer },
  ): Promise<Tenant> {
    const { tenant: existing } = await TenantAuthorizationService.assertAccess(event, user, id, 'manage_documents')

    const contentType = file.type ?? ''
    const ext = TENANT_ID_IMAGE_EXTENSIONS[contentType]
    if (!ext) throwValidationError('Ảnh CCCD phải là jpeg, png hoặc webp')
    if (file.data.length > MAX_TENANT_ID_IMAGE_BYTES) {
      throwValidationError('Ảnh CCCD không được vượt quá 5MB')
    }

    const path = `${existing.id}/${side}/${randomUUID()}.${ext}`
    const operation = await AuditOperationService.begin(event, {
      idempotencyKey: `tenant-id-image-upload:${existing.id}:${side}:${randomUUID()}`,
      actorId: user.id,
      buildingId: await TenantRepository.findActiveBuildingIdForTenant(event, existing.id),
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entityType: 'tenant',
      entityId: existing.id,
      intentData: { kind: 'tenant_id_image_upload', side, contentType, byteLength: file.data.length },
    })
    const storage = db(event).storage.from(TENANT_ID_IMAGE_BUCKET)
    const { error: uploadError } = await storage.upload(path, file.data, {
      contentType,
      upsert: false,
    })
    if (uploadError) throw createError({ statusCode: 500, message: uploadError.message })

    const updated = await TenantRepository.updateIdImagePath(event, existing.id, side, path)
    const previousPath = side === 'front' ? existing.idCardFrontPath : existing.idCardBackPath
    if (previousPath) await storage.remove([previousPath])

    await AuditOperationService.complete(event, operation.id, {
      outcomeData: { storage: 'uploaded', side },
      beforeData: redactTenantAuditData(existing, updated).before,
      afterData: redactTenantAuditData(existing, updated).after,
      metadata: { kind: 'tenant_id_image_upload', side },
    })

    return withSignedTenantIdImages(event, updated)
  },

  async removeIdImage(
    event: H3Event,
    user: AuthUser,
    id: string,
    side: TenantIdImageSideInput,
  ): Promise<Tenant> {
    const { tenant: existing } = await TenantAuthorizationService.assertAccess(event, user, id, 'manage_documents')

    const previousPath = side === 'front' ? existing.idCardFrontPath : existing.idCardBackPath
    const operation = await AuditOperationService.begin(event, {
      idempotencyKey: `tenant-id-image-remove:${existing.id}:${side}:${randomUUID()}`,
      actorId: user.id,
      buildingId: await TenantRepository.findActiveBuildingIdForTenant(event, existing.id),
      action: AUDIT_ACTIONS.TENANT_UPDATED,
      entityType: 'tenant',
      entityId: existing.id,
      intentData: { kind: 'tenant_id_image_remove', side, hadObject: Boolean(previousPath) },
    })
    const updated = await TenantRepository.updateIdImagePath(event, existing.id, side, null)
    if (previousPath) {
      await db(event).storage.from(TENANT_ID_IMAGE_BUCKET).remove([previousPath])
    }

    await AuditOperationService.complete(event, operation.id, {
      outcomeData: { storage: previousPath ? 'removed' : 'absent', side },
      beforeData: redactTenantAuditData(existing, updated).before,
      afterData: redactTenantAuditData(existing, updated).after,
      metadata: { kind: 'tenant_id_image_remove', side },
    })

    return withSignedTenantIdImages(event, updated)
  },

  async remove(
    event: H3Event,
    user: AuthUser,
    id: string,
    opts: { force?: boolean; reason: string; emitAudit?: boolean } = { reason: '' },
  ): Promise<Tenant | undefined> {
    const context = await TenantAuthorizationService.assertAccess(event, user, id, 'delete')
    const existing = context.tenant
    const relevantBuildings = context.activeBuildingIds.length ? context.activeBuildingIds : context.historicalBuildingIds
    const scopeBuildingId = relevantBuildings[0] ?? null
    if (!relevantBuildings.length) {
      requireCapability(user, 'tenants.delete', 'Không có quyền xoá khách thuê')
    }
    for (const buildingId of relevantBuildings) {
      if (!await canDeleteMasterData(event, user, buildingId)) throwForbidden('Không có quyền xoá khách thuê trong tòa nhà này')
    }

    if (opts.force) {
      const archived = await TenantRepository.softArchive(event, existing.id)
      if (opts.emitAudit !== false) await AuditService.append(event, user, {
        building_id: scopeBuildingId ?? null,
        action: AUDIT_ACTIONS.TENANT_ARCHIVED,
        entity_type: 'tenant',
        entity_id: existing.id,
        before_data: redactTenantAuditData(existing, archived).before,
        after_data: redactTenantAuditData(existing, archived).after,
        metadata: { reason: opts.reason },
      })
      return archived
    }

    const [activeContracts, activeOccupancies, portalAccount] = await Promise.all([
      TenantRepository.countActiveContractsForTenant(event, existing.id),
      TenantRepository.countActiveOccupanciesForTenant(event, existing.id),
      TenantAccountLinkRepository.getByTenantId(event, existing.id),
    ])

    if (activeContracts > 0 || activeOccupancies > 0 || portalAccount) {
      throw createError({
        statusCode: 409,
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Khách thuê còn ràng buộc, không thể xoá',
            details: {
              activeContracts,
              activeOccupancies,
              portalAccounts: portalAccount ? 1 : 0,
            },
          },
        },
      })
    }

    await TenantRepository.remove(event, existing.id)
    if (opts.emitAudit !== false) await AuditService.append(event, user, {
      building_id: scopeBuildingId ?? null,
      action: AUDIT_ACTIONS.TENANT_REMOVED,
      entity_type: 'tenant',
      entity_id: existing.id,
      before_data: redactTenantAuditData(existing, null).before,
      metadata: { reason: opts.reason },
    })
    return undefined
  },

  async bulkAction(
    event: H3Event,
    user: AuthUser,
    input: TenantBulkActionInput,
  ): Promise<TenantBulkResult> {
    requireCapability(user, 'tenants.update', 'Không có quyền thao tác hàng loạt')

    const ids = [...new Set(input.ids)]
    const succeeded: string[] = []
    const failed: { id: string; reason: string }[] = []
    const contexts = await TenantAuthorizationService.resolveAccessMany(event, user, ids)
    const authorized = ids.filter((id) => {
      const context = contexts.get(id)
      if (!context || context.level === 'none') failed.push({ id, reason: 'not_found' })
      else if (context.level === 'basic') failed.push({ id, reason: 'forbidden' })
      else return true
      return false
    })
    const beforeSnapshots = await BulkActionRepository.resolveSnapshots(event, 'tenant', authorized)
    if (input.action !== 'delete') {
      const rows = await TenantBulkStatusRepository.execute(event, input.action, authorized.map(id => ({ id, expected_building_ids: contexts.get(id)!.activeBuildingIds })))
      const rowMap = new Map(rows.map(row => [row.id, row]))
      for (const id of authorized) {
        const row = rowMap.get(id)
        if (row?.succeeded) succeeded.push(id)
        else failed.push({ id, reason: normalizeBulkReason(row?.reason) })
      }
    }
    else {
      for (const id of authorized) {
        try {
          await TenantService.remove(event, user, id, { reason: input.reason!, emitAudit: false })
          succeeded.push(id)
        }
        catch (error) {
          const e = error as { data?: { error?: { code?: string; details?: { activeContracts?: number; activeOccupancies?: number } } } }
          const failure = e.data?.error
          const reason = failure?.code === 'NOT_FOUND' ? 'not_found'
            : failure?.code === 'FORBIDDEN' ? 'forbidden'
              : failure?.code === 'CONFLICT' ? failure.details?.activeContracts ? 'has_active_contracts'
                : failure.details?.activeOccupancies ? 'has_active_occupancies' : 'conflict'
                : 'unexpected_error'
          failed.push({ id, reason })
        }
      }
    }
    if (succeeded.length) {
      const afterSnapshots = input.action === 'delete' ? new Map() : await BulkActionRepository.resolveSnapshots(event, 'tenant', succeeded)
      const action = input.action === 'archive' ? AUDIT_ACTIONS.TENANT_ARCHIVED : input.action === 'activate' ? AUDIT_ACTIONS.TENANT_ACTIVATED : AUDIT_ACTIONS.TENANT_REMOVED
      await AuditService.appendBulk(event, user, {
        building_id: null,
        entity_type: 'tenant',
        aggregate_action: `tenant.bulk_${input.action}`,
        items: succeeded.map(id => ({ entity_id: id, building_id: contexts.get(id)!.activeBuildingIds[0] ?? contexts.get(id)!.historicalBuildingIds[0] ?? null, action, before_data: redactTenantAuditData(beforeSnapshots.get(id), afterSnapshots.get(id)).before, after_data: redactTenantAuditData(beforeSnapshots.get(id), afterSnapshots.get(id)).after })),
        succeeded,
        total: ids.length,
        failed: failed.length,
      })
    }
    return { succeeded, failed }
  },
}
