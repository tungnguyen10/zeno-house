import { getBuildingSummary } from '../../../domains/property'
import { buildingSummaryQuerySchema } from '~/utils/validators/buildings'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  const { include } = parseQuery(event, buildingSummaryQuerySchema, 'Tham số không hợp lệ')

  return { data: await getBuildingSummary(event, user, { buildingIdentifier: id, includeRooms: include === 'rooms' }) }
})
