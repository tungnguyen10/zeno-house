import { z } from 'zod'
import { AuditRepository } from '../../repositories/audit'
import { BuildingRepository } from '../../repositories/buildings'
import { enrichAuditEvents } from '../../services/audit-enrichment'
import { AUDIT_ENTITY_TYPES, PROFIT_SHARING_AUDIT_ENTITY_TYPES, type AuditEntityType } from '~/utils/constants/audit'

const querySchema = z.object({
  building_id: z.string().trim().min(1).optional(),
  entity_type: z.enum(AUDIT_ENTITY_TYPES).optional(),
  entity_id: z.string().trim().min(1).optional(),
  correlation_id: z.string().trim().min(1).optional(),
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
})

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)

  const { building_id, entity_type, entity_id, correlation_id, cursor, limit } = parseQuery(event, querySchema)

  if (!can(user, 'buildings.read')) {
    throwForbidden('Không có quyền xem nhật ký')
  }

  // Owner and manager are scoped: they must always target a specific building.
  const scoped = isScopedRole(user)
  if (scoped && !building_id) {
    throwValidationError('building_id là bắt buộc với vai trò giới hạn theo tòa nhà', {
      fieldErrors: { building_id: ['Bắt buộc'] },
      formErrors: [],
    })
  }

  // Profit-sharing events carry shareholder names, ratios and payouts: only profit-sharing.read may see them.
  const canReadProfitSharing = can(user, 'profit-sharing.read')
  if (!canReadProfitSharing && entity_type && PROFIT_SHARING_AUDIT_ENTITY_TYPES.includes(entity_type)) {
    throwForbidden('Không có quyền xem nhật ký chia lợi nhuận')
  }

  const opts = {
    excludeEntityTypes: canReadProfitSharing ? undefined : PROFIT_SHARING_AUDIT_ENTITY_TYPES,
    limit,
    entityType: entity_type as AuditEntityType | undefined,
    entityId: entity_id,
    correlationId: correlation_id,
    cursor,
  }

  if (building_id) {
    // Resolve and scope-check the building. Scoped roles get 404 for out-of-scope
    // buildings (read semantics); admin is unscoped.
    const building = await BuildingRepository.findByIdentifier(event, building_id)
    const historicalBuildingId = !building
      && !scoped
      && can(user, 'buildings.delete')
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(building_id)
      ? building_id
      : null
    if (!building && !historicalBuildingId) throwNotFound('Không tìm thấy tòa nhà')
    if (scoped) {
      const { assertBuildingScope } = await import('../../utils/scope')
      await assertBuildingScope(event, user, building!.id, 'read')
    }

    const { items, total, nextCursor } = await AuditRepository.listByBuilding(
      event,
      building?.id ?? historicalBuildingId!,
      opts,
    )
    const enriched = await enrichAuditEvents(event, items)
    return { data: enriched, meta: { total, nextCursor } }
  }

  // Global query (admin only): includes tenant events with NULL building_id.
  if (!can(user, 'buildings.delete')) throwForbidden('Không có quyền xem nhật ký toàn hệ thống')

  const { items, total, nextCursor } = await AuditRepository.listAll(event, opts)
  const enriched = await enrichAuditEvents(event, items)
  return { data: enriched, meta: { total, nextCursor } }
})
