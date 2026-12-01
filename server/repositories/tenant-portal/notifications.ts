import type { H3Event } from 'h3'
import type { TenantNotificationRecipientRow } from '~/utils/mappers/tenant-notifications'
import type { TenantNotificationListQuery } from '~/utils/validators/tenant-notifications'
import { db } from '../../utils/db'

// Not yet in generated database types (migration 20261201090000); casts stay local to this file.
const RECIPIENTS = 'tenant_notification_recipients' as never
const RECIPIENT_COLUMNS = 'notification_id, read_at, created_at, updated_at'
// The list only needs the announcement title; the body is loaded for the detail of one row.
const RECIPIENT_SELECT = `${RECIPIENT_COLUMNS}, tenant_notifications!inner(id, kind, invoice_id, announcement_id, created_at, tenant_announcements(title))`
const RECIPIENT_DETAIL_SELECT = `${RECIPIENT_COLUMNS}, tenant_notifications!inner(id, kind, invoice_id, announcement_id, created_at, tenant_announcements(title, body))`

export interface TenantNotificationStats {
  visibleCount: number
  unreadCount: number
  maxUpdatedAt: string | null
}

/** Every query is pinned to the caller tenant and to inbox-visible rows (skip_reason is null). */
export const TenantNotificationRepository = {
  async list(
    event: H3Event,
    tenantId: string,
    query: TenantNotificationListQuery,
  ): Promise<{ items: TenantNotificationRecipientRow[]; total: number }> {
    const from = (query.page - 1) * query.limit
    let builder = db(event)
      .from(RECIPIENTS)
      .select(RECIPIENT_SELECT, { count: 'exact' })
      .eq('tenant_id' as never, tenantId as never)
      .is('skip_reason' as never, null as never)
    if (query.filter === 'unread') builder = builder.is('read_at' as never, null as never)

    const { data, error, count } = await builder
      .order('created_at' as never, { ascending: false })
      .order('notification_id' as never, { ascending: false })
      .range(from, from + query.limit - 1)
    if (error) throwDbError(error, 'tenantPortal.notifications.list')
    return { items: (data ?? []) as unknown as TenantNotificationRecipientRow[], total: count ?? 0 }
  },

  async summary(event: H3Event, tenantId: string): Promise<TenantNotificationStats> {
    const [latest, unread] = await Promise.all([
      db(event)
        .from(RECIPIENTS)
        .select('updated_at', { count: 'exact' })
        .eq('tenant_id' as never, tenantId as never)
        .is('skip_reason' as never, null as never)
        .order('updated_at' as never, { ascending: false })
        .limit(1),
      db(event)
        .from(RECIPIENTS)
        .select('notification_id', { count: 'exact', head: true })
        .eq('tenant_id' as never, tenantId as never)
        .is('skip_reason' as never, null as never)
        .is('read_at' as never, null as never),
    ])
    if (latest.error) throwDbError(latest.error, 'tenantPortal.notifications.summary.latest')
    if (unread.error) throwDbError(unread.error, 'tenantPortal.notifications.summary.unread')
    const rows = (latest.data ?? []) as unknown as Array<{ updated_at: string }>
    return {
      visibleCount: latest.count ?? 0,
      unreadCount: unread.count ?? 0,
      maxUpdatedAt: rows[0]?.updated_at ?? null,
    }
  },

  async findVisible(
    event: H3Event,
    tenantId: string,
    notificationId: string,
  ): Promise<TenantNotificationRecipientRow | null> {
    const { data, error } = await db(event)
      .from(RECIPIENTS)
      .select(RECIPIENT_DETAIL_SELECT)
      .eq('tenant_id' as never, tenantId as never)
      .eq('notification_id' as never, notificationId as never)
      .is('skip_reason' as never, null as never)
      .maybeSingle()
    if (error) throwDbError(error, 'tenantPortal.notifications.findVisible')
    return (data ?? null) as unknown as TenantNotificationRecipientRow | null
  },

  /** Returns the stored read time, or null when the row was already read (or is not the caller's). */
  async markRead(event: H3Event, tenantId: string, notificationId: string, readAt: string): Promise<string | null> {
    const { data, error } = await db(event)
      .from(RECIPIENTS)
      .update({ read_at: readAt } as never)
      .eq('tenant_id' as never, tenantId as never)
      .eq('notification_id' as never, notificationId as never)
      .is('skip_reason' as never, null as never)
      .is('read_at' as never, null as never)
      .select('read_at')
    if (error) throwDbError(error, 'tenantPortal.notifications.markRead')
    const rows = (data ?? []) as unknown as Array<{ read_at: string | null }>
    return rows[0]?.read_at ?? null
  },

  async markAllRead(event: H3Event, tenantId: string, readAt: string): Promise<number> {
    const { error, count } = await db(event)
      .from(RECIPIENTS)
      .update({ read_at: readAt } as never, { count: 'exact' })
      .eq('tenant_id' as never, tenantId as never)
      .is('skip_reason' as never, null as never)
      .is('read_at' as never, null as never)
    if (error) throwDbError(error, 'tenantPortal.notifications.markAllRead')
    return count ?? 0
  },
}
