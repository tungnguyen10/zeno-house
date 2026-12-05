import { GlobalSearchService } from '../../services/search'
import { globalSearchQuerySchema } from '~/utils/validators/search'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = parseQuery(event, globalSearchQuerySchema, 'Từ khóa tìm kiếm không hợp lệ')
  return { data: await GlobalSearchService.search(event, user, input) }
})
