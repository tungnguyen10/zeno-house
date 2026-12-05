import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

const event = { context: {} } as never
const args = { term: 'toa', types: ['room' as const], buildingIds: ['b-1'], tenantIds: ['t-1'], fullTenantIds: [], limit: 6 }

beforeEach(() => vi.clearAllMocks())

describe('SearchRepository', () => {
  it('calls the RPC with the exact arguments and returns its data', async () => {
    const data = { building: [], room: [], tenant: [], contract: [], invoice: [] }
    rpc.mockResolvedValue({ data, error: null })
    const { SearchRepository } = await import('../../../server/repositories/search')
    await expect(SearchRepository.searchCoreEntities(event, args)).resolves.toBe(data)
    expect(rpc).toHaveBeenCalledWith('search_core_entities', {
      p_term: 'toa', p_types: ['room'], p_building_ids: ['b-1'], p_tenant_ids: ['t-1'], p_full_tenant_ids: [], p_limit: 6,
    })
  })

  it('maps a database error to a 500 without echoing the error text', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'secret detail toa', code: 'XX000' } })
    const { SearchRepository } = await import('../../../server/repositories/search')
    const error = await SearchRepository.searchCoreEntities(event, args).catch(e => e)
    expect(error.statusCode).toBe(500)
    expect(JSON.stringify(error.data ?? {}) + String(error.statusMessage)).not.toContain('secret detail')
  })

  it('calls search_match_ids with the exact arguments and returns the ids', async () => {
    rpc.mockResolvedValue({ data: ['r-1'], error: null })
    const { SearchRepository } = await import('../../../server/repositories/search')
    await expect(SearchRepository.matchIds(event, {
      type: 'tenant', term: 'hang', buildingIds: ['b-1'], sensitiveTenantIds: ['t-1'], sensitiveAll: false,
    })).resolves.toEqual(['r-1'])
    expect(rpc).toHaveBeenCalledWith('search_match_ids', {
      p_type: 'tenant', p_term: 'hang', p_building_ids: ['b-1'], p_sensitive_tenant_ids: ['t-1'], p_sensitive_all: false,
    })
  })

  it('maps a match-ids database error to a 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'secret detail', code: 'XX000' } })
    const { SearchRepository } = await import('../../../server/repositories/search')
    const error = await SearchRepository.matchIds(event, {
      type: 'room', term: 'a', buildingIds: ['b-1'], sensitiveTenantIds: [], sensitiveAll: false,
    }).catch(e => e)
    expect(error.statusCode).toBe(500)
  })
})
