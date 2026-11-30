import { tenantPushSubscriptionUpsertSchema } from '~/utils/validators/tenant-push-subscriptions'
import { TenantPushSubscriptionService } from '../../../services/tenant-portal/push-subscriptions'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  const input = await parseBody(event, tenantPushSubscriptionUpsertSchema, 'Thông tin thiết bị không hợp lệ')
  return { data: await TenantPushSubscriptionService.upsert(event, user, input) }
})
