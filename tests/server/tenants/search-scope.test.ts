import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const m = vi.hoisted(() => ({
  visible: vi.fn(),
  repo: {
    findCreatedTenantIdsByActor: vi.fn(), findAccessFacts: vi.fn(), findUnassignedTenantIds: vi.fn(),
    findTenantIdsForBuildings: vi.fn(), resolveScopedTenantIds: vi.fn(), findAllActiveIds: vi.fn(), findAll: vi.fn(),
  },
  access: vi.fn(),
  resolveTenants: vi.fn(),
  findByIdentifier: vi.fn(),
}))
vi.mock('../../../server/repositories/tenants', () => ({ TenantRepository: m.repo }))
vi.mock('../../../server/utils/scope', () => ({ getVisibleBuildingIds: m.visible, getAssignedBuildingIds: vi.fn(), canDeleteMasterData: vi.fn() }))
vi.mock('../../../server/services/tenants/authorization', () => ({ TenantAuthorizationService: { resolveAccessMany: m.access, resolveTenants: m.resolveTenants } }))
vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: { findByIdentifier: m.findByIdentifier } }))
vi.mock('../../../server/utils/db', () => ({ db: vi.fn() }))
vi.mock('../../../server/services/search/list-match', () => ({ listMatchIds: vi.fn(async () => null) }))

const event = { context: {} } as never
const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const admin = { id: 'a-1', app_metadata: { role: 'admin' } } as AuthUser
const level = (value: string) => ({ level: value })
const load = async () => (await import('../../../server/services/tenants')).TenantService

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', () => true)
  m.repo.findCreatedTenantIdsByActor.mockResolvedValue(['t-new', 't-old'])
  m.repo.findAccessFacts.mockResolvedValue(new Map([
    ['t-new', { everContracted: false }], ['t-old', { everContracted: true }],
  ]))
  m.repo.findAll.mockResolvedValue({ items: [], total: 0 })
  m.resolveTenants.mockResolvedValue(new Map())
})

describe('TenantService.searchScope', () => {
  it('uses the list scope for an owner and keeps only visible and full tenants', async () => {
    m.visible.mockResolvedValue(['b-1'])
    m.repo.resolveScopedTenantIds.mockResolvedValue(['t-1', 't-2', 't-3'])
    m.access.mockResolvedValue(new Map([['t-1', level('full')], ['t-2', level('basic')], ['t-3', level('none')]]))
    const service = await load()
    const result = await service.searchScope(event, owner)
    expect(m.repo.resolveScopedTenantIds).toHaveBeenCalledWith(event, { buildingIds: ['b-1'], includeIds: ['t-new'], activeScopeOnly: true })
    expect(m.access).toHaveBeenCalledWith(event, owner, ['t-1', 't-2', 't-3'])
    expect(result).toEqual({ tenantIds: ['t-1', 't-2'], fullTenantIds: ['t-1'] })
  })

  it('gives an unscoped admin every active tenant at full level', async () => {
    m.visible.mockResolvedValue(null)
    m.repo.findAllActiveIds.mockResolvedValue(['t-1', 't-2'])
    const service = await load()
    expect(await service.searchScope(event, admin)).toEqual({ tenantIds: ['t-1', 't-2'], fullTenantIds: ['t-1', 't-2'] })
    expect(m.access).not.toHaveBeenCalled()
  })

  it('returns nothing and skips the access lookup when no tenant is in scope', async () => {
    m.visible.mockResolvedValue([])
    m.repo.resolveScopedTenantIds.mockResolvedValue([])
    const service = await load()
    expect(await service.searchScope(event, owner)).toEqual({ tenantIds: [], fullTenantIds: [] })
    expect(m.access).not.toHaveBeenCalled()
  })
})

describe('TenantService.searchScope capability', () => {
  it('rejects callers without tenants.read before any read', async () => {
    const { can } = await import('../../../server/utils/permissions')
    vi.stubGlobal('can', can)
    const service = await load()
    const manager = { id: 'x-1', app_metadata: { role: 'tenant' } } as AuthUser
    await expect(service.searchScope(event, manager)).rejects.toMatchObject({ statusCode: 403 })
    expect(m.visible).not.toHaveBeenCalled()
  })
})

describe('TenantService.list scope (unchanged by the refactor)', () => {
  it('passes the same scope arguments for an owner', async () => {
    m.visible.mockResolvedValue(['b-1'])
    m.repo.findTenantIdsForBuildings.mockResolvedValue(['t-1'])
    m.access.mockResolvedValue(new Map([['t-1', level('full')]]))
    const service = await load()
    await service.list(event, owner, { q: 'an' } as never)
    expect(m.repo.findAll).toHaveBeenCalledWith(event, {
      q: 'an', building_id: undefined, buildingIds: ['b-1'], include_ids: ['t-new'],
      sensitive_search_ids: ['t-1'], active_scope_only: true,
    })
  })

  it('passes the same scope arguments for an admin', async () => {
    m.visible.mockResolvedValue(['b-1'])
    m.repo.findUnassignedTenantIds.mockResolvedValue(['t-u'])
    const service = await load()
    await service.list(event, admin, {} as never)
    expect(m.repo.findAll).toHaveBeenCalledWith(event, {
      building_id: undefined, buildingIds: ['b-1'], include_ids: ['t-u'],
      sensitive_search_ids: undefined, active_scope_only: false,
    })
  })
})
