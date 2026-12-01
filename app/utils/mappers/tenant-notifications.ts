import type {
  TenantNotificationAnnouncement,
  TenantNotificationDetail,
  TenantNotificationInvoice,
  TenantNotificationKind,
  TenantNotificationListItem,
} from '~/types/tenant-notifications'
import type { InvoiceListItem } from '~/utils/validators/invoices'
import { formatPeriodLabel } from '~/utils/billing/charge-groups'

/** Recipient row joined with its event; tables are not yet in generated database types. */
export interface TenantNotificationRecipientRow {
  notification_id: string
  read_at: string | null
  created_at: string
  updated_at: string
  tenant_notifications: {
    id: string
    kind: TenantNotificationKind
    invoice_id: string | null
    announcement_id?: string | null
    created_at: string
    tenant_announcements?: { title: string; body?: string } | null
  } | null
}

// Neutral copy: amounts and payment state are only shown after the live invoice check.
const TENANT_NOTIFICATION_TITLES: Record<TenantNotificationKind, string> = {
  'invoice.issued': 'Hóa đơn mới',
  'announcement.published': 'Thông báo từ quản lý',
}

export function mapTenantNotificationListItem(row: TenantNotificationRecipientRow): TenantNotificationListItem {
  const kind = row.tenant_notifications?.kind ?? 'invoice.issued'
  return {
    id: row.notification_id,
    kind,
    // Announcements are titled by the manager; the body is only returned by the detail.
    title: row.tenant_notifications?.tenant_announcements?.title ?? TENANT_NOTIFICATION_TITLES[kind],
    createdAt: row.tenant_notifications?.created_at ?? row.created_at,
    readAt: row.read_at,
    isRead: row.read_at !== null,
  }
}

export function mapTenantNotificationInvoice(invoice: InvoiceListItem): TenantNotificationInvoice {
  return {
    invoiceId: invoice.id,
    invoiceCode: invoice.invoice_code,
    periodLabel: formatPeriodLabel({ periodMonth: invoice.period_month, periodYear: invoice.period_year }) ?? '',
    periodMonth: invoice.period_month,
    periodYear: invoice.period_year,
    totalAmount: invoice.total_amount,
    status: invoice.status,
  }
}

function mapTenantNotificationAnnouncement(row: TenantNotificationRecipientRow): TenantNotificationAnnouncement | null {
  const announcement = row.tenant_notifications?.tenant_announcements
  if (row.tenant_notifications?.kind !== 'announcement.published' || !announcement) return null
  return { title: announcement.title, body: announcement.body ?? '' }
}

export function mapTenantNotificationDetail(
  row: TenantNotificationRecipientRow,
  invoice: InvoiceListItem | null,
): TenantNotificationDetail {
  return {
    ...mapTenantNotificationListItem(row),
    invoiceAvailable: invoice !== null,
    invoice: invoice ? mapTenantNotificationInvoice(invoice) : null,
    announcement: mapTenantNotificationAnnouncement(row),
  }
}
