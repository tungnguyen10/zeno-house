import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type {
  TenantAnnouncementListItem,
  TenantAnnouncementPreview,
  TenantAnnouncementPublishResult,
  TenantAnnouncementResult,
} from '~/types/tenant-announcements'
import type {
  TenantAnnouncementListQuery,
  TenantAnnouncementPreviewInput,
  TenantAnnouncementPublishInput,
} from '~/utils/validators/tenant-announcements'
import { normalizeAnnouncementText, tenantAnnouncementIdSchema } from '~/utils/validators/tenant-announcements'
import {
  mapTenantAnnouncementListItem,
  mapTenantAnnouncementPreview,
  mapTenantAnnouncementPublishResult,
  mapTenantAnnouncementResult,
} from '~/utils/mappers/tenant-announcements'
import { BuildingRepository } from '../../repositories/buildings'
import { TenantAnnouncementRepository } from '../../repositories/tenant-notifications/announcements'
import { assertBuildingScope } from '../../utils/scope'
import { can } from '../../utils/permissions'
import { throwForbidden, throwNotFound } from '../../utils/errors'
import { assertTenantFacingWriteAllowed } from '../../utils/tenant-facing-write-guard'

const PUBLISH = 'tenant_announcements.publish'
const READ = 'tenant_announcements.read'

async function requireBuildingId(event: H3Event, identifier: string): Promise<string> {
  const building = await BuildingRepository.findByIdentifier(event, identifier)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  return building.id
}

/** Publishing and previewing need the publish capability and write scope on the building. */
async function resolvePublishBuilding(event: H3Event, user: AuthUser, identifier: string): Promise<string> {
  if (!can(user, PUBLISH)) throwForbidden('Không có quyền gửi thông báo cho người thuê')
  const buildingId = await requireBuildingId(event, identifier)
  await assertBuildingScope(event, user, buildingId, 'write')
  return buildingId
}

async function resolveReadBuilding(event: H3Event, user: AuthUser, identifier: string): Promise<string> {
  if (!can(user, READ)) throwForbidden('Không có quyền xem thông báo đã gửi')
  const buildingId = await requireBuildingId(event, identifier)
  await assertBuildingScope(event, user, buildingId, 'read')
  return buildingId
}

export const TenantAnnouncementService = {
  /** Recipients are derived server-side from the building; client ids only narrow the selection. */
  async preview(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    input: TenantAnnouncementPreviewInput,
  ): Promise<TenantAnnouncementPreview> {
    const buildingId = await resolvePublishBuilding(event, user, buildingIdentifier)
    const [rows, pushEnabled] = await Promise.all([
      TenantAnnouncementRepository.previewAudience(event, buildingId, input.audience),
      TenantAnnouncementRepository.getPushEnabled(event, buildingId),
    ])
    return mapTenantAnnouncementPreview(input.audience, rows, pushEnabled)
  },

  async publish(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    input: TenantAnnouncementPublishInput,
  ): Promise<TenantAnnouncementPublishResult> {
    const buildingId = await resolvePublishBuilding(event, user, buildingIdentifier)
    if (!user.id) throwForbidden('Không xác định được người gửi')
    await assertTenantFacingWriteAllowed(event, buildingId, 'announcement.publish')
    const row = await TenantAnnouncementRepository.publish(event, {
      actorId: user.id,
      buildingId,
      title: normalizeAnnouncementText(input.title),
      body: normalizeAnnouncementText(input.body),
      audience: input.audience,
      idempotencyKey: input.idempotencyKey,
      expectedRecipientIds: [...new Set(input.expectedRecipientIds)].sort(),
    })
    return mapTenantAnnouncementPublishResult(row)
  },

  async list(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    query: TenantAnnouncementListQuery,
  ): Promise<{ data: TenantAnnouncementListItem[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const buildingId = await resolveReadBuilding(event, user, buildingIdentifier)
    const { items, total } = await TenantAnnouncementRepository.list(event, buildingId, query)
    const stats = await TenantAnnouncementRepository.stats(event, items.map(item => item.id))
    const statsById = new Map(stats.map(row => [row.announcement_id, row]))
    return {
      data: items.map(item => mapTenantAnnouncementListItem(item, statsById.get(item.id))),
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    }
  },

  async getResult(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    announcementId: string,
  ): Promise<TenantAnnouncementResult> {
    const buildingId = await resolveReadBuilding(event, user, buildingIdentifier)
    if (!tenantAnnouncementIdSchema.safeParse(announcementId).success) throwNotFound('Không tìm thấy thông báo')
    const row = await TenantAnnouncementRepository.findById(event, buildingId, announcementId)
    if (!row) throwNotFound('Không tìm thấy thông báo')
    const [stats] = await TenantAnnouncementRepository.stats(event, [row.id])
    return mapTenantAnnouncementResult(row, stats)
  },
}
