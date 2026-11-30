import { TenantAnnouncementService } from '../../../../services/tenant-notifications/announcements'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const result = await TenantAnnouncementService.getResult(
    event,
    user,
    getRouterParam(event, 'id')!,
    getRouterParam(event, 'announcementId')!,
  )
  return { data: result }
})
