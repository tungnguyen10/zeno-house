import type { H3Event } from 'h3'
import { db } from '../../utils/db'

/** The per-call quota table or functions are not deployed yet (PGRST202 / 42883 / 42P01). */
export class AiQuotaObjectMissingError extends Error {
  constructor() {
    super('AI provider call quota objects are missing')
    this.name = 'AiQuotaObjectMissingError'
  }
}

export type AiProviderCallDenyReason = 'circuit_open' | 'daily_quota' | 'minute_quota' | 'user_daily_quota'
export type AiProviderCallOutcome = 'succeeded' | 'failed' | 'aborted'

export interface AiProviderCallReserveInput {
  provider: string
  model: string
  subjectHash: string
  requestId: string
  dailyLimit: number
  minuteLimit: number
  userDailyLimit: number
  cooldownSeconds: number
}

export interface AiProviderCallReservation {
  allowed: boolean
  reason: AiProviderCallDenyReason | string | null
  retryAfterSeconds: number
  reservationId: string | null
}

type UntypedRpc = (name: string, args: Record<string, unknown>) => Promise<{
  data: unknown
  error: { code?: string, message: string } | null
}>

const MISSING_CODES = new Set(['PGRST202', '42883', '42P01'])

function untypedRpc(event: H3Event): UntypedRpc {
  const client = db(event)
  // The functions are not in the generated types until the migration is applied.
  return client.rpc.bind(client) as unknown as UntypedRpc
}

function checkError(error: { code?: string, message: string } | null, context: string): void {
  if (!error) return
  if (error.code && MISSING_CODES.has(error.code)) throw new AiQuotaObjectMissingError()
  throwDbError(error, context)
}

export const AiProviderCallRepository = {
  async reserve(event: H3Event, input: AiProviderCallReserveInput): Promise<AiProviderCallReservation> {
    // Normal POST rpc (the function inserts). Never pass p_now: the windows use the DB clock only.
    const { data, error } = await untypedRpc(event)('reserve_ai_provider_call', {
      p_provider: input.provider,
      p_model: input.model,
      p_subject_hash: input.subjectHash,
      p_request_id: input.requestId,
      p_daily_limit: input.dailyLimit,
      p_minute_limit: input.minuteLimit,
      p_user_daily_limit: input.userDailyLimit,
      p_cooldown_seconds: input.cooldownSeconds,
    })
    checkError(error, 'ai.providerCalls.reserve')
    const row = (Array.isArray(data) ? data[0] : null) as {
      allowed?: unknown
      reason?: unknown
      retry_after_seconds?: unknown
      reservation_id?: unknown
    } | null | undefined
    if (!row || typeof row.allowed !== 'boolean') {
      throwInternal(new Error('Empty AI provider call reservation'), 'ai.providerCalls.reserve')
    }
    const reservationId = typeof row.reservation_id === 'string' ? row.reservation_id : null
    if (row.allowed && !reservationId) {
      throwInternal(new Error('AI provider call reservation without id'), 'ai.providerCalls.reserve')
    }
    const retryAfter = Number(row.retry_after_seconds)
    return {
      allowed: row.allowed,
      reason: typeof row.reason === 'string' ? row.reason : null,
      retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : 1,
      reservationId,
    }
  },

  /** A false result (already completed or unknown id) is a no-op, not an error. */
  async complete(event: H3Event, input: {
    reservationId: string
    outcome: AiProviderCallOutcome
    httpStatus: number | null
  }): Promise<void> {
    const { error } = await untypedRpc(event)('complete_ai_provider_call', {
      p_reservation_id: input.reservationId,
      p_outcome: input.outcome,
      p_http_status: input.httpStatus,
    })
    checkError(error, 'ai.providerCalls.complete')
  },
}
