import { tenantAnnouncementListQuerySchema } from '~/utils/validators/tenant-announcements'
import { TenantAnnouncementService } from '../../../../services/tenant-notifications/announcements'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = parseQuery(event, tenantAnnouncementListQuerySchema)
  return TenantAnnouncementService.list(event, user, getRouterParam(event, 'id')!, query)
})
