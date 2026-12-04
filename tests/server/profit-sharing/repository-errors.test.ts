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

  it('uses neutral copy for a stale or open report that fits both locking and recording', async () => {
    const { ProfitSharingRepository } = await import('../../../server/repositories/profit-sharing')
    for (const [code, text] of [
      ['PROFIT_SHARE_REPORT_OPEN', 'Báo cáo tháng đang mở. Cần chốt lại báo cáo và chốt lại số chia trước khi ghi nhận.'],
      ['PROFIT_SHARE_REPORT_CHANGED', 'Số liệu tháng đã thay đổi sau khi chốt số chia. Tải lại và chốt lại số chia.'],
    ] as const) {
      rpc.mockResolvedValue({ data: null, error: { message: code } })
      const error = await ProfitSharingRepository.mutateDistribution({} as never, { p_action: 'create', p_distribution_id: null, p_payload: {} as never, p_actor_id: 'u' })
        .catch((e: unknown) => e)
      expect(JSON.stringify(error)).toContain(text)
    }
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
