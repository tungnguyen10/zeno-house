import { z } from 'zod'
import { profitDistributionVoidSchema } from '~/utils/validators/profit-sharing'
import { ProfitSharingService } from '../../../../services/profit-sharing'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success) throwValidationError('Mã khoản chi không hợp lệ')
  const input = await parseBody(event, profitDistributionVoidSchema)
  return { data: await ProfitSharingService.voidDistribution(event, user, id.data, input) }
})
