import { profitAllocationLockSchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, profitAllocationLockSchema)
  return { data: await ProfitSharingService.lockAllocation(event, user, input) }
})
