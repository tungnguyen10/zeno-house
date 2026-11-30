import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc, from: vi.fn() }) }))

const event = { context: {} } as never
const input = {
  actorId: 'auth-manager',
  buildingId: 'building-1',
  title: 'Cúp nước',
  body: 'Nội dung',
  audience: { mode: 'building' as const, ids: [] },
  idempotencyKey: 'key-1',
  expectedRecipientIds: ['tenant-1'],
}

async function repository() {
  return (await import('../../../server/repositories/tenant-notifications/announcements')).TenantAnnouncementRepository
}

describe('TenantAnnouncementRepository RPC errors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls publish_tenant_announcement with snake_case arguments', async () => {
    rpc.mockResolvedValueOnce({ data: { announcement_id: 'a-1', replayed: false }, error: null })
    const repo = await repository()
    await expect(repo.publish(event, input)).resolves.toMatchObject({ announcement_id: 'a-1' })
    expect(rpc).toHaveBeenCalledWith('publish_tenant_announcement', {
      p_actor: 'auth-manager',
      p_building: 'building-1',
      p_title: 'Cúp nước',
      p_body: 'Nội dung',
      p_audience: { mode: 'building', ids: [] },
      p_idempotency_key: 'key-1',
      p_expected_recipient_ids: ['tenant-1'],
    })
  })

  it('maps AUDIENCE_CHANGED to a 409 with a stable code', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'AUDIENCE_CHANGED' } })
    const repo = await repository()
    await expect(repo.publish(event, input)).rejects.toMatchObject({ statusCode: 409, data: { error: { code: 'AUDIENCE_CHANGED' } } })
  })

  it('maps a room outside the building to forbidden and invalid audiences to validation errors', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'TENANT_ANNOUNCEMENT_ROOM_OUT_OF_SCOPE' } })
    const repo = await repository()
    await expect(repo.previewAudience(event, 'building-1', { mode: 'rooms', ids: ['room-x'] }))
      .rejects.toMatchObject({ statusCode: 403 })
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'TENANT_ANNOUNCEMENT_AUDIENCE_INVALID' } })
    await expect(repo.previewAudience(event, 'building-1', { mode: 'rooms', ids: [] }))
      .rejects.toMatchObject({ statusCode: 422 })
  })

  it('maps an idempotency key reused for different content to a conflict', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'TENANT_ANNOUNCEMENT_IDEMPOTENCY_CONFLICT' } })
    const repo = await repository()
    await expect(repo.publish(event, input)).rejects.toMatchObject({ statusCode: 409 })
  })
})
