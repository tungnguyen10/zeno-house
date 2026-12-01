import { z } from 'zod'
import { normalizeTenantPhone } from '~/utils/tenant-identity'

export const VIETNAM_PHONE_INVALID_MESSAGE = 'Nhập số điện thoại Việt Nam gồm 10 chữ số, ví dụ 0901 234 567.'

/** Vietnamese numbers only (tap-to-call and zalo.me links), normalised to 0 + 9 digits. */
export function normalizeVietnamPhone(input: string): string | null {
  const normalized = normalizeTenantPhone(input)
  return normalized && /^0\d{9}$/.test(normalized) ? normalized : null
}

const contactPhoneSchema = z.union([z.string(), z.null()])
  .transform((value, ctx) => {
    const trimmed = value?.trim() ?? ''
    if (trimmed === '') return null
    const normalized = normalizeVietnamPhone(trimmed)
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: VIETNAM_PHONE_INVALID_MESSAGE })
      return z.NEVER
    }
    return normalized
  })

/** Only the two published contact numbers; any other building field is rejected. */
export const buildingManagementContactSchema = z.object({
  management_contact_phone: contactPhoneSchema,
  management_contact_zalo: contactPhoneSchema,
}).strict()

export type BuildingManagementContactInput = z.infer<typeof buildingManagementContactSchema>
