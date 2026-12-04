import { ContractMoveInService } from '../../../services/contracts/move-in-status'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  return { data: await ContractMoveInService.getStatus(event, user, getRouterParam(event, 'id')!) }
})
