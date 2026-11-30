import { TenantNotificationService } from '../../../services/tenant-portal/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  return { data: await TenantNotificationService.markAllRead(event, user) }
})
