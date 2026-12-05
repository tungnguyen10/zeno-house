import { CheckoutService } from '../../../../services/checkout'
import { checkoutDepositShortfallAckSchema } from '~/utils/validators/checkout'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, checkoutDepositShortfallAckSchema)
  return { data: await CheckoutService.ackDepositShortfall(event, user, getRouterParam(event, 'id')!, input) }
})
