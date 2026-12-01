export type TenantAnnouncementAudienceMode = 'building' | 'rooms' | 'tenants'

export interface TenantAnnouncementAudience {
  mode: TenantAnnouncementAudienceMode
  /** Room ids for `rooms`, tenant ids for `tenants`, empty for `building`. */
  ids: string[]
}

/** One current resident who would receive the announcement. Never includes device data. */
export interface TenantAnnouncementPreviewRecipient {
  tenantId: string
  fullName: string
  roomId: string
  roomNumber: string
  hasPortalAccount: boolean
  /** Has a healthy portal account and at least one device with push turned on. */
  hasPush: boolean
}

export interface TenantAnnouncementAudienceCounts {
  total: number
  inPortal: number
  withPush: number
  withoutAccount: number
}

export interface TenantAnnouncementPreview {
  audience: TenantAnnouncementAudience
  /** Sorted ids the client must send back as `expectedRecipientIds` when publishing. */
  recipientIds: string[]
  recipients: TenantAnnouncementPreviewRecipient[]
  counts: TenantAnnouncementAudienceCounts
  /** Building-level push switch; when off, recipients only get the inbox entry. */
  pushEnabled: boolean
}

export interface TenantAnnouncementPublishResult {
  announcementId: string
  replayed: boolean
  recipientCount: number
  inPortalCount: number
  withoutAccountCount: number
}

/** `pending` = waiting for the push dispatcher; `skipped` = push not sent for this announcement. */
export type TenantAnnouncementPushState = 'pending' | 'done' | 'skipped'

export interface TenantAnnouncementInboxCounts {
  recipients: number
  inbox: number
  withoutAccount: number
  read: number
}

export interface TenantAnnouncementPushCounts {
  people: number
  devices: number
  accepted: number
  failed: number
  skipped: number
  pending: number
}

export interface TenantAnnouncementListItem {
  id: string
  title: string
  createdAt: string
  audienceMode: TenantAnnouncementAudienceMode
  audienceSize: number
  counts: TenantAnnouncementInboxCounts
}

export interface TenantAnnouncementResult extends TenantAnnouncementListItem {
  body: string
  pushState: TenantAnnouncementPushState
  push: TenantAnnouncementPushCounts
}
