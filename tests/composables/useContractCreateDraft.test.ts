import { effectScope, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)
beforeEach(() => { fetchMock.mockReset(); vi.useFakeTimers(); window.localStorage.clear() })
afterEach(() => { vi.useRealTimers() })

describe('useContractCreateDraft', () => {
  it('debounces PUT and clears legacy local drafts', async () => {
    window.localStorage.setItem('contract-form:create', '{"x":1}')
    fetchMock.mockResolvedValue({ data: { updatedAt: '2026-11-11T00:00:00Z' } })
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const d = useContractCreateDraft(() => 'user-a')
    d.schedule({ room_id: 'a' } as never)
    d.schedule({ room_id: 'b' } as never)
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: 'PUT', body: { payload: { room_id: 'b' } } })
    expect(window.localStorage.getItem('contract-form:create')).toBeNull()
  })

  it('restore unwraps the draft payload from the API envelope', async () => {
    fetchMock.mockResolvedValue({ data: { payload: { room_id: 'r-1', tenant_id: 't-1' }, updatedAt: '2026-11-11T00:00:00Z' } })
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const restored = await useContractCreateDraft(() => 'user-a').restore()
    expect(restored).toEqual({ room_id: 'r-1', tenant_id: 't-1' })
  })

  it('restore returns null when there is no draft', async () => {
    fetchMock.mockResolvedValue({ data: null })
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    expect(await useContractCreateDraft(() => 'user-a').restore()).toBeNull()
  })

  it('drops a queued save and a pending restore when the account changes', async () => {
    let resolveRestore!: (response: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise(resolve => { resolveRestore = resolve }))
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const account = ref('user-a')
    const scope = effectScope()
    const draft = scope.run(() => useContractCreateDraft(() => account.value))!
    const restoring = draft.restore()
    draft.schedule({ room_id: 'room-a' })
    account.value = 'user-b'
    resolveRestore({ data: { payload: { room_id: 'room-a' } } })
    expect(await restoring).toBeNull()
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(draft.payload.value).toBeNull()
    scope.stop()
  })

  it('does not recreate a cleared draft when a save is in flight', async () => {
    let resolveSave!: (response: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve }))
    fetchMock.mockResolvedValueOnce({})
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const draft = useContractCreateDraft(() => 'user-a')
    draft.schedule({ room_id: 'room-a' })
    await vi.advanceTimersByTimeAsync(1000)
    const clearing = draft.clear()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    resolveSave({ data: { updatedAt: '2026-11-11T00:00:00Z' } })
    await clearing
    expect(fetchMock).toHaveBeenLastCalledWith('/api/contracts/create-draft', { method: 'DELETE' })
  })
})
