import { aiSuggestionsQuerySchema } from '~/utils/validators/ai'
import { listAiSuggestions } from '../../services/ai/read/suggestions'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  requireCapability(user, 'dashboard.read')
  const query = parseQuery(event, aiSuggestionsQuerySchema, 'Tham số không hợp lệ')
  return { data: { suggestions: await listAiSuggestions(event, user, query) } }
})
