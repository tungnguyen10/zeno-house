import type { H3Event } from 'h3'
import type { AiChatScreen } from '~/types/ai'
import type { AuthUser } from '~/types/auth'
import { resolveAiRuntimePolicy } from '../../../utils/ai-runtime'
import { PILOT_SUGGESTIONS } from '../pilot-chat'
import { defaultAiReadPorts, type AiReadPorts } from './ports'

export const AI_SUGGESTION_LIMIT = 5

export interface AiSuggestionsInput {
  screen: AiChatScreen
  buildingRef?: string
}

/**
 * Starter questions for a screen (design §13.7): only deterministic read questions the actor may ask, so
 * a manager without `billing.read` never sees a money question. A `buildingRef` the actor cannot see is
 * treated as absent, which turns a building screen into the generic one. Pilot off gives an empty list.
 */
export async function listAiSuggestions(
  event: H3Event,
  user: AuthUser,
  input: AiSuggestionsInput,
  ports: AiReadPorts = defaultAiReadPorts(),
): Promise<string[]> {
  const policy = resolveAiRuntimePolicy(useRuntimeConfig(event))
  if (!policy.chatEnabled || !policy.readPilot) return []

  let screen = input.screen
  if (screen === 'building') {
    const reference = input.buildingRef?.trim()
    const refs = reference && can(user, 'buildings.read')
      ? await ports.listAllBuildingRefs(event, user, { scope: 'real' })
      : []
    const inScope = reference ? refs.some(ref => ref.id === reference || ref.slug === reference) : false
    if (!inScope) screen = 'other'
  }

  return PILOT_SUGGESTIONS[screen]
    .filter(suggestion => suggestion.capabilities.every(capability => can(user, capability)))
    .slice(0, AI_SUGGESTION_LIMIT)
    .map(suggestion => suggestion.message)
}
