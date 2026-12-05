import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useInitialSectionScroll } from '~/composables/contracts/useInitialSectionScroll'

vi.stubGlobal('nextTick', nextTick)
vi.stubGlobal('watch', (await import('vue')).watch)

const ids = ['payments', 'meter-readings']

function stubSection() {
  const scrollIntoView = vi.fn()
  vi.spyOn(document, 'getElementById').mockReturnValue({ scrollIntoView } as unknown as HTMLElement)
  return scrollIntoView
}

describe('useInitialSectionScroll', () => {
  afterEach(() => vi.restoreAllMocks())

  it('scrolls once for an already loaded contract and ignores later changes', async () => {
    const scrollIntoView = stubSection()
    const contract = ref<unknown>({ id: 'c-1' })
    useInitialSectionScroll(contract, () => '#payments', ids)
    await nextTick()
    await nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    contract.value = { id: 'c-1', refreshed: true }
    await nextTick()
    await nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('waits for the contract, and never scrolls for an unknown hash', async () => {
    const scrollIntoView = stubSection()
    const contract = ref<unknown>(null)
    useInitialSectionScroll(contract, () => '#meter-readings', ids)
    await nextTick()
    expect(scrollIntoView).not.toHaveBeenCalled()
    contract.value = { id: 'c-1' }
    await nextTick()
    await nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    const other = stubSection()
    useInitialSectionScroll(ref<unknown>({ id: 'c-2' }), () => '#checkout', ids)
    await nextTick()
    await nextTick()
    expect(other).not.toHaveBeenCalled()
  })
})
