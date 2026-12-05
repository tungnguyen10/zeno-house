import { profitShareQuerySchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = parseQuery(event, profitShareQuerySchema, 'Tham số không hợp lệ')
  return { data: await ProfitSharingService.getPeriod(event, user, query) }
})
