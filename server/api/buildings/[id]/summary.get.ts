import { getBuildingSummary } from '../../../modules/property'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  return { data: await getBuildingSummary(event, user, { buildingIdentifier: id }) }
})
