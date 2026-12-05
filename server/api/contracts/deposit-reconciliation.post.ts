import { DepositReconciliationService } from '../../services/contracts/deposit-reconciliation'
import { depositReconciliationSubmitSchema } from '~/utils/validators/deposit-reconciliation'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)

  const input = await parseBody(event, depositReconciliationSubmitSchema)

  const data = await DepositReconciliationService.submit(event, user, input)
  return ok(data)
})
