import { getRoom } from '../../modules/property'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!

  const room = await getRoom(event, user, id)
  return { data: room }
})
