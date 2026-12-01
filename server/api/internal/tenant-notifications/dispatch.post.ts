import { TenantPushDispatcher } from '../../../services/tenant-notifications/dispatcher'
import { internalSecretMatches } from '../../../utils/internal-secret'

export default defineEventHandler(async (event) => {
  const secret = useRuntimeConfig(event).tenantNotificationsDispatchSecret
  if (!secret) throwNotFound()
  if (!internalSecretMatches(getHeader(event, 'x-tenant-notifications-dispatch-secret'), secret)) {
    throw createError({
      statusCode: 401,
      data: { error: { code: 'UNAUTHENTICATED', message: 'Không có quyền chạy bộ gửi thông báo' } },
    })
  }
  return { data: await TenantPushDispatcher.run(event) }
})
