import { profitDistributionCreateSchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, profitDistributionCreateSchema)
  return { data: await ProfitSharingService.recordDistribution(event, user, input) }
})
