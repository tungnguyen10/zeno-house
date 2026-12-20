import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const m = vi.hoisted(() => ({ visible: vi.fn(), assigned: vi.fn(), findVisibleIds: vi.fn(), findHiddenIds: vi.fn(), matchIds: vi.fn() }))
vi.mock('../../../server/utils/scope', () => ({
  getVisibleBuildingIds: m.visible,
  getAssignedBuildingIds: m.assigned,
  listUnscopedBuildingIds: async (_event: unknown, opts: { includeHidden?: boolean } = {}) => [
    ...await m.findVisibleIds(),
    ...(opts.includeHidden ? await m.findHiddenIds() : []),
  ],
}))
vi.mock('../../../server/repositories/list-match', () => ({ ListMatchRepository: { matchIds: m.matchIds } }))

const event = { context: {} } as never
const admin = { id: 'a-1', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser

beforeEach(() => {
  vi.clearAllMocks()
  m.visible.mockResolvedValue(['b-1'])
  m.assigned.mockResolvedValue(['b-1', 'b-9'])
  m.findVisibleIds.mockResolvedValue(['b-1', 'b-2'])
  m.findHiddenIds.mockResolvedValue(['b-h'])
  m.matchIds.mockResolvedValue(['r-1'])
})

const load = async () => (await import('../../../server/utils/list-match')).listMatchIds

describe('listMatchIds', () => {
  it('passes explicit visible ids for an unscoped admin and returns the matched ids', async () => {
    m.visible.mockResolvedValue(null)
    const listMatchIds = await load()
    await expect(listMatchIds(event, admin, 'room', ' nguyen ')).resolves.toEqual(['r-1'])
    expect(m.matchIds).toHaveBeenCalledWith(event, { type: 'room', term: 'nguyen', buildingIds: ['b-1', 'b-2'], sensitiveTenantIds: [], sensitiveAll: false })
  })

  it('passes the caller scope unchanged for a scoped user and strips list separators', async () => {
    const listMatchIds = await load()
    await listMatchIds(event, owner, 'building', 'a, (b)')
    expect(m.matchIds).toHaveBeenCalledWith(event, expect.objectContaining({ term: 'a b', buildingIds: ['b-1'] }))
    expect(m.findVisibleIds).not.toHaveBeenCalled()
  })

  it('adds hidden ids only when an admin lists hidden buildings', async () => {
    m.assigned.mockResolvedValue(null)
    const listMatchIds = await load()
    await listMatchIds(event, admin, 'building', 'toa', { includeHidden: true })
    expect(m.matchIds).toHaveBeenCalledWith(event, expect.objectContaining({ buildingIds: ['b-1', 'b-2', 'b-h'] }))
    expect(m.visible).not.toHaveBeenCalled()
  })

  it('returns [] without calling the RPC when the caller sees no building', async () => {
    m.visible.mockResolvedValue([])
    const listMatchIds = await load()
    await expect(listMatchIds(event, owner, 'room', 'toa')).resolves.toEqual([])
    expect(m.matchIds).not.toHaveBeenCalled()
  })

  it('keeps the legacy filter for tenants when the caller sees no building', async () => {
    m.visible.mockResolvedValue([])
    const listMatchIds = await load()
    await expect(listMatchIds(event, owner, 'tenant', 'toa')).resolves.toBeNull()
    expect(m.matchIds).not.toHaveBeenCalled()
  })

  it('returns null for a blank term and when more than 400 ids match', async () => {
    const listMatchIds = await load()
    await expect(listMatchIds(event, owner, 'room', '  ')).resolves.toBeNull()
    await expect(listMatchIds(event, owner, 'room', undefined)).resolves.toBeNull()
    expect(m.matchIds).not.toHaveBeenCalled()
    m.matchIds.mockResolvedValue(Array.from({ length: 401 }, (_, i) => `r-${i}`))
    await expect(listMatchIds(event, owner, 'room', 'toa')).resolves.toBeNull()
    m.matchIds.mockResolvedValue(Array.from({ length: 400 }, (_, i) => `r-${i}`))
    await expect(listMatchIds(event, owner, 'room', 'toa')).resolves.toHaveLength(400)
  })

  it('marks sensitive matching as all only for admin tenant lists', async () => {
    const listMatchIds = await load()
    await listMatchIds(event, admin, 'tenant', 'hang')
    expect(m.matchIds).toHaveBeenLastCalledWith(event, expect.objectContaining({ sensitiveAll: true, sensitiveTenantIds: [] }))
    await listMatchIds(event, owner, 'tenant', 'hang', { sensitiveTenantIds: ['t-1'] })
    expect(m.matchIds).toHaveBeenLastCalledWith(event, expect.objectContaining({ sensitiveAll: false, sensitiveTenantIds: ['t-1'] }))
    await listMatchIds(event, admin, 'contract_tenant', 'hang', { sensitiveTenantIds: ['t-1'] })
    expect(m.matchIds).toHaveBeenLastCalledWith(event, expect.objectContaining({ sensitiveAll: false }))
  })
})
