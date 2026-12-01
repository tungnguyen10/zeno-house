import { BuildingQaCloneService } from '../../../services/buildings/qa-clone'
import { buildingQaCloneSchema } from '~/utils/validators/buildings'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  const input = await parseBody(event, buildingQaCloneSchema)

  const result = await BuildingQaCloneService.clone(event, user, id, input)
  return { data: result }
})
