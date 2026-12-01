import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { beginPwaOperation, usePwaWorkGuard, usePwaWorkStatus } from '~/composables/usePwaWorkGuard'
import { isPwaRouteGuarded } from '~/utils/pwa/route-policy'

beforeEach(() => {
  useState('pwa-work').value = { sequence: 0, editors: {}, operations: {} }
})

describe('application PWA work registry', () => {
  it('keeps independent editors guarded through another editor save, cancel and disposal', () => {
    const first = effectScope()
    const second = effectScope()
    const firstDirty = ref(true)
    const secondDirty = ref(true)
    first.run(() => usePwaWorkGuard({ dirty: firstDirty }))
    second.run(() => usePwaWorkGuard({ dirty: secondDirty }))
    const state = usePwaWorkStatus()
    firstDirty.value = false // Save on this same route.
    expect(state.dirty.value).toBe(true)
    first.stop()
    expect(state.dirty.value).toBe(true)
    secondDirty.value = false // Cancel only the remaining editor.
    expect(state.blocked.value).toBe(false)
    second.stop()
  })

  it('keeps pending work after editor disposal until its promise settles', async () => {
    const scope = effectScope()
    const dirty = ref(true)
    const busy = ref(true)
    const guard = scope.run(() => usePwaWorkGuard({ dirty, busy }))!
    let settle!: () => void
    const operation = guard.trackOperation(() => new Promise<void>(resolve => { settle = resolve }))
    const state = usePwaWorkStatus()
    scope.stop()
    expect(state.dirty.value).toBe(false)
    expect(state.busy.value).toBe(true)
    settle()
    await operation
    expect(state.blocked.value).toBe(false)
  })

  it('releases rejected or synchronously throwing operations without clearing other work', async () => {
    const guard = usePwaWorkGuard()
    const finishOther = beginPwaOperation()
    await expect(guard.trackOperation(async () => { throw new Error('failed') })).rejects.toThrow('failed')
    await expect(guard.trackOperation(() => { throw new Error('sync') })).rejects.toThrow('sync')
    expect(usePwaWorkStatus().busy.value).toBe(true)
    finishOther()
    finishOther()
    expect(usePwaWorkStatus().blocked.value).toBe(false)
  })

  it('stores only safety flags and does not persist a draft', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem')
    const scope = effectScope()
    const secretDraft = ref('private unsaved content')
    scope.run(() => usePwaWorkGuard({ dirty: () => secretDraft.value.length > 0 }))
    expect(JSON.stringify(useState('pwa-work').value)).not.toContain(secretDraft.value)
    expect(storage).not.toHaveBeenCalled()
    scope.stop()
    storage.mockRestore()
  })

  it('does not share flags between application state containers', () => {
    const original = useState
    const stores = [new Map(), new Map()]
    let app = 0
    vi.stubGlobal('useState', (key: string, init: () => unknown) => {
      if (!stores[app]!.has(key)) stores[app]!.set(key, ref(init()))
      return stores[app]!.get(key)
    })
    try {
      const finish = beginPwaOperation()
      expect(usePwaWorkStatus().busy.value).toBe(true)
      app = 1
      expect(usePwaWorkStatus().busy.value).toBe(false)
      finish()
      app = 0
      expect(usePwaWorkStatus().busy.value).toBe(false)
    }
    finally { vi.stubGlobal('useState', original) }
  })
})

describe('PWA route safety policy', () => {
  it.each(['/dashboard', '/dashboard/settings/profile', '/dashboard/settings/security', '/dashboard/settings/managers', '/dashboard/tenant-support-requests', '/portal/profile/edit', '/portal/invoices/invoice-id'])('allows inspected route %s only with other safety gates', (path) => {
    expect(isPwaRouteGuarded(path)).toBe(true)
  })

  it.each(['/dashboard/contracts', '/dashboard/contracts/new/edit', '/dashboard/buildings/b/settings', '/dashboard/billing/b/2026-11', '/dashboard/settings/tenant-accounts', '/dashboard/settings/access-requests', '/dashboard/settings/future-editor', '/portal/future-editor', '/portal/ui-showcase'])('defers unaudited editors including future routes: %s', (path) => {
    expect(isPwaRouteGuarded(path)).toBe(false)
  })
})
