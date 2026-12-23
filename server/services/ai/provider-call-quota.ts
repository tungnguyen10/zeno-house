import type { H3Event } from 'h3'
import {
  AiProviderCallRepository,
  AiQuotaObjectMissingError,
  type AiProviderCallOutcome,
  type AiProviderCallReservation,
  type AiProviderCallReserveInput,
} from '../../repositories/ai/provider-calls'

export { AiQuotaObjectMissingError }
export type { AiProviderCallOutcome, AiProviderCallReservation, AiProviderCallReserveInput }

/** How long the LLM path stays closed after the quota functions were found missing. */
export const PROVIDER_CALL_QUOTA_MISSING_TTL_MS = 5 * 60_000

let missingUntil = 0
let warned = false

export function providerCallQuotaAvailable(now: number = Date.now()): boolean {
  return now >= missingUntil
}

export function markProviderCallQuotaMissing(now: number): void {
  missingUntil = now + PROVIDER_CALL_QUOTA_MISSING_TTL_MS
  if (warned) return
  warned = true
  console.warn('[ai] PROVIDER_CALL_QUOTA_MISSING')
}

export function __resetProviderCallQuotaState(): void {
  missingUntil = 0
  warned = false
}

async function guard<T>(now: number, run: () => Promise<T>): Promise<T> {
  if (!providerCallQuotaAvailable(now)) throw new AiQuotaObjectMissingError()
  try {
    return await run()
  } catch (error) {
    if (error instanceof AiQuotaObjectMissingError) markProviderCallQuotaMissing(now)
    throw error
  }
}

export function reserveProviderCall(
  event: H3Event,
  input: AiProviderCallReserveInput,
  now: number,
): Promise<AiProviderCallReservation> {
  return guard(now, () => AiProviderCallRepository.reserve(event, input))
}

export async function completeProviderCall(
  event: H3Event,
  input: { reservationId: string, outcome: AiProviderCallOutcome, httpStatus: number | null },
  now: number,
): Promise<void> {
  try {
    await AiProviderCallRepository.complete(event, input)
  } catch (error) {
    if (error instanceof AiQuotaObjectMissingError) markProviderCallQuotaMissing(now)
    throw error
  }
}
