import type { InvoiceStatus } from '~/utils/constants/billing'

export type TenantNotificationKind = 'invoice.issued' | 'announcement.published'

export type TenantNotificationFilter = 'all' | 'unread'

/** Inbox row. `id` is the notification id the tenant uses for detail and mark-read. */
export interface TenantNotificationListItem {
  id: string
  kind: TenantNotificationKind
  title: string
  createdAt: string
  readAt: string | null
  isRead: boolean
}

/** Live invoice facts, present only while the caller may still read the invoice. */
export interface TenantNotificationInvoice {
  invoiceId: string
  invoiceCode: string
  periodLabel: string
  periodMonth: number
  periodYear: number
  totalAmount: number
  status: InvoiceStatus
}

/** Manager announcement content; plain text, immutable after publishing. */
export interface TenantNotificationAnnouncement {
  title: string
  body: string
}

export interface TenantNotificationDetail extends TenantNotificationListItem {
  invoiceAvailable: boolean
  invoice: TenantNotificationInvoice | null
  announcement: TenantNotificationAnnouncement | null
}

export interface TenantNotificationSummary {
  unreadCount: number
  /** Opaque; changes whenever the visible set or any read state changes. */
  revision: string
}

export interface TenantNotificationListMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface TenantNotificationMarkAllReadResult {
  updatedCount: number
}
