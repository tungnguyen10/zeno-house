import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findBuilding: vi.fn(),
  findBuildingIdsByUser: vi.fn(),
  previewAudience: vi.fn(),
  getPushEnabled: vi.fn(),
  publish: vi.fn(),
  list: vi.fn(),
  findById: vi.fn(),
  stats: vi.fn(),
  isQaBuilding: vi.fn(async () => false),
}))

vi.mock('../../../server/repositories/buildings', () => ({
  BuildingRepository: { findByIdentifier: mocks.findBuilding },
}))
vi.mock('../../../server/repositories/buildings/qa', () => ({
  BuildingQaRepository: { isQaBuilding: mocks.isQaBuilding },
}))
vi.mock('../../../server/repositories/assignments', () => ({
  AssignmentRepository: { findBuildingIdsByUser: mocks.findBuildingIdsByUser },
}))
vi.mock('../../../server/repositories/tenant-notifications/announcements', () => ({
  TenantAnnouncementRepository: {
    previewAudience: mocks.previewAudience,
    getPushEnabled: mocks.getPushEnabled,
    publish: mocks.publish,
    list: mocks.list,
    findById: mocks.findById,
    stats: mocks.stats,
  },
}))

const BUILDING_ID = '0b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f70'
const OTHER_BUILDING_ID = '1b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f71'
const ANNOUNCEMENT_ID = '2b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f72'
const KEY = '3b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f73'
const T1 = '4b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f74'
const T2 = '5b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f75'
const T3 = '6b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f76'

const users = {
  admin: { id: 'auth-admin', app_metadata: { role: 'admin' } },
  owner: { id: 'auth-owner', app_metadata: { role: 'owner' } },
  manager: { id: 'auth-manager', app_metadata: { role: 'manager' } },
  tenant: { id: 'auth-tenant', app_metadata: { role: 'tenant' } },
} as const

function event() {
  return { context: {} } as never
}

function previewRow(overrides: Record<string, unknown> = {}) {
  return {
    tenant_id: T1,
    full_name: 'Nguyễn Văn A',
    room_id: 'room-1',
    room_number: '101',
    has_portal_account: true,
    active_device_count: 0,
    ...overrides,
  }
}

const publishInput = {
  title: 'Cúp nước sáng thứ Bảy',
  body: 'Tòa nhà tạm ngừng cấp nước từ 8:00 đến 11:00.',
  audience: { mode: 'building' as const, ids: [] },
  idempotencyKey: KEY,
  expectedRecipientIds: [T1, T2],
}

async function service() {
  return (await import('../../../server/services/tenant-notifications/announcements')).TenantAnnouncementService
}

