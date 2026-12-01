import type {
  TenantAnnouncementAudience,
  TenantAnnouncementAudienceMode,
  TenantAnnouncementListItem,
  TenantAnnouncementPreview,
  TenantAnnouncementPreviewRecipient,
  TenantAnnouncementPublishResult,
  TenantAnnouncementPushState,
  TenantAnnouncementResult,
} from '~/types/tenant-announcements'

// Rows of tables/RPCs not yet in generated database types (migration 20261204090000).
export interface TenantAnnouncementPreviewRow {
  tenant_id: string
  full_name: string
  room_id: string
  room_number: string
  has_portal_account: boolean
  active_device_count: number
}

export interface TenantAnnouncementPublishRow {
  announcement_id: string
  notification_id: string | null
  replayed: boolean
  recipient_count: number
  in_portal_count: number
  without_account_count: number
}

export interface TenantAnnouncementRow {
  id: string
  building_id: string
  title: string
  body: string
  audience: { mode?: string; ids?: unknown } | null
  created_at: string
}

export interface TenantAnnouncementStatsRow {
  announcement_id: string
  push_state: string
  recipient_count: number
  inbox_count: number
  without_account_count: number
  read_count: number
  push_people_count: number
  push_device_count: number
  push_accepted_count: number
  push_failed_count: number
  push_skipped_count: number
  push_pending_count: number
}

const AUDIENCE_MODES: readonly TenantAnnouncementAudienceMode[] = ['building', 'rooms', 'tenants']
const PUSH_STATES: readonly TenantAnnouncementPushState[] = ['pending', 'done', 'skipped']

export function mapTenantAnnouncementPreviewRecipient(row: TenantAnnouncementPreviewRow): TenantAnnouncementPreviewRecipient {
  return {
    tenantId: row.tenant_id,
    fullName: row.full_name,
    roomId: row.room_id,
    roomNumber: row.room_number,
    hasPortalAccount: row.has_portal_account,
    hasPush: row.has_portal_account && Number(row.active_device_count) > 0,
  }
}

export function mapTenantAnnouncementPreview(
  audience: TenantAnnouncementAudience,
  rows: TenantAnnouncementPreviewRow[],
  pushEnabled: boolean,
): TenantAnnouncementPreview {
  const recipients = rows.map(mapTenantAnnouncementPreviewRecipient)
  const inPortal = recipients.filter(recipient => recipient.hasPortalAccount).length
  return {
    audience,
    recipientIds: recipients.map(recipient => recipient.tenantId).sort(),
    recipients,
    counts: {
      total: recipients.length,
      inPortal,
      withPush: recipients.filter(recipient => recipient.hasPush).length,
      withoutAccount: recipients.length - inPortal,
    },
    pushEnabled,
  }
}

export function mapTenantAnnouncementPublishResult(row: TenantAnnouncementPublishRow): TenantAnnouncementPublishResult {
  return {
    announcementId: row.announcement_id,
    replayed: row.replayed === true,
    recipientCount: Number(row.recipient_count ?? 0),
    inPortalCount: Number(row.in_portal_count ?? 0),
    withoutAccountCount: Number(row.without_account_count ?? 0),
  }
}

function audienceMode(row: TenantAnnouncementRow): TenantAnnouncementAudienceMode {
  const mode = row.audience?.mode
  return AUDIENCE_MODES.find(value => value === mode) ?? 'building'
}

export function mapTenantAnnouncementListItem(
  row: TenantAnnouncementRow,
  stats: TenantAnnouncementStatsRow | undefined,
): TenantAnnouncementListItem {
  const ids = row.audience?.ids
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    audienceMode: audienceMode(row),
    audienceSize: Array.isArray(ids) ? ids.length : 0,
    counts: {
      recipients: Number(stats?.recipient_count ?? 0),
      inbox: Number(stats?.inbox_count ?? 0),
      withoutAccount: Number(stats?.without_account_count ?? 0),
      read: Number(stats?.read_count ?? 0),
    },
  }
}

export function mapTenantAnnouncementResult(
  row: TenantAnnouncementRow,
  stats: TenantAnnouncementStatsRow | undefined,
): TenantAnnouncementResult {
  return {
    ...mapTenantAnnouncementListItem(row, stats),
    body: row.body,
    pushState: PUSH_STATES.find(state => state === stats?.push_state) ?? 'pending',
    push: {
      people: Number(stats?.push_people_count ?? 0),
      devices: Number(stats?.push_device_count ?? 0),
      accepted: Number(stats?.push_accepted_count ?? 0),
      failed: Number(stats?.push_failed_count ?? 0),
      skipped: Number(stats?.push_skipped_count ?? 0),
      pending: Number(stats?.push_pending_count ?? 0),
    },
  }
}
