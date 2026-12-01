import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)

const T1 = '4b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f74'
const T2 = '5b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f75'
const R1 = '6b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f76'
const R2 = '7b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f77'

function resident(tenantId: string, roomId: string, roomNumber: string) {
  return { tenantId, fullName: `Người ${tenantId.slice(0, 2)}`, roomId, roomNumber, hasPortalAccount: true, hasPush: false }
}

function previewResponse(audience: { mode: string; ids: string[] }, recipients = [resident(T1, R1, '101'), resident(T2, R2, '102')]) {
  return {
    data: {
      audience,
      recipientIds: recipients.map(item => item.tenantId).sort(),
      recipients,
      counts: { total: recipients.length, inPortal: recipients.length, withPush: 0, withoutAccount: 0 },
      pushEnabled: false,
    },
  }
}

async function setup() {
  const { useTenantAnnouncementComposer } = await import('../../app/composables/tenant-announcements/useTenantAnnouncementComposer')
  const scope = effectScope()
  const composer = scope.run(() => useTenantAnnouncementComposer('toa-a'))!
  return { composer, scope }
}

describe('useTenantAnnouncementComposer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (url: string, options: { body: { audience?: { mode: string; ids: string[] } } }) => {
      if (url.endsWith('/preview')) return previewResponse(options.body.audience!)
      return { data: { announcementId: 'a-1', replayed: false, recipientCount: 2, inPortalCount: 2, withoutAccountCount: 0 } }
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('loads the building residents as the default audience and lists rooms', async () => {
    const { composer } = await setup()
    await composer.loadDirectory()
    expect(fetchMock).toHaveBeenCalledWith('/api/buildings/toa-a/announcements/preview', expect.objectContaining({
      method: 'POST',
      body: { audience: { mode: 'building', ids: [] } },
    }))
    expect(composer.recipientCount.value).toBe(2)
    expect(composer.rooms.value.map(room => room.roomNumber)).toEqual(['101', '102'])
  })

  it('requires content and a current preview before publishing', async () => {
    const { composer } = await setup()
    await composer.loadDirectory()
    expect(composer.canPublish.value).toBe(false)
    expect(await composer.publish()).toBeNull()
    expect(composer.titleError.value).toBeTruthy()

    composer.title.value = 'Cúp nước'
    composer.body.value = 'Tạm ngừng cấp nước.'
    composer.mode.value = 'rooms'
    await nextTick()
    expect(composer.canPublish.value).toBe(false)
    composer.roomIds.value = [R2]
    await nextTick()
    expect(composer.canPublish.value).toBe(false)
    await vi.runAllTimersAsync()
    expect(composer.canPublish.value).toBe(true)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/buildings/toa-a/announcements/preview', expect.objectContaining({
      body: { audience: { mode: 'rooms', ids: [R2] } },
    }))
  })

  it('sends one idempotency key per draft and the previewed ids, even when clicked twice', async () => {
    const { composer } = await setup()
    await composer.loadDirectory()
    composer.title.value = 'Cúp nước'
    composer.body.value = 'Tạm ngừng cấp nước.'
    const [first, second] = await Promise.all([composer.publish(), composer.publish()])
    expect(first).toMatchObject({ announcementId: 'a-1' })
    expect(second).toBeNull()
    const publishCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/buildings/toa-a/announcements')
    expect(publishCalls).toHaveLength(1)
    expect(publishCalls[0]![1].body).toMatchObject({
      audience: { mode: 'building', ids: [] },
      expectedRecipientIds: [T1, T2].sort(),
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    expect(composer.dirty.value).toBe(false)
  })

  it('keeps the same key on retry after a network error', async () => {
    const { composer } = await setup()
    await composer.loadDirectory()
    composer.title.value = 'Cúp nước'
    composer.body.value = 'Tạm ngừng cấp nước.'
    fetchMock.mockImplementationOnce(async () => { throw new Error('offline') })
    expect(await composer.publish()).toBeNull()
    expect(composer.publishError.value).toBeTruthy()
    await composer.publish()
    const keys = fetchMock.mock.calls
      .filter(([url]) => url === '/api/buildings/toa-a/announcements')
      .map(([, options]) => options.body.idempotencyKey)
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
  })

  it('blocks sending on AUDIENCE_CHANGED until the audience is reviewed again', async () => {
    const { composer } = await setup()
    await composer.loadDirectory()
    composer.title.value = 'Cúp nước'
    composer.body.value = 'Tạm ngừng cấp nước.'
    fetchMock.mockImplementationOnce(async () => {
      throw { data: { error: { code: 'AUDIENCE_CHANGED', message: 'changed' } } }
    })
    expect(await composer.publish()).toBeNull()
    expect(composer.audienceChanged.value).toBe(true)
    expect(composer.canPublish.value).toBe(false)

    fetchMock.mockImplementationOnce(async () => previewResponse({ mode: 'building', ids: [] }, [resident(T1, R1, '101')]))
    await composer.reviewAudience()
    expect(composer.audienceChanged.value).toBe(false)
    expect(composer.recipientCount.value).toBe(1)
    expect(composer.canPublish.value).toBe(true)
  })

  it('marks the draft dirty once anything is typed', async () => {
    const { composer } = await setup()
    expect(composer.dirty.value).toBe(false)
    composer.body.value = 'x'
    expect(composer.dirty.value).toBe(true)
  })
})
