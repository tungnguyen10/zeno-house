import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const fetchMock = vi.fn()

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  fetchMock.mockReset()
  const vue = await import('vue')
  vi.stubGlobal('ref', vue.ref)
  vi.stubGlobal('computed', vue.computed)
  vi.stubGlobal('watch', vue.watch)
  vi.stubGlobal('apiFetch', fetchMock)
})

const group = (title: string) => ({ query: title, partial: false, groups: [{ type: 'room', label: 'Phòng', hasMore: false, moreHref: null, items: [{ type: 'room', id: title, title, subtitle: null, href: `/r/${title}` }] }] })

describe('useGlobalSearch', () => {
  it('waits for two characters and debounces', async () => {
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 250 })
    search.term.value = 'a'
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue({ data: group('ab') })
    search.term.value = 'ab'
    await nextTick()
    vi.advanceTimersByTime(249)
    expect(fetchMock).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await vi.runAllTimersAsync()
    expect(fetchMock).toHaveBeenCalledWith('/api/search', { query: { q: 'ab' } })
    expect(search.flatItems.value.map(item => item.id)).toEqual(['ab'])
    expect(search.status.value).toBe('ready')
  })

  it('drops a slower stale response', async () => {
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 0 })
    let resolveFirst!: (value: unknown) => void
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
    fetchMock.mockResolvedValueOnce({ data: group('abc') })
    search.term.value = 'ab'
    await vi.runAllTimersAsync()
    search.term.value = 'abc'
    await vi.runAllTimersAsync()
    resolveFirst({ data: group('ab') })
    await vi.runAllTimersAsync()
    expect(search.flatItems.value.map(item => item.id)).toEqual(['abc'])
  })

  it('shows an error state without throwing', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 0 })
    search.term.value = 'ab'
    await vi.runAllTimersAsync()
    expect(search.status.value).toBe('error')
    expect(search.result.value).toBeNull()
  })

  it('ignores a pending debounced search after reset or a shortened term', async () => {
    fetchMock.mockResolvedValue({ data: group('ab') })
    const { useGlobalSearch } = await import('../../app/composables/useGlobalSearch')
    const search = useGlobalSearch({ debounceMs: 250 })
    search.term.value = 'ab'
    await nextTick()
    search.reset()
    await vi.runAllTimersAsync()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(search.result.value).toBeNull()
    expect(search.status.value).toBe('idle')

    search.term.value = 'abc'
    await nextTick()
    search.term.value = 'a'
    await vi.runAllTimersAsync()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(search.result.value).toBeNull()
    expect(search.status.value).toBe('idle')
  })
})
