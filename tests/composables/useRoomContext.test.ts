import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const state = vi.hoisted(() => ({ detail: vi.fn() }))
vi.mock('~/composables/useResourceDetail', () => ({ useResourceDetail: state.detail }))

describe('authoritative room actions', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not offer check-in while current contract context is unknown or conflicted', async () => {
    const entity = ref<unknown>(null), error = ref<unknown>(null), isLoading = ref(true)
    state.detail.mockReturnValue({ entity, error, isLoading, refresh: vi.fn() })
    const { useRoomContext } = await import('~/composables/rooms/useRoomContext')
    const context = useRoomContext('qa-101')
    expect(context.canCheckIn.value).toBe(false)
    isLoading.value = false
    error.value = { statusCode: 409 }
    expect(context.canCheckIn.value).toBe(false)
    entity.value = { room: { status: 'available' }, activeContract: null }
    expect(context.canCheckIn.value).toBe(false)
    error.value = null
    expect(context.canCheckIn.value).toBe(true)
    entity.value = { room: { status: 'archived' }, activeContract: null }
    expect(context.canCheckIn.value).toBe(false)
    entity.value = { room: { status: 'occupied' }, activeContract: { id: 'active' } }
    expect(context.canCheckIn.value).toBe(false)
    expect(context.activeContract.value?.id).toBe('active')
  })
})
