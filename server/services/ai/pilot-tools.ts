import type { H3Event } from 'h3'
import { tool, zodSchema } from 'ai'
import { z } from 'zod'
import type { AiReadAnswer } from '~/types/ai'
import type { AuthUser } from '~/types/auth'
import type { DataScope } from '~/utils/constants/data-scope'
import { emitAiTelemetry } from '../../utils/ai-telemetry'
import { answerReadIntent, defaultAiReadPorts, type AiReadIntentQuery, type AiReadPorts } from './read'

/** The only tools the read pilot sends to the model: no plan tools, whatever the `aiMutation*` flags say. */
export const PILOT_TOOL_NAMES = ['list_buildings', 'get_building_summary', 'get_portfolio_summary'] as const

const TOPICS = ['occupancy', 'overdue', 'collection', 'pending_operations', 'expiring_contracts'] as const

export interface PilotToolContext {
  event: H3Event
  user: AuthUser
  requestId: string
  conversationId: string
  /** The turn deadline; tools stop with the turn. */
  signal: AbortSignal
  dataScope?: DataScope
  ports?: AiReadPorts
  now?: () => number
  /** Called with +1 when a tool starts and -1 when it ends (success or failure). */
  onToolActivity?: (delta: 1 | -1) => void
}

/** Exactly the `AiReadAnswer` keys, so nothing else from a facade can reach the model. */
function answerOnly(answer: AiReadAnswer): AiReadAnswer {
  return {
    kind: answer.kind,
    intent: answer.intent,
    text: answer.text,
    asOf: answer.asOf,
    scope: answer.scope,
    figures: answer.figures,
    total: answer.total,
    hasMore: answer.hasMore,
    links: answer.links,
    choices: answer.choices,
    source: answer.source,
  }
}

export function buildPilotTools(ctx: PilotToolContext) {
  const ports = ctx.ports ?? defaultAiReadPorts()

  const run = async (toolName: string, query: Omit<AiReadIntentQuery, 'dataScope' | 'now'>): Promise<AiReadAnswer> => {
    ctx.signal.throwIfAborted()
    const startedAt = Date.now()
    ctx.onToolActivity?.(1)
    try {
      const answer = await answerReadIntent(ctx.event, ctx.user, {
        ...query,
        dataScope: ctx.dataScope,
        now: new Date(ctx.now ? ctx.now() : Date.now()),
      }, ports)
      ctx.signal.throwIfAborted()
      emitAiTelemetry(ctx.event, {
        event: 'ai.tool', requestId: ctx.requestId, conversationId: ctx.conversationId,
        toolName, outcome: 'succeeded', durationMs: Date.now() - startedAt,
      })
      return answerOnly(answer)
    }
    catch (error) {
      emitAiTelemetry(ctx.event, {
        event: 'ai.tool', requestId: ctx.requestId, conversationId: ctx.conversationId,
        toolName, outcome: ctx.signal.aborted ? 'aborted' : 'failed', durationMs: Date.now() - startedAt,
        errorCategory: 'INTERNAL_TOOL_FAILURE',
      })
      throw error
    }
    finally {
      ctx.onToolActivity?.(-1)
    }
  }

  return {
    list_buildings: tool({
      description: 'List buildings in the user scope, one page at a time, with the total count. Returns a sourced answer.',
      inputSchema: zodSchema(z.object({
        page: z.number().int().min(1).max(1000).optional(),
        page_size: z.number().int().min(1).max(50).optional(),
      }).strict()),
      execute: async args => run('list_buildings', { intent: 'building_list', page: args.page, pageSize: args.page_size }),
    }),
    get_building_summary: tool({
      description: 'Get one building figure (rooms by default) by building id, slug or name, inside the user scope. Returns a sourced answer.',
      inputSchema: zodSchema(z.object({
        building_ref: z.string().trim().min(1).max(200),
        topic: z.enum(TOPICS).optional(),
      }).strict()),
      execute: async args => run('get_building_summary', { intent: args.topic ?? 'occupancy', buildingRef: args.building_ref }),
    }),
    get_portfolio_summary: tool({
      description: 'Get one figure for every building in the user scope (same numbers as the Dashboard). Returns a sourced answer.',
      inputSchema: zodSchema(z.object({ topic: z.enum(TOPICS) }).strict()),
      execute: async args => run('get_portfolio_summary', { intent: args.topic }),
    }),
  }
}
