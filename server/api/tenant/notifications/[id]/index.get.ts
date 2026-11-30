import { TenantNotificationService } from '../../../../services/tenant-portal/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  const id = getRouterParam(event, 'id')
  if (!id) throwNotFound()
  return { data: await TenantNotificationService.getDetail(event, user, id) }
})
