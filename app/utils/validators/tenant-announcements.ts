import { z } from 'zod'
import { limitSchema, pageSchema } from './_shared'

export const TENANT_ANNOUNCEMENT_TITLE_MAX = 120
export const TENANT_ANNOUNCEMENT_BODY_MAX = 2000
export const TENANT_ANNOUNCEMENT_AUDIENCE_IDS_MAX = 500
export const TENANT_ANNOUNCEMENT_RECIPIENTS_MAX = 5000
export const TENANT_ANNOUNCEMENT_PAGE_LIMIT_MAX = 50

/** Plain text: unify line endings and trim the outer whitespace. Idempotent. */
export function normalizeAnnouncementText(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim()
}

const textField = (label: string, max: number) => z.preprocess(
  value => (typeof value === 'string' ? normalizeAnnouncementText(value) : value),
  z.string()
    .min(1, `${label} không được để trống`)
    .max(max, `${label} tối đa ${max} ký tự`),
)

export const tenantAnnouncementTitleSchema = textField('Tiêu đề', TENANT_ANNOUNCEMENT_TITLE_MAX)
export const tenantAnnouncementBodySchema = textField('Nội dung', TENANT_ANNOUNCEMENT_BODY_MAX)

const audienceIds = z.array(z.string().uuid()).max(TENANT_ANNOUNCEMENT_AUDIENCE_IDS_MAX)

export const tenantAnnouncementAudienceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('building'), ids: audienceIds.max(0).optional().default([]) }),
  z.object({ mode: z.literal('rooms'), ids: audienceIds.min(1, 'Chọn ít nhất một phòng') }),
  z.object({ mode: z.literal('tenants'), ids: audienceIds.min(1, 'Chọn ít nhất một người nhận') }),
])

export const tenantAnnouncementPreviewSchema = z.object({
  audience: tenantAnnouncementAudienceSchema,
})

export const tenantAnnouncementPublishSchema = z.object({
  title: tenantAnnouncementTitleSchema,
  body: tenantAnnouncementBodySchema,
  audience: tenantAnnouncementAudienceSchema,
  idempotencyKey: z.string().uuid(),
  expectedRecipientIds: z.array(z.string().uuid()).min(1).max(TENANT_ANNOUNCEMENT_RECIPIENTS_MAX),
})

export const tenantAnnouncementListQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema(TENANT_ANNOUNCEMENT_PAGE_LIMIT_MAX),
})

export const tenantAnnouncementIdSchema = z.string().uuid()

export type TenantAnnouncementAudienceInput = z.infer<typeof tenantAnnouncementAudienceSchema>
export type TenantAnnouncementPreviewInput = z.infer<typeof tenantAnnouncementPreviewSchema>
export type TenantAnnouncementPublishInput = z.infer<typeof tenantAnnouncementPublishSchema>
export type TenantAnnouncementListQuery = z.infer<typeof tenantAnnouncementListQuerySchema>
