import confirmed from './confirmed-free-models.json'
import { resolveAiProviderConfig, type AiProviderConfig } from './provider'
import type { AiRuntimePolicy } from '../../utils/ai-runtime'

export const CONFIRMED_FREE_MODELS: Readonly<Record<string, readonly string[]>> = confirmed

export type LlmUnavailableReason =
  | 'MODEL_DISABLED'
  | 'PAID_MODEL_BLOCKED'
  | 'UNCONFIRMED_MODEL'
  | 'PROVIDER_NOT_CONFIRMED'
  | 'MISSING_KEY'
  | 'QUOTA_UNAVAILABLE'

export type PilotLlmPolicy =
  | { available: true, config: AiProviderConfig, allowedModels: ReadonlySet<string> }
  | { available: false, reason: LlmUnavailableReason }

type RuntimeArg = Parameters<typeof resolveAiProviderConfig>[0]

export function isConfirmedFreeModel(provider: string, model: string): boolean {
  return Object.prototype.hasOwnProperty.call(CONFIRMED_FREE_MODELS, provider)
    && (CONFIRMED_FREE_MODELS[provider] ?? []).includes(model)
}

export function resolvePilotLlmPolicy(runtime: RuntimeArg, policy: AiRuntimePolicy): PilotLlmPolicy {
  if (!policy.modelEnabled) return { available: false, reason: 'MODEL_DISABLED' }

  let config: AiProviderConfig
  try {
    // Production=false: the pilot applies its own stricter checks below.
    config = resolveAiProviderConfig(runtime, false)
  } catch {
    return { available: false, reason: 'UNCONFIRMED_MODEL' }
  }

  if (config.provider !== 'openrouter') return { available: false, reason: 'PROVIDER_NOT_CONFIRMED' }
  if (runtime.aiAllowPaidPrimary === true || config.allowPaidPrimary) {
    return { available: false, reason: 'PAID_MODEL_BLOCKED' }
  }
  for (const model of [config.modelPrimary, config.modelFallback]) {
    if (!model.endsWith(':free')) return { available: false, reason: 'PAID_MODEL_BLOCKED' }
  }
  if (
    config.modelPrimary === config.modelFallback
    || !isConfirmedFreeModel(config.provider, config.modelPrimary)
    || !isConfirmedFreeModel(config.provider, config.modelFallback)
  ) {
    return { available: false, reason: 'UNCONFIRMED_MODEL' }
  }
  if (!config.openrouterApiKey) return { available: false, reason: 'MISSING_KEY' }

  return {
    available: true,
    config,
    allowedModels: new Set([config.modelPrimary, config.modelFallback]),
  }
}
