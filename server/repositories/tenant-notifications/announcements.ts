import type { H3Event } from 'h3'
import type { TenantAnnouncementAudience } from '~/types/tenant-announcements'
import type {
  TenantAnnouncementPreviewRow,
  TenantAnnouncementPublishRow,
  TenantAnnouncementRow,
  TenantAnnouncementStatsRow,
} from '~/utils/mappers/tenant-announcements'
import { db } from '../../utils/db'

// Not yet in generated database types (migration 20261204090000); casts stay local to this file.
const ANNOUNCEMENTS = 'tenant_announcements' as never
const SETTINGS = 'building_tenant_notification_settings' as never
const ANNOUNCEMENT_COLUMNS = 'id, building_id, title, body, audience, created_at'

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>

function rpc(event: H3Event): Rpc {
  const client = db(event)
  return client.rpc.bind(client) as unknown as Rpc
}

function rpcErrorMessage(error: unknown): string {
  return error && typeof error === 'object' && 'message' in error ? String((error as { message?: unknown }).message) : ''
}

const RPC_ERRORS: Record<string, { status: 403 | 409 | 422; code: string; message: string }> = {
  AUDIENCE_CHANGED: {
    status: 409,
    code: 'AUDIENCE_CHANGED',
    message: 'Danh sách người nhận vừa thay đổi. Xem lại người nhận trước khi gửi.',
  },
  TENANT_ANNOUNCEMENT_ROOM_OUT_OF_SCOPE: { status: 403, code: 'FORBIDDEN', message: 'Phòng đã chọn không thuộc tòa nhà này' },
  TENANT_ANNOUNCEMENT_AUDIENCE_INVALID: { status: 422, code: 'VALIDATION_ERROR', message: 'Phạm vi người nhận không hợp lệ' },
  TENANT_ANNOUNCEMENT_CONTENT_INVALID: { status: 422, code: 'VALIDATION_ERROR', message: 'Tiêu đề hoặc nội dung không hợp lệ' },
  TENANT_ANNOUNCEMENT_NO_RECIPIENTS: { status: 422, code: 'VALIDATION_ERROR', message: 'Không có người nhận nào trong phạm vi đã chọn' },
  TENANT_ANNOUNCEMENT_IDEMPOTENCY_CONFLICT: {
    status: 409,
    code: 'CONFLICT',
    message: 'Thông báo này đã được gửi với nội dung khác. Tải lại trang để soạn thông báo mới.',
  },
}

/** Stable domain codes raised by the announcement RPCs; anything else becomes INTERNAL. */
function throwAnnouncementRpcError(error: unknown, context: string): never {
  const mapped = RPC_ERRORS[rpcErrorMessage(error)]
  if (!mapped) throwDbError(error, context)
  throw createError({
    statusCode: mapped.status,
    data: { error: { code: mapped.code, message: mapped.message } },
  })
}

export interface PublishTenantAnnouncementInput {
  actorId: string
  buildingId: string
  title: string
  body: string
  audience: TenantAnnouncementAudience
  idempotencyKey: string
  expectedRecipientIds: string[]
}

export const TenantAnnouncementRepository = {
  async previewAudience(
    event: H3Event,
    buildingId: string,
    audience: TenantAnnouncementAudience,
  ): Promise<TenantAnnouncementPreviewRow[]> {
    const { data, error } = await rpc(event)('preview_tenant_announcement_audience', {
      p_building_id: buildingId,
      p_audience: audience,
    })
    if (error) throwAnnouncementRpcError(error, 'tenantAnnouncements.previewAudience')
    return (data ?? []) as TenantAnnouncementPreviewRow[]
  },

  async getPushEnabled(event: H3Event, buildingId: string): Promise<boolean> {
    const { data, error } = await db(event)
      .from(SETTINGS)
      .select('push_enabled')
      .eq('building_id' as never, buildingId as never)
      .maybeSingle()
    if (error) throwDbError(error, 'tenantAnnouncements.getPushEnabled')
    return (data as { push_enabled?: boolean } | null)?.push_enabled === true
  },

  /** Single transaction in SQL: content, recipients, push intent and audit, or nothing. */
  async publish(event: H3Event, input: PublishTenantAnnouncementInput): Promise<TenantAnnouncementPublishRow> {
    const { data, error } = await rpc(event)('publish_tenant_announcement', {
      p_actor: input.actorId,
      p_building: input.buildingId,
      p_title: input.title,
      p_body: input.body,
      p_audience: input.audience,
      p_idempotency_key: input.idempotencyKey,
      p_expected_recipient_ids: input.expectedRecipientIds,
    })
    if (error) throwAnnouncementRpcError(error, 'tenantAnnouncements.publish')
    return data as TenantAnnouncementPublishRow
  },

  async list(
    event: H3Event,
    buildingId: string,
    query: { page: number; limit: number },
  ): Promise<{ items: TenantAnnouncementRow[]; total: number }> {
    const from = (query.page - 1) * query.limit
    const { data, error, count } = await db(event)
      .from(ANNOUNCEMENTS)
      .select(ANNOUNCEMENT_COLUMNS, { count: 'exact' })
      .eq('building_id' as never, buildingId as never)
      .order('created_at' as never, { ascending: false })
      .order('id' as never, { ascending: false })
      .range(from, from + query.limit - 1)
    if (error) throwDbError(error, 'tenantAnnouncements.list')
    return { items: (data ?? []) as unknown as TenantAnnouncementRow[], total: count ?? 0 }
  },

  async findById(event: H3Event, buildingId: string, announcementId: string): Promise<TenantAnnouncementRow | null> {
    const { data, error } = await db(event)
      .from(ANNOUNCEMENTS)
      .select(ANNOUNCEMENT_COLUMNS)
      .eq('building_id' as never, buildingId as never)
      .eq('id' as never, announcementId as never)
      .maybeSingle()
    if (error) throwDbError(error, 'tenantAnnouncements.findById')
    return (data ?? null) as unknown as TenantAnnouncementRow | null
  },

  async stats(event: H3Event, announcementIds: string[]): Promise<TenantAnnouncementStatsRow[]> {
    if (announcementIds.length === 0) return []
    const { data, error } = await rpc(event)('tenant_announcement_stats', { p_announcement_ids: announcementIds })
    if (error) throwDbError(error, 'tenantAnnouncements.stats')
    return (data ?? []) as TenantAnnouncementStatsRow[]
  },
}
