import type { H3Event } from 'h3'
import type { AiRuntimePolicy } from '../../utils/ai-runtime'
import { emitAiTelemetry } from '../../utils/ai-telemetry'
import {
  AiQuotaObjectMissingError,
  completeProviderCall,
  reserveProviderCall,
  type AiProviderCallOutcome,
} from './provider-call-quota'

/** The outbound request names a model outside the confirmed-free allow-list (or none at all). */
export class AiModelPolicyError extends Error {
  constructor(readonly model: string | null) {
    super('AI model is not allowed by the pilot model policy')
    this.name = 'AiModelPolicyError'
  }
}

/** The shared per-call quota or the provider circuit refused this outbound request. */
export class AiQuotaDeniedError extends Error {
  constructor(readonly reason: string, readonly retryAfterSeconds: number) {
    super(`AI provider call denied: ${reason}`)
    this.name = 'AiQuotaDeniedError'
  }
}

/**
 * Our own quota store failed (lock timeout, connection, unexpected row) while reserving: the provider was not
 * asked, so this must never count against the provider circuit (review M-5). Missing objects keep
 * `AiQuotaObjectMissingError`.
 */
export class AiQuotaStoreError extends Error {
  constructor(override readonly cause: unknown) {
    super('AI provider call quota store failed')
    this.name = 'AiQuotaStoreError'
  }
}

export interface QuotaFetchContext {
  event: H3Event
  provider: string
  subjectHash: string
  requestId: string
  policy: AiRuntimePolicy
  allowedModels: ReadonlySet<string>
  signal: AbortSignal
  baseFetch?: typeof fetch
  now?: () => number
  /**
   * Called once per quota fetch (one chat turn), after the first `ok` response and before that response is
   * returned, so a half-open circuit is closed before the turn's next step reserves (review I-1). Errors are
   * swallowed.
   */
  onProviderSuccess?: () => Promise<void> | void
}

async function readBodyText(input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<string | null> {
  const body = init?.body
  if (typeof body === 'string') return body
  if (body instanceof Uint8Array) return new TextDecoder().decode(body)
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body))
  if (body == null && input instanceof Request) return input.clone().text()
  return null
}

/** Returns the requested model after checking `model` and every `models` entry against the allow-list. */
async function checkModels(
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  allowedModels: ReadonlySet<string>,
): Promise<string> {
  const text = await readBodyText(input, init)
  let parsed: unknown
  try {
    parsed = text === null ? null : JSON.parse(text)
  } catch {
    parsed = null
  }
  if (!parsed || typeof parsed !== 'object') throw new AiModelPolicyError(null)
  const { model, models } = parsed as { model?: unknown, models?: unknown }
  if (typeof model !== 'string' || !allowedModels.has(model)) {
    throw new AiModelPolicyError(typeof model === 'string' ? model : null)
  }
  if (models !== undefined) {
    if (!Array.isArray(models)) throw new AiModelPolicyError(null)
    for (const entry of models) {
      if (typeof entry !== 'string' || !allowedModels.has(entry)) {
        throw new AiModelPolicyError(typeof entry === 'string' ? entry : null)
      }
    }
  }
  return model
}

/** Aborts when either the turn signal or the request's own signal aborts. */
function combineSignals(turn: AbortSignal, request: AbortSignal | undefined): AbortSignal {
  if (!request || request === turn) return turn
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([turn, request])
  const controller = new AbortController()
  for (const source of [turn, request]) {
    if (source.aborted) {
      controller.abort(source.reason)
      break
    }
    source.addEventListener('abort', () => controller.abort(source.reason), { once: true })
  }
  return controller.signal
}

/**
 * A `fetch` for the AI SDK that reserves one shared quota slot before every outbound HTTP request,
 * so SDK retries, fallbacks and tool rounds are each counted (MM-G07).
 */
export function createQuotaFetch(ctx: QuotaFetchContext): typeof fetch {
  const baseFetch = ctx.baseFetch ?? globalThis.fetch
  const now = ctx.now ?? Date.now
  let successReported = false

  const report = (model: string, outcome: AiProviderCallOutcome | 'rejected', reason: string | null, httpStatus: number | null) => {
    emitAiTelemetry(ctx.event, {
      event: 'ai.provider_call',
      requestId: ctx.requestId,
      provider: ctx.provider,
      model,
      outcome,
      reason,
      httpStatus,
    })
  }

  const complete = async (reservationId: string, outcome: AiProviderCallOutcome, httpStatus: number | null) => {
    try {
      await completeProviderCall(ctx.event, { reservationId, outcome, httpStatus }, now())
    } catch {
      // The request already happened; a failed bookkeeping update must not change its result.
      console.warn('[ai] PROVIDER_CALL_COMPLETE_FAILED')
    }
  }

  const quotaFetch = async (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
    const model = await checkModels(input, init, ctx.allowedModels)
    ctx.signal.throwIfAborted()

    const reservation = await reserveProviderCall(ctx.event, {
      provider: ctx.provider,
      model,
      subjectHash: ctx.subjectHash,
      requestId: ctx.requestId,
      dailyLimit: ctx.policy.globalDailyLimit,
      minuteLimit: ctx.policy.globalMinuteLimit,
      userDailyLimit: ctx.policy.userDailyProviderLimit,
      cooldownSeconds: Math.ceil(ctx.policy.circuitCooldownMs / 1000),
    }, now()).catch((error: unknown) => {
      if (error instanceof AiQuotaObjectMissingError) throw error
      throw new AiQuotaStoreError(error)
    })
    if (!reservation.allowed || !reservation.reservationId) {
      const reason = reservation.reason ?? 'denied'
      report(model, 'rejected', reason, null)
      throw new AiQuotaDeniedError(reason, reservation.retryAfterSeconds)
    }

    // The turn may have been cancelled while the reservation was in flight: keep the slot spent, do not send.
    if (ctx.signal.aborted) {
      await complete(reservation.reservationId, 'aborted', null)
      report(model, 'aborted', null, null)
      ctx.signal.throwIfAborted()
    }

    const signal = combineSignals(ctx.signal, init?.signal ?? undefined)
    let response: Response
    try {
      response = await baseFetch(input, { ...init, signal })
    } catch (error) {
      const outcome: AiProviderCallOutcome = signal.aborted ? 'aborted' : 'failed'
      await complete(reservation.reservationId, outcome, null)
      report(model, outcome, null, null)
      throw error
    }

    const outcome: AiProviderCallOutcome = response.ok ? 'succeeded' : 'failed'
    await complete(reservation.reservationId, outcome, response.status)
    report(model, outcome, null, response.status)
    if (response.ok && !successReported && ctx.onProviderSuccess) {
      successReported = true
      try {
        await ctx.onProviderSuccess()
      } catch {
        // Circuit bookkeeping must not change the provider's answer.
      }
    }
    return response
  }

  return quotaFetch as typeof fetch
}
