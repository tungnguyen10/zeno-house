import { getBuildingReceivables } from '../../../domains/property'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  return { data: await getBuildingReceivables(event, user, { buildingIdentifier: id }) }
})
