import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('navigateTo', vi.fn(async () => {}))
vi.stubGlobal('clearNuxtData', vi.fn())

let actor = 'operator'

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  actor = 'operator'
  vi.stubGlobal('useAuthStore', () => ({ user: { sub: actor } }))
})

describe('useRoomBatchCreate', () => {
  const rooms = [{ room_number: 'P201', floor: 2, monthly_rent: 1, area: null }]

  it('replays the same normalized rooms after reload', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ data: [], meta: { room_count: 1, replayed: true } })
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    const { submit } = useRoomBatchCreate('zeno')
    await submit({ rooms, apply_inventory: true })
    await useRoomBatchCreate('zeno').submit({ rooms: [{ ...rooms[0]!, room_number: ' P201 ' }], apply_inventory: true })
    const [u1, o1] = fetchMock.mock.calls[0]!
    const [, o2] = fetchMock.mock.calls[1]!
    expect(u1).toBe('/api/buildings/zeno/rooms/batch')
    expect(o1.body.request_id).toBe(o2.body.request_id)
  })

  it('blocks a changed inventory choice until the prior outcome is resolved', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValue({ data: [] })
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    await useRoomBatchCreate('zeno').submit({ rooms, apply_inventory: true })

    const recovered = useRoomBatchCreate('zeno')
    expect(await recovered.submit({ rooms, apply_inventory: false })).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(recovered.apiError.value).toContain('nội dung ban đầu')

    recovered.clearPendingRequest()
    expect(await recovered.submit({ rooms, apply_inventory: false })).toBe(true)
    expect(fetchMock.mock.calls[1]![1].body.request_id).not.toBe(fetchMock.mock.calls[0]![1].body.request_id)
  })

  it('scopes pending requests to the building and the authenticated account', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValue({ data: [] })
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    await useRoomBatchCreate('zeno').submit({ rooms, apply_inventory: true })
    expect(await useRoomBatchCreate('other').submit({ rooms, apply_inventory: false })).toBe(true)
    actor = 'other-user'
    expect(await useRoomBatchCreate('zeno').submit({ rooms, apply_inventory: false })).toBe(true)

    expect(new Set(fetchMock.mock.calls.map(([, options]) => options.body.request_id)).size).toBe(3)
  })

  it('stores a fingerprint without the submitted room data', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    await useRoomBatchCreate('zeno').submit({ rooms, apply_inventory: true })

    const stored = sessionStorage.getItem(sessionStorage.key(0)!)
    expect(stored).not.toContain('P201')
    expect(JSON.parse(stored!).fingerprint).toMatch(/^[0-9a-f]{64}$/)
  })

  it('blocks double submit while the operation is in flight', async () => {
    let finish!: (response: { data: unknown[] }) => void
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    const { submit } = useRoomBatchCreate('zeno')

    const first = submit({ rooms, apply_inventory: false })
    const second = submit({ rooms, apply_inventory: false })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    finish({ data: [] })

    expect(await first).toBe(true)
    expect(await second).toBe(false)
  })

  it('allows corrected data after a definitive validation rejection', async () => {
    fetchMock.mockRejectedValueOnce({ statusCode: 422, data: { error: { message: 'Danh sách không hợp lệ' } } }).mockResolvedValue({ data: [] })
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    const form = useRoomBatchCreate('zeno')

    expect(await form.submit({ rooms, apply_inventory: true })).toBe(false)
    expect(form.apiError.value).toBe('Danh sách không hợp lệ')
    expect(await form.submit({ rooms, apply_inventory: false })).toBe(true)
    expect(fetchMock.mock.calls[1]![1].body.request_id).not.toBe(fetchMock.mock.calls[0]![1].body.request_id)
  })

  it('exposes duplicates from 409', async () => {
    fetchMock.mockRejectedValue({ statusCode: 409, data: { error: { message: 'Các mã phòng đã tồn tại: P201', details: { reason: 'ROOM_BATCH_DUPLICATE', duplicate_room_numbers: ['P201'] } } } })
    const { useRoomBatchCreate } = await import('~/composables/rooms/useRoomBatchCreate')
    const { submit, duplicateRoomNumbers } = useRoomBatchCreate('zeno')
    expect(await submit({ rooms, apply_inventory: false })).toBe(false)
    expect(duplicateRoomNumbers.value).toEqual(['P201'])
  })
})
