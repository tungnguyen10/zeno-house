import { TenantPushSubscriptionService } from '../../../services/tenant-portal/push-subscriptions'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  return { data: await TenantPushSubscriptionService.summary(event, user) }
})
