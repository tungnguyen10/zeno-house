import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

beforeEach(() => rpc.mockReset())

describe('ProfitSharingRepository error mapping', () => {
  it.each([
    ['PROFIT_SHARE_OVER_DISTRIBUTED', 409],
    ['PROFIT_SHARE_HAS_DISTRIBUTIONS', 409],
    ['PROFIT_SHARE_REPORT_CHANGED', 409],
    ['PROFIT_SHARE_REPORT_OPEN', 409],
    ['PROFIT_SHARE_FORBIDDEN', 403],
    ['PROFIT_SHARE_NOT_FOUND', 404],
    ['PROFIT_SHARE_SHAREHOLDER_NOT_FOUND', 404],
    ['PROFIT_SHARE_INVALID', 422],
  ])('maps %s to %i with the code as reason', async (code, status) => {
    rpc.mockResolvedValue({ data: null, error: { message: code } })
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    const error = await ProfitSharingRepository.mutateDistribution({} as never, { p_action: 'void', p_distribution_id: 'd-1', p_payload: { void_reason: 'x' }, p_actor_id: 'u' })
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ statusCode: status })
    if (status === 409) expect(JSON.stringify(error)).toContain(code)
  })

  it('treats a raw integrity error from the lock RPC as a generic 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'new row violates check constraint "x"' } })
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    await expect(ProfitSharingRepository.lockAllocation({} as never, 'u', {} as never)).rejects.toMatchObject({ statusCode: 500 })
  })

  it('hides unknown database errors behind the generic 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for table audit_events' } })
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    await expect(ProfitSharingRepository.lockAllocation({} as never, 'u', {} as never)).rejects.toMatchObject({ statusCode: 500 })
  })
})
