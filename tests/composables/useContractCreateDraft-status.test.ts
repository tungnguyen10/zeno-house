import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('$fetch', fetchMock)
beforeEach(() => { fetchMock.mockReset(); vi.useFakeTimers(); window.localStorage.clear() })
afterEach(() => { vi.useRealTimers() })

const DRAFT_SAVE_ERROR = 'Chưa lưu được bản nháp. Hệ thống sẽ thử lại khi bạn tiếp tục chỉnh sửa.'

describe('useContractCreateDraft autosave status', () => {
  it('sets saveError and clears saving when the PUT rejects', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const draft = useContractCreateDraft(() => 'user-a')
    draft.schedule({ room_id: 'a' } as never)
    await vi.advanceTimersByTimeAsync(1000)
    expect(draft.saveError.value).toBe(DRAFT_SAVE_ERROR)
    expect(draft.saving.value).toBe(false)
  })

  it('clears saveError and records lastSavedAt on the next successful save', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const draft = useContractCreateDraft(() => 'user-a')
    draft.schedule({ room_id: 'a' } as never)
    await vi.advanceTimersByTimeAsync(1000)
    expect(draft.saveError.value).toBe(DRAFT_SAVE_ERROR)

    fetchMock.mockResolvedValueOnce({ data: { updatedAt: '2026-12-04T03:00:00Z' } })
    draft.schedule({ room_id: 'b' } as never)
    await vi.advanceTimersByTimeAsync(1000)
    expect(draft.saveError.value).toBeNull()
    expect(draft.lastSavedAt.value).toBe('2026-12-04T03:00:00Z')
  })

  it('clears saveError when the account changes after a failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const { useContractCreateDraft } = await import('~/composables/contracts/useContractCreateDraft')
    const account = ref('user-a')
    const draft = useContractCreateDraft(() => account.value)
    draft.schedule({ room_id: 'a' } as never)
    await vi.advanceTimersByTimeAsync(1000)
    expect(draft.saveError.value).toBe(DRAFT_SAVE_ERROR)

    account.value = 'user-b'
    await nextTick()
    expect(draft.saveError.value).toBeNull()
  })
})
