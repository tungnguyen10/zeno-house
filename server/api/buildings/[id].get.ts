import { getBuilding } from '../../domains/property'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  const building = await getBuilding(event, user, id)
  return { data: building }
})
