import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { can } from '../../../server/utils/permissions'

const m = vi.hoisted(() => ({ visible: vi.fn(), allVisible: vi.fn(), tenantScope: vi.fn(), rpc: vi.fn() }))
vi.mock('../../../server/utils/scope', () => ({ getVisibleBuildingIds: m.visible }))
vi.mock('../../../server/repositories/buildings/visibility', () => ({ BuildingVisibilityRepository: { findVisibleIds: m.allVisible } }))
vi.mock('../../../server/services/tenants', () => ({ TenantService: { searchScope: m.tenantScope } }))
vi.mock('../../../server/repositories/search', () => ({ SearchRepository: { searchCoreEntities: m.rpc } }))

const event = { context: {} } as never
const admin = { id: 'a-1', app_metadata: { role: 'admin' } } as AuthUser
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const tenantUser = { id: 't-1', app_metadata: { role: 'tenant' } } as AuthUser
const empty = { building: [], room: [], tenant: [], contract: [], invoice: [] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', can)
  m.visible.mockResolvedValue(['b-1'])
  m.allVisible.mockResolvedValue(['b-1', 'b-2'])
  m.tenantScope.mockResolvedValue({ tenantIds: ['tn-1'], fullTenantIds: [] })
  m.rpc.mockResolvedValue({
    ...empty,
    room: [{ id: 'r-1', code: 'toa-a101', room_number: '101', floor: 1, building_id: 'b-1', building_name: 'Tòa A' }],
    tenant: [{ id: 'tn-1', code: 'nva-2026-0001', full_name: 'Nguyễn Văn A' }],
  })
})

const load = async () => (await import('../../../server/services/search')).GlobalSearchService

describe('GlobalSearchService', () => {
  it('passes the resolved scope, the capability-filtered types and limit + 1 to the RPC', async () => {
    const service = await load()
    await service.search(event, owner, { q: '  nguyen  van ', limit: 5 })
    expect(m.rpc).toHaveBeenCalledWith(event, {
      term: 'nguyen van', types: ['building', 'room', 'tenant', 'contract', 'invoice'],
      buildingIds: ['b-1'], tenantIds: ['tn-1'], fullTenantIds: [], limit: 6,
    })
  })

  it('turns the unscoped admin null into the explicit visible id list, never null', async () => {
    m.visible.mockResolvedValue(null)
    const service = await load()
    await service.search(event, admin, { q: 'toa', limit: 5 })
    expect(m.rpc.mock.calls[0]![1].buildingIds).toEqual(['b-1', 'b-2'])
  })

  it('skips types without the capability and never resolves the tenant scope for them', async () => {
    vi.stubGlobal('can', (user: AuthUser, capability: string) => capability !== 'tenants.read' && can(user, capability))
    const service = await load()
    await service.search(event, owner, { q: 'toa', limit: 5 })
    expect(m.tenantScope).not.toHaveBeenCalled()
    expect(m.rpc.mock.calls[0]![1]).toMatchObject({ types: ['building', 'room', 'contract', 'invoice'], tenantIds: [], fullTenantIds: [] })
  })

  it('maps groups in a fixed order, tenant items carry name and code only', async () => {
    const service = await load()
    const result = await service.search(event, owner, { q: 'nguyen', limit: 5 })
    expect(result.groups.map(g => g.type)).toEqual(['room', 'tenant'])
    expect(result.groups[1]!.items).toEqual([{ type: 'tenant', id: 'tn-1', title: 'Nguyễn Văn A', subtitle: 'nva-2026-0001', href: '/dashboard/tenants/nva-2026-0001' }])
  })

  it('drops any tenant row outside the resolved tenant scope (defense in depth)', async () => {
    m.rpc.mockResolvedValue({ ...empty, tenant: [{ id: 'tn-9', code: 'x', full_name: 'Ngoài phạm vi' }] })
    const service = await load()
    expect((await service.search(event, owner, { q: 'ngoai', limit: 5 })).groups).toEqual([])
  })

  it('reports hasMore from the extra row and links to the filtered list', async () => {
    m.rpc.mockResolvedValue({ ...empty, room: Array.from({ length: 3 }, (_, i) => ({ id: `r-${i}`, code: `c-${i}`, room_number: `10${i}`, floor: 1, building_id: 'b-1', building_name: 'Tòa A' })) })
    const service = await load()
    const room = (await service.search(event, owner, { q: '10', limit: 2 })).groups[0]!
    expect(room.items).toHaveLength(2)
    expect(room).toMatchObject({ hasMore: true, moreHref: '/dashboard/rooms?q=10' })
  })

  it('rejects callers without dashboard access before any read', async () => {
    const service = await load()
    await expect(service.search(event, tenantUser, { q: 'toa', limit: 5 })).rejects.toMatchObject({ statusCode: 403 })
    expect(m.visible).not.toHaveBeenCalled()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('returns nothing for a term that is too short', async () => {
    const service = await load()
    expect((await service.search(event, owner, { q: ' a ', limit: 5 })).groups).toEqual([])
    expect(m.visible).not.toHaveBeenCalled()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('returns nothing without a building', async () => {
    m.visible.mockResolvedValue([])
    const service = await load()
    expect((await service.search(event, owner, { q: 'toa', limit: 5 })).groups).toEqual([])
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
