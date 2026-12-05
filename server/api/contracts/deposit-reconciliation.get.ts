import { DepositReconciliationService } from '../../services/contracts/deposit-reconciliation'
import { depositReconciliationListQuerySchema } from '~/utils/validators/deposit-reconciliation'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)

  const { building_id } = parseQuery(event, depositReconciliationListQuerySchema)

  const data = await DepositReconciliationService.list(event, user, building_id)
  return ok(data)
})
