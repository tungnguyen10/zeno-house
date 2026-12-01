import { tenantNotificationListQuerySchema } from '~/utils/validators/tenant-notifications'
import { TenantNotificationService } from '../../../services/tenant-portal/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  const query = parseQuery(event, tenantNotificationListQuerySchema, 'Bộ lọc thông báo không hợp lệ')
  return TenantNotificationService.list(event, user, query)
})
