import { vi, describe, it, expect, beforeEach } from 'vitest'
import { propertyFixture } from '../../__fixtures__/property/buildings'

const buildingRepoMocks = vi.hoisted(() => ({ findByIdentifier: vi.fn() }))
const roomRepoMocks = vi.hoisted(() => ({ listByBuilding: vi.fn() }))
const assignmentRepoMocks = vi.hoisted(() => ({
  findBuildingIdsByUser: vi.fn(),
  findByUserAndBuilding: vi.fn(),
}))
const requireAuthMock = vi.hoisted(() => vi.fn())

vi.mock('../../../server/repositories/buildings', () => ({ BuildingRepository: buildingRepoMocks }))
vi.mock('../../../server/repositories/rooms', () => ({ RoomRepository: roomRepoMocks }))
vi.mock('../../../server/repositories/assignments', () => ({ AssignmentRepository: assignmentRepoMocks }))
vi.mock('../../../server/utils/auth', () => ({ requireAuth: requireAuthMock }))

vi.stubGlobal('requireAuth', requireAuthMock)
vi.stubGlobal('defineEventHandler', (fn: (event: unknown) => unknown) => fn)
vi.stubGlobal('getRouterParam', (event: { context: { params?: Record<string, string> } }, key: string) => event.context.params?.[key])

const CAPS: Record<string, Set<string>> = {
  owner: new Set(['buildings.read', 'rooms.read']),
  manager: new Set(['buildings.read', 'rooms.read']),
  tenant: new Set(),
}
vi.stubGlobal('can', (user: { app_metadata?: { role?: string } }, capability: string) => {
  const role = user?.app_metadata?.role ?? 'owner'
  return CAPS[role]?.has(capability) ?? false
})

let event = makeEvent()

function makeEvent() {
  // Fresh per test: scope lookups are cached on event.context.
  return { context: { params: { id: 'vinh-tan' } } } as never
}

function asRole(role: string) {
  const user = { id: `user-${role}`, sub: `user-${role}`, app_metadata: { role } }
  requireAuthMock.mockResolvedValue(user)
  return user as never
}

function building(overrides: Record<string, unknown> = {}) {
  return { id: 'building-vinh-tan', isQa: false, ...overrides }
}

beforeEach(() => {
  vi.clearAllMocks()
  event = makeEvent()
  vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'production', public: { propertySummaryV2: false } }))
  buildingRepoMocks.findByIdentifier.mockResolvedValue(building())
  roomRepoMocks.listByBuilding.mockResolvedValue(propertyFixture.vinhTan.rooms)
  assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-vinh-tan'])
  assignmentRepoMocks.findByUserAndBuilding.mockResolvedValue(null)
})

async function loadFacade() {
  return await import('../../../server/domains/property')
}

describe('getBuildingSummary', () => {
  it('owner sees Vĩnh Tân occupancy as 14/16 in the real scope', async () => {
    const user = asRole('owner')
    const { getBuildingSummary } = await loadFacade()
    const summary = await getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' })
    expect(summary.buildingId).toBe('building-vinh-tan')
    expect(summary.occupancy?.occupied).toBe(14)
    expect(summary.occupancy?.total).toBe(16)
    expect(summary.period).toMatch(/^\d{4}-\d{2}$/)
    expect(summary.dataScope).toBe('real')
    expect(summary.dataWarnings).toEqual([])
  })

  it('marks QA buildings with the qa data scope', async () => {
    const user = asRole('owner')
    buildingRepoMocks.findByIdentifier.mockResolvedValue(building({ isQa: true }))
    const { getBuildingSummary } = await loadFacade()
    const summary = await getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' })
    expect(summary.dataScope).toBe('qa')
  })

  it('returns null occupancy and no warnings when the building has no rooms', async () => {
    const user = asRole('owner')
    roomRepoMocks.listByBuilding.mockResolvedValue([])
    const { getBuildingSummary } = await loadFacade()
    const summary = await getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' })
    expect(summary.occupancy).toBeNull()
    expect(summary.dataWarnings).toEqual([])
  })

  it('returns 404 for a manager assigned to another building and never reads rooms', async () => {
    const user = asRole('manager')
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-other'])
    const { getBuildingSummary } = await loadFacade()
    await expect(getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' }))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(roomRepoMocks.listByBuilding).not.toHaveBeenCalled()
  })

  it('returns occupancy for a manager assigned to the building', async () => {
    const user = asRole('manager')
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-vinh-tan'])
    const { getBuildingSummary } = await loadFacade()
    const summary = await getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' })
    expect(summary.occupancy).toMatchObject({ occupied: 14, total: 16 })
    expect(roomRepoMocks.listByBuilding).toHaveBeenCalledWith(event, 'building-vinh-tan')
  })

  it('returns 403 for a tenant', async () => {
    const user = asRole('tenant')
    const { getBuildingSummary } = await loadFacade()
    await expect(getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' }))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(roomRepoMocks.listByBuilding).not.toHaveBeenCalled()
  })

  it('returns 403 when rooms.read is missing', async () => {
    CAPS.owner!.delete('rooms.read')
    try {
      const user = asRole('owner')
      const { getBuildingSummary } = await loadFacade()
      await expect(getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' }))
        .rejects.toMatchObject({ statusCode: 403 })
      expect(roomRepoMocks.listByBuilding).not.toHaveBeenCalled()
    }
    finally {
      CAPS.owner!.add('rooms.read')
    }
  })

  it('warns about unknown room statuses', async () => {
    const user = asRole('owner')
    roomRepoMocks.listByBuilding.mockResolvedValue([
      ...propertyFixture.vinhTan.rooms,
      { id: 'r-weird', building_id: 'building-vinh-tan', status: 'weird' },
    ])
    const { getBuildingSummary } = await loadFacade()
    const summary = await getBuildingSummary(event, user, { buildingIdentifier: 'vinh-tan' })
    expect(summary.dataWarnings[0]?.code).toBe('UNKNOWN_ROOM_STATUS')
  })
})

describe('flags', () => {
  it('reads propertySummaryV2 from public runtime config', async () => {
    const { propertySummaryV2Enabled } = await import('../../../server/domains/property/flags')
    expect(propertySummaryV2Enabled()).toBe(false)
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { propertySummaryV2: true } }))
    expect(propertySummaryV2Enabled()).toBe(true)
  })
})

describe('GET /api/buildings/[id]/summary', () => {
  it('returns the { data } envelope', async () => {
    asRole('owner')
    const { default: handler } = await import('../../../server/api/buildings/[id]/summary.get')
    const res = await handler({ context: { params: { id: 'vinh-tan' } } } as never) as { data: { occupancy: { total: number } } }
    expect(res.data.occupancy.total).toBe(16)
  })

  it('returns 200 with occupancy for a manager assigned to the building', async () => {
    asRole('manager')
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-vinh-tan'])
    const { default: handler } = await import('../../../server/api/buildings/[id]/summary.get')
    const res = await handler({ context: { params: { id: 'vinh-tan' } } } as never) as { data: { occupancy: { occupied: number, total: number } } }
    expect(res.data.occupancy).toMatchObject({ occupied: 14, total: 16 })
  })
})
