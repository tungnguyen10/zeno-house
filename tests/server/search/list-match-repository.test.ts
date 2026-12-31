import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

const event = { context: {} } as never

beforeEach(() => vi.clearAllMocks())

describe('ListMatchRepository', () => {
  it('calls search_match_ids with the exact arguments and returns the ids', async () => {
    rpc.mockResolvedValue({ data: ['r-1'], error: null })
    const { ListMatchRepository } = await import('../../../server/repositories/list-match')
    await expect(ListMatchRepository.matchIds(event, {
      type: 'tenant', term: 'hang', buildingIds: ['b-1'], sensitiveTenantIds: ['t-1'], sensitiveAll: false,
    })).resolves.toEqual(['r-1'])
    expect(rpc).toHaveBeenCalledWith('search_match_ids', {
      p_type: 'tenant', p_term: 'hang', p_building_ids: ['b-1'], p_sensitive_tenant_ids: ['t-1'], p_sensitive_all: false,
    })
  })

  it('maps a match-ids database error to a 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'secret detail', code: 'XX000' } })
    const { ListMatchRepository } = await import('../../../server/repositories/list-match')
    const error = await ListMatchRepository.matchIds(event, {
      type: 'room', term: 'a', buildingIds: ['b-1'], sensitiveTenantIds: [], sensitiveAll: false,
    }).catch(e => e)
    expect(error.statusCode).toBe(500)
  })
})
