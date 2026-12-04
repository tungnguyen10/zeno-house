import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const assignmentRepoMocks = vi.hoisted(() => ({
  findBuildingIdsByUser: vi.fn(),
  findByUserAndBuilding: vi.fn(),
}))
const visibilityRepoMocks = vi.hoisted(() => ({
  findHiddenIds: vi.fn(),
  findVisibleIds: vi.fn(),
  findQaIds: vi.fn(),
}))

vi.mock('../../../server/repositories/assignments', () => ({
  AssignmentRepository: assignmentRepoMocks,
}))
vi.mock('../../../server/repositories/buildings/visibility', () => ({
  BuildingVisibilityRepository: visibilityRepoMocks,
}))
vi.mock('../../../server/repositories/tenant-portal/links', () => ({
  getTenantIdForAuthUser: vi.fn(),
}))

function user(role: 'admin' | 'owner' | 'manager'): AuthUser {
  return { id: `${role}-user`, app_metadata: { role } } as AuthUser
}

function event() {
  return { context: {} } as never
}

describe('getVisibleBuildingIds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    visibilityRepoMocks.findHiddenIds.mockResolvedValue([])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue([])
    visibilityRepoMocks.findQaIds.mockResolvedValue([])
  })

  it('keeps admin unscoped while nothing is hidden', async () => {
    const { getVisibleBuildingIds } = await import('../../../server/utils/scope')

    await expect(getVisibleBuildingIds(event(), user('admin'))).resolves.toBeNull()
    expect(visibilityRepoMocks.findVisibleIds).not.toHaveBeenCalled()
  })

  it('gives admin an explicit visible list once something is hidden', async () => {
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['building-hidden'])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue(['building-a', 'building-b'])
    const { getVisibleBuildingIds } = await import('../../../server/utils/scope')

    await expect(getVisibleBuildingIds(event(), user('admin'))).resolves.toEqual([
      'building-a',
      'building-b',
    ])
  })

  it('subtracts hidden buildings from a manager assignment scope', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-a', 'building-b'])
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['building-b'])
    const { getVisibleBuildingIds } = await import('../../../server/utils/scope')

    await expect(getVisibleBuildingIds(event(), user('manager'))).resolves.toEqual(['building-a'])
  })

  it('empties the scope when every assigned building is hidden', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-a'])
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['building-a'])
    const { getVisibleBuildingIds } = await import('../../../server/utils/scope')

    await expect(getVisibleBuildingIds(event(), user('owner'))).resolves.toEqual([])
  })

  it('resolves once per request', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-a'])
    const requestEvent = event()
    const manager = user('manager')
    const { getVisibleBuildingIds } = await import('../../../server/utils/scope')

    await getVisibleBuildingIds(requestEvent, manager)
    await getVisibleBuildingIds(requestEvent, manager)

    expect(visibilityRepoMocks.findHiddenIds).toHaveBeenCalledTimes(1)
    expect(assignmentRepoMocks.findBuildingIdsByUser).toHaveBeenCalledTimes(1)
  })

  it('leaves the permission scope blind to visibility', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['building-a', 'building-b'])
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['building-b'])
    const { getAssignedBuildingIds, assertBuildingScope } = await import('../../../server/utils/scope')

    await expect(getAssignedBuildingIds(event(), user('manager'))).resolves.toEqual([
      'building-a',
      'building-b',
    ])
    // A hidden building still resolves for a direct read.
    await expect(assertBuildingScope(event(), user('manager'), 'building-b', 'read')).resolves.toBeUndefined()
  })
})

describe('getReportingScope', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    visibilityRepoMocks.findHiddenIds.mockResolvedValue([])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue([])
    visibilityRepoMocks.findQaIds.mockResolvedValue([])
  })

  it('keeps admin unscoped for real/all while no QA building exists', async () => {
    const { getReportingScope } = await import('../../../server/utils/scope')
    await expect(getReportingScope(event(), user('admin'), 'real'))
      .resolves.toEqual({ buildingIds: null, dataScope: 'real', qaBuildingIds: [] })
    await expect(getReportingScope(event(), user('admin'), 'all'))
      .resolves.toEqual({ buildingIds: null, dataScope: 'all', qaBuildingIds: [] })
    await expect(getReportingScope(event(), user('admin'), 'qa'))
      .resolves.toEqual({ buildingIds: [], dataScope: 'qa', qaBuildingIds: [] })
    expect(visibilityRepoMocks.findVisibleIds).not.toHaveBeenCalled()
  })

  it('never passes null for admin real scope once a QA building exists', async () => {
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-1'])
    visibilityRepoMocks.findVisibleIds.mockResolvedValue(['a', 'qa-1'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    expect((await getReportingScope(event(), user('admin'), 'real')).buildingIds).toEqual(['a'])
    expect((await getReportingScope(event(), user('admin'), 'qa')).buildingIds).toEqual(['qa-1'])
    expect((await getReportingScope(event(), user('admin'), 'all')).buildingIds).toBeNull()
  })

  it('narrows a manager scope and never widens it', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a', 'qa-1', 'qa-hidden'])
    visibilityRepoMocks.findHiddenIds.mockResolvedValue(['qa-hidden'])
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-1', 'qa-hidden', 'qa-other'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    const real = await getReportingScope(event(), user('manager'), 'real')
    const qa = await getReportingScope(event(), user('manager'), 'qa')
    const all = await getReportingScope(event(), user('manager'), 'all')

    expect(real).toEqual({ buildingIds: ['a'], dataScope: 'real', qaBuildingIds: ['qa-1'] })
    expect(qa.buildingIds).toEqual(['qa-1'])
    expect(all.buildingIds).toEqual(['a', 'qa-1'])
    for (const scope of [real, qa, all]) {
      expect(scope.buildingIds).not.toContain('qa-other')
      expect(scope.buildingIds).not.toContain('qa-hidden')
    }
  })

  it('returns an empty QA scope for a manager without QA assignments', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a'])
    visibilityRepoMocks.findQaIds.mockResolvedValue(['qa-other'])
    const { getReportingScope } = await import('../../../server/utils/scope')

    await expect(getReportingScope(event(), user('manager'), 'qa'))
      .resolves.toEqual({ buildingIds: [], dataScope: 'qa', qaBuildingIds: [] })
  })

  it('loads QA ids once per request', async () => {
    assignmentRepoMocks.findBuildingIdsByUser.mockResolvedValue(['a'])
    const requestEvent = event()
    const { getReportingScope } = await import('../../../server/utils/scope')
    await getReportingScope(requestEvent, user('owner'), 'real')
    await getReportingScope(requestEvent, user('owner'), 'qa')
    expect(visibilityRepoMocks.findQaIds).toHaveBeenCalledTimes(1)
  })
})
