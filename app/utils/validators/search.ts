import { z } from 'zod'
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH } from '~/utils/constants/search'

export const globalSearchQuerySchema = z.object({
  q: z.string().trim()
    .min(SEARCH_MIN_LENGTH, `Nhập ít nhất ${SEARCH_MIN_LENGTH} ký tự`)
    .max(SEARCH_MAX_LENGTH, `Từ khóa tối đa ${SEARCH_MAX_LENGTH} ký tự`),
  limit: z.coerce.number().int().min(1).max(10).default(5),
})

export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>
