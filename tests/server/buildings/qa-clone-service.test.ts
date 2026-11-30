import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { hasCapability } from '~/utils/constants/permissions'
import { buildingQaCloneSchema } from '~/utils/validators/buildings'

const mocks = vi.hoisted(() => ({
  findByIdentifier: vi.fn(),
  cloneForQa: vi.fn(),
  assertBuildingScope: vi.fn(),
}))

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findByIdentifier: mocks.findByIdentifier },
}))
vi.mock('../../../server/repositories/buildings/qa', () => ({
  BuildingQaRepository: { cloneForQa: mocks.cloneForQa },
}))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope: mocks.assertBuildingScope }))

const SOURCE_ID = '0b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f70'
const QA_ID = '1b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f71'
const KEY = '3b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f73'

const source = { id: SOURCE_ID, slug: 'toa-a', name: 'Tòa A', isQa: false }
const qaBuilding = { id: QA_ID, slug: 'qa-toa-a-1b5f0d3e', name: 'QA - Tòa A', isQa: true, qaSourceBuildingId: SOURCE_ID }
const counts = { room: 3, tenant: 2, invoice: 4 }

function user(role: 'admin' | 'owner' | 'manager'): AuthUser {
  return { id: `${role}-1`, app_metadata: { role } } as AuthUser
}

function event() {
  return { context: { __buildingScope: ['stale'], __visibleBuildingScope: ['stale'] } } as never
}

const input = { name: 'QA - Tòa A', idempotency_key: KEY }

async function service() {
  return (await import('../../../server/services/buildings/qa-clone')).BuildingQaCloneService
}

describe('BuildingQaCloneService.clone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('can', (u: AuthUser, capability: string) => hasCapability(u.app_metadata.role, capability))
    mocks.findByIdentifier.mockImplementation(async (_event: unknown, id: string) =>
      id === QA_ID ? qaBuilding : id === 'toa-a' || id === SOURCE_ID ? source : null)
    mocks.assertBuildingScope.mockResolvedValue(undefined)
    mocks.cloneForQa.mockResolvedValue({ building_id: QA_ID, source_building_id: SOURCE_ID, replayed: false, counts })
  })

  it.each(['admin', 'owner'] as const)('lets an %s with write scope clone and returns the QA building', async (role) => {
    const ev = event()
    const result = await (await service()).clone(ev, user(role), 'toa-a', input)

    expect(mocks.assertBuildingScope).toHaveBeenCalledWith(ev, expect.objectContaining({ id: `${role}-1` }), SOURCE_ID, 'write')
    expect(mocks.cloneForQa).toHaveBeenCalledWith(ev, {
      actorId: `${role}-1`,
      sourceBuildingId: SOURCE_ID,
      name: 'QA - Tòa A',
      idempotencyKey: KEY,
    })
    expect(result).toEqual({ building: qaBuilding, sourceBuildingId: SOURCE_ID, replayed: false, counts })
    expect((ev as { context: Record<string, unknown> }).context.__buildingScope).toBeUndefined()
    expect((ev as { context: Record<string, unknown> }).context.__visibleBuildingScope).toBeUndefined()
  })

  it('forbids managers before reading the building', async () => {
    await expect((await service()).clone(event(), user('manager'), 'toa-a', input))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.findByIdentifier).not.toHaveBeenCalled()
    expect(mocks.cloneForQa).not.toHaveBeenCalled()
  })

  it('forbids an owner outside the source building scope', async () => {
    mocks.assertBuildingScope.mockRejectedValueOnce({ statusCode: 403 })
    await expect((await service()).clone(event(), user('owner'), 'toa-a', input))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.cloneForQa).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown source building', async () => {
    await expect((await service()).clone(event(), user('admin'), 'missing', input))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.cloneForQa).not.toHaveBeenCalled()
  })

  it('refuses to clone a QA building', async () => {
    mocks.findByIdentifier.mockResolvedValueOnce({ ...qaBuilding })
    await expect((await service()).clone(event(), user('admin'), QA_ID, input))
      .rejects.toMatchObject({ statusCode: 409 })
    expect(mocks.cloneForQa).not.toHaveBeenCalled()
  })

  it('returns the same QA building on replay', async () => {
    mocks.cloneForQa.mockResolvedValueOnce({ building_id: QA_ID, source_building_id: SOURCE_ID, replayed: true, counts })
    const result = await (await service()).clone(event(), user('admin'), 'toa-a', input)
    expect(result).toMatchObject({ building: { id: QA_ID }, replayed: true })
  })
})

describe('buildingQaCloneSchema', () => {
  it('requires "QA" in a trimmed 2–100 character name and a uuid idempotency key', () => {
    expect(buildingQaCloneSchema.parse({ name: '  QA - Tòa A ', idempotency_key: KEY }))
      .toEqual({ name: 'QA - Tòa A', idempotency_key: KEY })
    expect(buildingQaCloneSchema.safeParse({ name: 'Tòa A', idempotency_key: KEY }).success).toBe(false)
    expect(buildingQaCloneSchema.safeParse({ name: 'qa tòa a', idempotency_key: KEY }).success).toBe(false)
    expect(buildingQaCloneSchema.safeParse({ name: `QA ${'x'.repeat(100)}`, idempotency_key: KEY }).success).toBe(false)
    expect(buildingQaCloneSchema.safeParse({ name: 'QA - Tòa A', idempotency_key: 'nope' }).success).toBe(false)
  })
})
