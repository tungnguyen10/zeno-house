import { z } from 'zod'
import { limitSchema, pageSchema } from './_shared'

export const TENANT_NOTIFICATION_PAGE_LIMIT_MAX = 50

export const tenantNotificationListQuerySchema = z.object({
  filter: z.enum(['all', 'unread']).optional().default('all'),
  page: pageSchema,
  limit: limitSchema(TENANT_NOTIFICATION_PAGE_LIMIT_MAX),
})

export const tenantNotificationIdSchema = z.string().uuid()

export type TenantNotificationListQuery = z.infer<typeof tenantNotificationListQuerySchema>
