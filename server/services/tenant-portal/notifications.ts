import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type {
  TenantNotificationDetail,
  TenantNotificationListItem,
  TenantNotificationListMeta,
  TenantNotificationMarkAllReadResult,
  TenantNotificationSummary,
} from '~/types/tenant-notifications'
import type { TenantNotificationListQuery } from '~/utils/validators/tenant-notifications'
import { tenantNotificationIdSchema } from '~/utils/validators/tenant-notifications'
import { mapTenantNotificationDetail, mapTenantNotificationListItem } from '~/utils/mappers/tenant-notifications'
import { TenantNotificationRepository } from '../../repositories/tenant-portal/notifications'
import { TenantInvoiceRepository } from '../../repositories/tenant-portal/invoices'
import { resolveTenantInvoiceScope } from './invoice-scope'
import { deriveInvoiceListStatus } from '../billing/invoice-query'
import { resolveTenantId } from '../../utils/scope'
import { can } from '../../utils/permissions'
import { throwForbidden, throwNotFound } from '../../utils/errors'
import { vietnamDateISO } from '../../utils/date'

async function resolveCaller(event: H3Event, user: AuthUser): Promise<string> {
  if (!can(user, 'tenant.notifications.read')) throwForbidden('Không có quyền xem thông báo')
  return resolveTenantId(event, user)
}

/** Malformed ids are indistinguishable from another tenant's id: both are not found. */
function assertNotificationId(id: string): void {
  if (!tenantNotificationIdSchema.safeParse(id).success) throwNotFound()
}

export const TenantNotificationService = {
  async getSummary(event: H3Event, user: AuthUser): Promise<TenantNotificationSummary> {
    const tenantId = await resolveCaller(event, user)
    const stats = await TenantNotificationRepository.summary(event, tenantId)
    return {
      unreadCount: stats.unreadCount,
      revision: `${stats.visibleCount}:${stats.unreadCount}:${stats.maxUpdatedAt ?? '0'}`,
    }
  },

  async list(
    event: H3Event,
    user: AuthUser,
    query: TenantNotificationListQuery,
  ): Promise<{ data: TenantNotificationListItem[]; meta: TenantNotificationListMeta }> {
    const tenantId = await resolveCaller(event, user)
    const { items, total } = await TenantNotificationRepository.list(event, tenantId, query)
    return {
      data: items.map(mapTenantNotificationListItem),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    }
  },

  /** Read-only: opening a notification does not mark it read. */
  async getDetail(
    event: H3Event,
    user: AuthUser,
    notificationId: string,
    today = vietnamDateISO(),
  ): Promise<TenantNotificationDetail> {
    const tenantId = await resolveCaller(event, user)
    assertNotificationId(notificationId)
    const row = await TenantNotificationRepository.findVisible(event, tenantId, notificationId)
    if (!row) throwNotFound()

    const invoiceId = row.tenant_notifications?.invoice_id ?? null
    if (!invoiceId) return mapTenantNotificationDetail(row, null)

    // Live check with the same scope as TenantInvoiceService.getDetail; the snapshot is not reused.
    const scope = await resolveTenantInvoiceScope(event, tenantId, today)
    const invoice = await TenantInvoiceRepository.findSummary(event, scope, invoiceId)
    return mapTenantNotificationDetail(
      row,
      invoice ? { ...invoice, status: deriveInvoiceListStatus(invoice, today) } : null,
    )
  },

  async markRead(event: H3Event, user: AuthUser, notificationId: string): Promise<TenantNotificationListItem> {
    const tenantId = await resolveCaller(event, user)
    assertNotificationId(notificationId)
    const row = await TenantNotificationRepository.findVisible(event, tenantId, notificationId)
    if (!row) throwNotFound()
    if (row.read_at) return mapTenantNotificationListItem(row)

    const now = new Date().toISOString()
    const readAt = await TenantNotificationRepository.markRead(event, tenantId, notificationId, now)
      ?? (await TenantNotificationRepository.findVisible(event, tenantId, notificationId))?.read_at
      ?? now
    return mapTenantNotificationListItem({ ...row, read_at: readAt })
  },

  async markAllRead(event: H3Event, user: AuthUser): Promise<TenantNotificationMarkAllReadResult> {
    const tenantId = await resolveCaller(event, user)
    const updatedCount = await TenantNotificationRepository.markAllRead(event, tenantId, new Date().toISOString())
    return { updatedCount }
  },
}
