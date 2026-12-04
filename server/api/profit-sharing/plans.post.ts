import { profitSharePlanSaveSchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, profitSharePlanSaveSchema)
  return { data: await ProfitSharingService.savePlan(event, user, input) }
})