describe('TenantAnnouncementService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isQaBuilding.mockResolvedValue(false)
    vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'production', nonprodWriteBuildingIds: '' }))
    mocks.findBuilding.mockImplementation(async (_event: unknown, identifier: string) => {
      if (identifier === 'toa-a' || identifier === BUILDING_ID) return { id: BUILDING_ID, slug: 'toa-a' }
      if (identifier === 'toa-b' || identifier === OTHER_BUILDING_ID) return { id: OTHER_BUILDING_ID, slug: 'toa-b' }
      return null
    })
    mocks.findBuildingIdsByUser.mockResolvedValue([BUILDING_ID])
    mocks.getPushEnabled.mockResolvedValue(true)
    mocks.previewAudience.mockResolvedValue([
      previewRow({ tenant_id: T1, active_device_count: 2 }),
      previewRow({ tenant_id: T2, full_name: 'Trần Thị B', has_portal_account: false }),
      previewRow({ tenant_id: T3, full_name: 'Lê Văn C', room_number: '102', room_id: 'room-2' }),
    ])
    mocks.publish.mockResolvedValue({
      announcement_id: ANNOUNCEMENT_ID,
      notification_id: 'notification-1',
      replayed: false,
      recipient_count: 2,
      in_portal_count: 1,
      without_account_count: 1,
    })
  })

  describe('permissions and scope', () => {
    it.each(['admin', 'owner', 'manager'] as const)('allows %s to preview and publish in scope', async (role) => {
      const svc = await service()
      await expect(svc.preview(event(), users[role] as never, 'toa-a', { audience: { mode: 'building', ids: [] } })).resolves.toBeTruthy()
      await expect(svc.publish(event(), users[role] as never, 'toa-a', publishInput)).resolves.toMatchObject({ announcementId: ANNOUNCEMENT_ID })
      expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ buildingId: BUILDING_ID, actorId: users[role].id }))
    })

    it('forbids the tenant role from preview, publish and history', async () => {
      const svc = await service()
      await expect(svc.preview(event(), users.tenant as never, 'toa-a', { audience: { mode: 'building', ids: [] } }))
        .rejects.toMatchObject({ statusCode: 403 })
      await expect(svc.publish(event(), users.tenant as never, 'toa-a', publishInput)).rejects.toMatchObject({ statusCode: 403 })
      await expect(svc.list(event(), users.tenant as never, 'toa-a', { page: 1, limit: 20 })).rejects.toMatchObject({ statusCode: 403 })
      expect(mocks.previewAudience).not.toHaveBeenCalled()
      expect(mocks.publish).not.toHaveBeenCalled()
    })

    it('forbids a scoped manager from a building outside the assignment', async () => {
      const svc = await service()
      await expect(svc.preview(event(), users.manager as never, 'toa-b', { audience: { mode: 'building', ids: [] } }))
        .rejects.toMatchObject({ statusCode: 403 })
      await expect(svc.publish(event(), users.manager as never, 'toa-b', publishInput)).rejects.toMatchObject({ statusCode: 403 })
      await expect(svc.list(event(), users.owner as never, 'toa-b', { page: 1, limit: 20 })).rejects.toMatchObject({ statusCode: 404 })
      expect(mocks.publish).not.toHaveBeenCalled()
    })

    it('returns not found for an unknown building', async () => {
      const svc = await service()
      await expect(svc.preview(event(), users.admin as never, 'missing', { audience: { mode: 'building', ids: [] } }))
        .rejects.toMatchObject({ statusCode: 404 })
    })

    it('passes a room outside the building through the server-side audience check (forbidden)', async () => {
      mocks.previewAudience.mockRejectedValueOnce({ statusCode: 403, data: { error: { code: 'FORBIDDEN' } } })
      const svc = await service()
      await expect(svc.preview(event(), users.manager as never, 'toa-a', { audience: { mode: 'rooms', ids: ['7b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f77'] } }))
        .rejects.toMatchObject({ statusCode: 403 })
      expect(mocks.previewAudience).toHaveBeenCalledWith(expect.anything(), BUILDING_ID, { mode: 'rooms', ids: ['7b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f77'] })
    })
  })

  describe('preview', () => {
    it('counts people in portal, with push and without account, never device data', async () => {
      const svc = await service()
      const preview = await svc.preview(event(), users.manager as never, 'toa-a', { audience: { mode: 'building', ids: [] } })
      expect(preview.counts).toEqual({ total: 3, inPortal: 2, withPush: 1, withoutAccount: 1 })
      expect(preview.recipientIds).toEqual([T1, T2, T3])
      expect(preview.pushEnabled).toBe(true)
      expect(preview.recipients[0]).toEqual({
        tenantId: T1,
        fullName: 'Nguyễn Văn A',
        roomId: 'room-1',
        roomNumber: '101',
        hasPortalAccount: true,
        hasPush: true,
      })
      expect(JSON.stringify(preview)).not.toMatch(/endpoint|p256dh|auth_secret|device_count/)
    })

    it('does not count push for people without a healthy account', async () => {
      mocks.previewAudience.mockResolvedValueOnce([previewRow({ has_portal_account: false, active_device_count: 3 })])
      const svc = await service()
      const preview = await svc.preview(event(), users.manager as never, 'toa-a', { audience: { mode: 'building', ids: [] } })
      expect(preview.counts).toEqual({ total: 1, inPortal: 0, withPush: 0, withoutAccount: 1 })
    })
  })

  describe('publish', () => {
    it('blocks a non-production, non-allowlisted building before any write', async () => {
      vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'development', nonprodWriteBuildingIds: OTHER_BUILDING_ID, nonprodDbRef: 'abcdefghij0123456789', public: { supabase: { url: 'https://abcdefghij0123456789.supabase.co' } } }))
      const svc = await service()
      await expect(svc.publish(event(), users.admin as never, 'toa-a', publishInput))
        .rejects.toMatchObject({ statusCode: 403, data: { error: { code: 'NONPROD_WRITE_BLOCKED' } } })
      expect(mocks.publish).not.toHaveBeenCalled()
    })

    it('blocks an allowlisted building without a QA flag before publishing', async () => {
      vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'preview', nonprodWriteBuildingIds: BUILDING_ID, nonprodDbRef: 'abcdefghij0123456789', public: { supabase: { url: 'https://abcdefghij0123456789.supabase.co' } } }))
      const svc = await service()
      await expect(svc.publish(event(), users.admin as never, 'toa-a', publishInput))
        .rejects.toMatchObject({ statusCode: 403, data: { error: { code: 'NONPROD_WRITE_BLOCKED' } } })
      expect(mocks.isQaBuilding).toHaveBeenCalledWith(expect.anything(), BUILDING_ID)
      expect(mocks.publish).not.toHaveBeenCalled()
    })

    it('allows a building flagged QA by the repository without an allowlist entry', async () => {
      vi.stubGlobal('useRuntimeConfig', () => ({ deploymentEnv: 'preview', nonprodWriteBuildingIds: '', nonprodDbRef: 'abcdefghij0123456789', public: { supabase: { url: 'https://abcdefghij0123456789.supabase.co' } } }))
      mocks.isQaBuilding.mockResolvedValueOnce(true)
      const svc = await service()
      await expect(svc.publish(event(), users.admin as never, 'toa-a', publishInput))
        .resolves.toMatchObject({ announcementId: ANNOUNCEMENT_ID })
      expect(mocks.isQaBuilding).toHaveBeenCalledWith(expect.anything(), BUILDING_ID)
      expect(mocks.publish).toHaveBeenCalledOnce()
    })

    it('sends trimmed content, the resolved building id and deduped expected ids to the RPC', async () => {
      const svc = await service()
      await svc.publish(event(), users.manager as never, 'toa-a', {
        ...publishInput,
        title: '  Cúp nước  ',
        body: '  Dòng 1\r\nDòng 2  ',
        expectedRecipientIds: [T2, T1, T2],
      })
      expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), {
        actorId: users.manager.id,
        buildingId: BUILDING_ID,
        title: 'Cúp nước',
        body: 'Dòng 1\nDòng 2',
        audience: { mode: 'building', ids: [] },
        idempotencyKey: KEY,
        expectedRecipientIds: [T1, T2],
      })
    })

    it('returns the same announcement when the same key is replayed', async () => {
      mocks.publish.mockResolvedValueOnce({
        announcement_id: ANNOUNCEMENT_ID,
        notification_id: 'notification-1',
        replayed: true,
        recipient_count: 2,
        in_portal_count: 1,
        without_account_count: 1,
      })
      const svc = await service()
      const result = await svc.publish(event(), users.manager as never, 'toa-a', publishInput)
      expect(result).toEqual({ announcementId: ANNOUNCEMENT_ID, replayed: true, recipientCount: 2, inPortalCount: 1, withoutAccountCount: 1 })
    })

    it('surfaces AUDIENCE_CHANGED from the RPC unchanged', async () => {
      mocks.publish.mockRejectedValueOnce({ statusCode: 409, data: { error: { code: 'AUDIENCE_CHANGED' } } })
      const svc = await service()
      await expect(svc.publish(event(), users.manager as never, 'toa-a', publishInput))
        .rejects.toMatchObject({ statusCode: 409, data: { error: { code: 'AUDIENCE_CHANGED' } } })
    })
  })

  describe('history and result', () => {
    const stats = {
      announcement_id: ANNOUNCEMENT_ID,
      recipient_count: 3,
      inbox_count: 2,
      without_account_count: 1,
      read_count: 1,
      push_state: 'done',
      push_people_count: 1,
      push_device_count: 2,
      push_accepted_count: 1,
      push_failed_count: 1,
      push_skipped_count: 0,
      push_pending_count: 0,
    }
    const row = {
      id: ANNOUNCEMENT_ID,
      building_id: BUILDING_ID,
      title: 'Cúp nước',
      body: 'Nội dung',
      audience: { mode: 'rooms', ids: ['room-1'] },
      created_at: '2026-12-04T01:00:00Z',
    }

    it('lists announcements of the building with counts', async () => {
      mocks.list.mockResolvedValueOnce({ items: [row], total: 1 })
      mocks.stats.mockResolvedValueOnce([stats])
      const svc = await service()
      const result = await svc.list(event(), users.manager as never, 'toa-a', { page: 1, limit: 20 })
      expect(mocks.list).toHaveBeenCalledWith(expect.anything(), BUILDING_ID, { page: 1, limit: 20 })
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 })
      expect(result.data[0]).toMatchObject({
        id: ANNOUNCEMENT_ID,
        title: 'Cúp nước',
        audienceMode: 'rooms',
        audienceSize: 1,
        counts: { recipients: 3, inbox: 2, withoutAccount: 1, read: 1 },
      })
    })

    it('returns result detail with push delivery counts for an announcement of the building only', async () => {
      mocks.findById.mockResolvedValueOnce(row)
      mocks.stats.mockResolvedValueOnce([stats])
      const svc = await service()
      const result = await svc.getResult(event(), users.manager as never, 'toa-a', ANNOUNCEMENT_ID)
      expect(mocks.findById).toHaveBeenCalledWith(expect.anything(), BUILDING_ID, ANNOUNCEMENT_ID)
      expect(result).toMatchObject({
        body: 'Nội dung',
        pushState: 'done',
        push: { people: 1, devices: 2, accepted: 1, failed: 1, skipped: 0, pending: 0 },
      })
    })

    it('returns not found for a missing or malformed announcement id', async () => {
      mocks.findById.mockResolvedValueOnce(null)
      const svc = await service()
      await expect(svc.getResult(event(), users.manager as never, 'toa-a', ANNOUNCEMENT_ID)).rejects.toMatchObject({ statusCode: 404 })
      await expect(svc.getResult(event(), users.manager as never, 'toa-a', 'not-a-uuid')).rejects.toMatchObject({ statusCode: 404 })
    })
  })
})
