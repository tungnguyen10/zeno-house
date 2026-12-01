import { beforeEach, describe, expect, it, vi } from 'vitest'

const from = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ from, rpc: vi.fn() }) }))

type Result = { data: unknown; error: unknown }

/** Records the table and filters of each update; resolves with the queued results in order. */
function chains(results: Result[]) {
  const calls: Array<{ table: string; fields: unknown; filters: Array<[string, unknown]> }> = []
  from.mockImplementation((table: string) => {
    const call = { table, fields: undefined as unknown, filters: [] as Array<[string, unknown]> }
    calls.push(call)
    const result = results.shift() ?? { data: [], error: null }
    const chain: Record<string, unknown> = {
      update: (fields: unknown) => {
        call.fields = fields
        return chain
      },
      eq: (column: string, value: unknown) => {
        call.filters.push([column, value])
        return chain
      },
      select: () => chain,
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    }
    return chain
  })
  return calls
}

const event = { context: {} } as never
const accepted = {
  id: 'delivery-1',
  workerId: 'worker-1',
  subscriptionId: 'subscription-1',
  bindingVersion: 2,
  acceptedAt: '2026-12-03T02:00:00.000Z',
}

describe('TenantPushDeliveryRepository lease guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reports a lost lease and leaves the subscription untouched', async () => {
    const calls = chains([{ data: [], error: null }])
    const { TenantPushDeliveryRepository } = await import('../../../server/repositories/tenant-notifications/push-deliveries')

    await expect(TenantPushDeliveryRepository.markAccepted(event, accepted)).resolves.toBe(false)
    expect(calls.map(call => call.table)).toEqual(['tenant_push_deliveries'])
    expect(calls[0]!.filters).toEqual(expect.arrayContaining([
      ['id', 'delivery-1'],
      ['status', 'processing'],
      ['locked_by', 'worker-1'],
    ]))
  })

  it('stamps last_success_at only when the lease update hit the row', async () => {
    const calls = chains([{ data: [{ id: 'delivery-1' }], error: null }, { data: null, error: null }])
    const { TenantPushDeliveryRepository } = await import('../../../server/repositories/tenant-notifications/push-deliveries')

    await expect(TenantPushDeliveryRepository.markAccepted(event, accepted)).resolves.toBe(true)
    expect(calls.map(call => call.table)).toEqual(['tenant_push_deliveries', 'tenant_push_subscriptions'])
    expect(calls[1]!.fields).toEqual({ last_success_at: accepted.acceptedAt })
  })

  it('reports a lost lease for retry, failure, skip, expiry and release', async () => {
    const { TenantPushDeliveryRepository } = await import('../../../server/repositories/tenant-notifications/push-deliveries')
    const guard = { id: 'delivery-1', workerId: 'worker-1' }

    chains([{ data: [], error: null }])
    await expect(TenantPushDeliveryRepository.markRetry(event, { ...guard, nextAttemptAt: accepted.acceptedAt, errorCode: 'http_503' })).resolves.toBe(false)
    chains([{ data: [], error: null }])
    await expect(TenantPushDeliveryRepository.markFailed(event, { ...guard, errorCode: 'http_400' })).resolves.toBe(false)
    chains([{ data: [], error: null }])
    await expect(TenantPushDeliveryRepository.markSkipped(event, { ...guard, reason: 'event_too_old' })).resolves.toBe(false)
    // The provider still reported the endpoint gone: the binding is retired even without the lease.
    const calls = chains([{ data: [], error: null }, { data: null, error: null }])
    await expect(TenantPushDeliveryRepository.markExpired(event, { ...guard, subscriptionId: 's', bindingVersion: 1, errorCode: 'http_410' })).resolves.toBe(false)
    expect(calls.map(call => call.table)).toEqual(['tenant_push_deliveries', 'tenant_push_subscriptions'])
    chains([{ data: [{ id: 'delivery-1' }], error: null }])
    await expect(TenantPushDeliveryRepository.release(event, { ...guard, attemptCount: 1 })).resolves.toBe(true)
  })
})
