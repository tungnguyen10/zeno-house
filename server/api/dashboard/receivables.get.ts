import { getDashboardReceivables } from '../../services/dashboard/receivables'
import { dashboardSummaryQuerySchema } from '~/utils/validators/data-scope'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = parseQuery(event, dashboardSummaryQuerySchema, 'Tham số không hợp lệ')
  return { data: await getDashboardReceivables(event, user, query) }
})
