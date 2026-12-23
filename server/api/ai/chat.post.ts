import { aiChatRequestSchema } from '~/utils/validators/ai'
import { streamAiChat } from '../../services/ai/chat'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const input = await parseBody(event, aiChatRequestSchema)
  const response = await streamAiChat(event, user, { id: input.id, message: input.message, context: input.context })

  return sendWebResponse(event, response)
})
