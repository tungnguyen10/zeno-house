import type { H3Event } from 'h3'

interface AiTelemetryEvent {
  event: 'ai.request' | 'ai.tool' | 'ai.action' | 'ai.rate_limit' | 'ai.circuit' | 'ai.cleanup' | 'ai.provider_call'
  requestId: string
  conversationId?: string
  durationMs?: number
  outcome?: 'started' | 'succeeded' | 'failed' | 'replayed' | 'rejected' | 'aborted'
  toolName?: string
  actionPlanId?: string
  actionType?: string
  provider?: string
  model?: string
  requestedModel?: string
  fallbackUsed?: boolean
  errorCategory?: string
  /** ai.provider_call: denial reason; never the request body. */
  reason?: string | null
  httpStatus?: number | null
}

export function emitAiTelemetry(event: H3Event, value: AiTelemetryEvent): void {
  const payload = {
    ...value,
    // Query values can carry search terms or tenant filters; log the path only (R-017).
    route: event.path.split('?')[0],
    timestamp: new Date().toISOString(),
  }
  console.warn('[AI_TELEMETRY]', JSON.stringify(payload))
}
