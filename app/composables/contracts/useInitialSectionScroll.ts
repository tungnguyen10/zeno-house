import { sectionFromHash } from '~/utils/contracts/section-hash'

// Scrolls to a deep-linked section (#payments) once, the first time the source has a value.
export function useInitialSectionScroll(source: Ref<unknown>, hash: () => string, sectionIds: readonly string[]) {
  let scrolled = false
  watch(source, async (value) => {
    if (!value || scrolled || import.meta.server) return
    scrolled = true
    const section = sectionFromHash(hash(), sectionIds)
    if (!section) return
    await nextTick()
    document.getElementById(section)?.scrollIntoView({ block: 'start' })
  }, { immediate: true })
}
