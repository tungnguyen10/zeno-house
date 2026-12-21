import { describe, expect, it } from 'vitest'
import { isConfirmedFreeModel, resolvePilotLlmPolicy } from '../../../server/services/ai/model-policy'
import { resolveAiRuntimePolicy } from '../../../server/utils/ai-runtime'

const basePolicy = resolveAiRuntimePolicy({ aiModelEnabled: true } as never)

function runtime(overrides: Record<string, unknown> = {}) {
  return {
    aiProvider: 'openrouter',
    aiOpenrouterApiKey: 'key',
    aiModel: 'nvidia/nemotron-3-super-120b-a12b:free',
    aiModelFallback: 'google/gemma-4-31b-it:free',
    aiAllowPaidPrimary: false,
    ...overrides,
  }
}

function reason(rt: Record<string, unknown>, policy = basePolicy) {
  expect(() => resolvePilotLlmPolicy(rt, policy)).not.toThrow()
  const result = resolvePilotLlmPolicy(rt, policy)
  return result.available ? 'AVAILABLE' : result.reason
}

describe('resolvePilotLlmPolicy', () => {
  it('is available for the confirmed free defaults', () => {
    const result = resolvePilotLlmPolicy(runtime(), basePolicy)
    expect(result.available).toBe(true)
    if (result.available) {
      expect(result.config.modelPrimary).toBe('nvidia/nemotron-3-super-120b-a12b:free')
      expect([...result.allowedModels].sort()).toEqual([
        'google/gemma-4-31b-it:free',
        'nvidia/nemotron-3-super-120b-a12b:free',
      ])
    }
  })

  it('returns a reason instead of throwing', () => {
    expect(reason(runtime({ aiAllowPaidPrimary: true }))).toBe('PAID_MODEL_BLOCKED')
    expect(reason(runtime({ aiModel: 'openai/gpt-4o' }))).toBe('PAID_MODEL_BLOCKED')
    expect(reason(runtime({ aiModel: 'foo/bar:free' }))).toBe('UNCONFIRMED_MODEL')
    expect(reason(runtime({ aiModelFallback: 'foo/bar:free' }))).toBe('UNCONFIRMED_MODEL')
    expect(reason(runtime({ aiModelFallback: 'nvidia/nemotron-3-super-120b-a12b:free' }))).toBe('UNCONFIRMED_MODEL')
    expect(reason(runtime({ aiProvider: 'google' }))).toBe('PROVIDER_NOT_CONFIRMED')
    expect(reason(runtime({ aiOpenrouterApiKey: '' }))).toBe('MISSING_KEY')
    expect(reason(runtime(), { ...basePolicy, modelEnabled: false })).toBe('MODEL_DISABLED')
  })

  it('knows the confirmed list', () => {
    expect(isConfirmedFreeModel('openrouter', 'google/gemma-4-31b-it:free')).toBe(true)
    expect(isConfirmedFreeModel('openrouter', 'openai/gpt-4o')).toBe(false)
    expect(isConfirmedFreeModel('google', 'google/gemma-4-31b-it:free')).toBe(false)
  })
})

describe('pilot runtime flags', () => {
  it('defaults and clamps', () => {
    const policy = resolveAiRuntimePolicy({} as never)
    expect(policy.readPilot).toBe(false)
    expect(policy.modelEnabled).toBe(true)
    expect(policy.globalMinuteLimit).toBe(15)
    expect(policy.userDailyProviderLimit).toBe(10)
    expect(resolveAiRuntimePolicy({ aiGlobalMinuteLimit: 0 } as never).globalMinuteLimit).toBe(1)
  })
})
