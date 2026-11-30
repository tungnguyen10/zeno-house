import { tenantAnnouncementPreviewSchema } from '~/utils/validators/tenant-announcements'
import { TenantAnnouncementService } from '../../../../services/tenant-notifications/announcements'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, tenantAnnouncementPreviewSchema, 'Phạm vi người nhận không hợp lệ')
  return { data: await TenantAnnouncementService.preview(event, user, getRouterParam(event, 'id')!, input) }
})
