import { getRoomContext } from '../../../services/rooms/context'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const identifier = getRouterParam(event, 'id')!
  return { data: await getRoomContext(event, user, identifier) }
})
