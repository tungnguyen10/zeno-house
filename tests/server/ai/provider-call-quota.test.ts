import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AiQuotaObjectMissingError,
  __resetProviderCallQuotaState,
  completeProviderCall,
  providerCallQuotaAvailable,
  reserveProviderCall,
} from '../../../server/services/ai/provider-call-quota'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

const SUBJECT = 'a'.repeat(64)
const T0 = Date.UTC(2026, 11, 22, 9, 0, 0)
const input = {
  provider: 'openrouter',
  model: 'google/gemma-4-31b-it:free',
  subjectHash: SUBJECT,
  requestId: 'request-1',
  dailyLimit: 40,
  minuteLimit: 15,
  userDailyLimit: 10,
  cooldownSeconds: 60,
}
const event = { context: {} } as never

describe('provider call quota', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    __resetProviderCallQuotaState()
  })

  it('reserves through a normal POST rpc without p_now and reads the first row', async () => {
    rpc.mockResolvedValue({
      data: [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: 'res-1' }],
      error: null,
    })
    await expect(reserveProviderCall(event, input, T0)).resolves.toEqual({
      allowed: true, reason: null, retryAfterSeconds: 0, reservationId: 'res-1',
    })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc.mock.calls[0]).toHaveLength(2)
    expect(rpc).toHaveBeenCalledWith('reserve_ai_provider_call', {
      p_provider: 'openrouter',
      p_model: 'google/gemma-4-31b-it:free',
      p_subject_hash: SUBJECT,
      p_request_id: 'request-1',
      p_daily_limit: 40,
      p_minute_limit: 15,
      p_user_daily_limit: 10,
      p_cooldown_seconds: 60,
    })
    expect(rpc.mock.calls[0]![1]).not.toHaveProperty('p_now')
  })

  it('maps a denial with its reason and retry delay', async () => {
    rpc.mockResolvedValue({
      data: [{ allowed: false, reason: 'minute_quota', retry_after_seconds: 12, reservation_id: null }],
      error: null,
    })
    await expect(reserveProviderCall(event, input, T0)).resolves.toEqual({
      allowed: false, reason: 'minute_quota', retryAfterSeconds: 12, reservationId: null,
    })
  })

  it('closes the LLM path for 5 minutes when the function is missing and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })

    await expect(reserveProviderCall(event, input, T0)).rejects.toBeInstanceOf(AiQuotaObjectMissingError)
    expect(providerCallQuotaAvailable(T0 + 1_000)).toBe(false)
    // Second turn: still closed, no new rpc, no second warning.
    await expect(reserveProviderCall(event, input, T0 + 60_000)).rejects.toBeInstanceOf(AiQuotaObjectMissingError)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls.filter(call => call[0] === '[ai] PROVIDER_CALL_QUOTA_MISSING')).toHaveLength(1)

    expect(providerCallQuotaAvailable(T0 + 5 * 60_000 - 1)).toBe(false)
    expect(providerCallQuotaAvailable(T0 + 5 * 60_000)).toBe(true)

    // Still missing after the window: closed again, still only one warning per instance.
    await expect(reserveProviderCall(event, input, T0 + 5 * 60_000)).rejects.toBeInstanceOf(AiQuotaObjectMissingError)
    expect(warn.mock.calls.filter(call => call[0] === '[ai] PROVIDER_CALL_QUOTA_MISSING')).toHaveLength(1)
  })

  it.each(['42883', '42P01'])('treats %s as a missing quota object', async (code) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockResolvedValue({ data: null, error: { code, message: 'missing' } })
    await expect(reserveProviderCall(event, input, T0)).rejects.toBeInstanceOf(AiQuotaObjectMissingError)
    expect(providerCallQuotaAvailable(T0)).toBe(false)
  })

  it('maps other database errors to a 500 without closing the path', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } })
    await expect(reserveProviderCall(event, input, T0)).rejects.toMatchObject({ statusCode: 500 })
    expect(providerCallQuotaAvailable(T0)).toBe(true)
  })

  it('completes a reservation and treats a false result as a no-op', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    await expect(completeProviderCall(event, {
      reservationId: 'res-1', outcome: 'failed', httpStatus: 500,
    }, T0)).resolves.toBeUndefined()
    expect(rpc).toHaveBeenCalledWith('complete_ai_provider_call', {
      p_reservation_id: 'res-1', p_outcome: 'failed', p_http_status: 500,
    })
  })
})
