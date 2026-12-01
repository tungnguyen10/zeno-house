import { tenantPushSubscriptionDeleteSchema } from '~/utils/validators/tenant-push-subscriptions'
import { TenantPushSubscriptionService } from '../../../services/tenant-portal/push-subscriptions'

/** Opt-out of the current device; the portal also calls this before sign-out. */
export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  const input = await parseBody(event, tenantPushSubscriptionDeleteSchema, 'Thông tin thiết bị không hợp lệ')
  return { data: await TenantPushSubscriptionService.remove(event, user, input) }
})
