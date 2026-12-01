import { describe, expect, it } from 'vitest'
import { effectScope, ref } from 'vue'
import { usePortalUnsavedChanges } from '~/composables/tenant-portal/usePortalUnsavedChanges'
import { usePwaWorkStatus } from '~/composables/usePwaWorkGuard'

describe('usePortalUnsavedChanges', () => {
  it('does not clear another editor when granting navigation or disposing this guard', () => {
    useState('pwa-work').value = { sequence: 0, editors: {}, operations: {} }
    const first = effectScope()
    const second = effectScope()
    const firstDirty = ref(true)
    const secondDirty = ref(true)
    const firstGuard = first.run(() => usePortalUnsavedChanges(firstDirty))!
    second.run(() => usePortalUnsavedChanges(secondDirty))
    firstDirty.value = false
    firstGuard.allowNextLeave()
    expect(usePwaWorkStatus().dirty.value).toBe(true)
    first.stop()
    expect(usePwaWorkStatus().dirty.value).toBe(true)
    secondDirty.value = false
    expect(usePwaWorkStatus().dirty.value).toBe(false)
    second.stop()
  })

  it('allows clean navigation immediately', () => {
    const guard = usePortalUnsavedChanges(ref(false))
    expect(guard.guardRouteLeave()).toBe(true)
    expect(guard.discardOpen.value).toBe(false)
  })

  it('blocks dirty navigation until the tenant confirms discard', async () => {
    const guard = usePortalUnsavedChanges(ref(true))
    const decision = guard.guardRouteLeave()
    expect(guard.discardOpen.value).toBe(true)

    guard.discardChanges()

    await expect(decision).resolves.toBe(true)
  })

  it('keeps the tenant on the form when the sheet closes', async () => {
    const guard = usePortalUnsavedChanges(ref(true))
    const decision = guard.guardRouteLeave()

    guard.onDiscardSheetUpdate(false)

    await expect(decision).resolves.toBe(false)
  })

  it('reuses the pending choice when navigation is requested repeatedly', async () => {
    const guard = usePortalUnsavedChanges(ref(true))
    const first = guard.guardRouteLeave()
    const second = guard.guardRouteLeave()
    expect(second).toBe(first)
    guard.keepEditing()
    await expect(first).resolves.toBe(false)
    await expect(second).resolves.toBe(false)
  })

  it('marks hard refresh as unsafe only while dirty', () => {
    const dirty = ref(true)
    const guard = usePortalUnsavedChanges(dirty)
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent

    guard.onBeforeUnload(event)
    expect(event.defaultPrevented).toBe(true)

    dirty.value = false
    const cleanEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    guard.onBeforeUnload(cleanEvent)
    expect(cleanEvent.defaultPrevented).toBe(false)
  })
})
