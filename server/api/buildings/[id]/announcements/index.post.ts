import { tenantAnnouncementPublishSchema } from '~/utils/validators/tenant-announcements'
import { TenantAnnouncementService } from '../../../../services/tenant-notifications/announcements'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, tenantAnnouncementPublishSchema, 'Thông báo không hợp lệ')
  return { data: await TenantAnnouncementService.publish(event, user, getRouterParam(event, 'id')!, input) }
})
