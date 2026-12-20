import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'

const user = ref<Record<string, unknown> | null>(null)
const clearNuxtData = vi.fn()
const runWithContext = vi.fn((callback: () => void) => callback())

vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
vi.stubGlobal('useSupabaseUser', () => user)
vi.stubGlobal('clearNuxtData', clearNuxtData)

const { default: plugin } = await import('../../app/plugins/portal-session.client')

describe('portal session cache invalidation', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    user.value = { sub: 'tenant-a' }
    clearNuxtData.mockClear()
    runWithContext.mockClear()
    scope = effectScope()
    scope.run(() => (plugin as (app: unknown) => void)({ runWithContext }))
  })

  afterEach(() => scope.stop())

  it("clears the previous user's drafts and data when another user signs in on the device", () => {
    scope.stop()
    user.value = null
    localStorage.setItem('tenant-form:create', '{}')
    sessionStorage.setItem('zeno.session-owner', 'tenant-a')
    sessionStorage.setItem('zeno-ai-conversation-id', 'c1')
    clearNuxtData.mockClear()
    scope = effectScope()
    scope.run(() => (plugin as (app: unknown) => void)({ runWithContext }))
    user.value = { sub: 'tenant-b' }
    expect(localStorage.getItem('tenant-form:create')).toBeNull()
    expect(sessionStorage.getItem('zeno-ai-conversation-id')).toBeNull()
    expect(clearNuxtData.mock.calls.some(call => call.length === 0)).toBe(true)
  })

  it('keeps drafts when the same user signs in again after expiry', () => {
    sessionStorage.setItem('zeno.session-owner', 'tenant-a')
    localStorage.setItem('tenant-form:create', '{}')
    user.value = null
    user.value = { sub: 'tenant-a' }
    expect(localStorage.getItem('tenant-form:create')).toBe('{}')
    expect(clearNuxtData.mock.calls.some(call => call.length === 0)).toBe(false)
  })

  it('clears private data synchronously when the actor switches', () => {
    user.value = { sub: 'tenant-b' }

    expect(runWithContext).toHaveBeenCalled()
    const predicate = clearNuxtData.mock.calls[0]![0] as (key: string) => boolean
    expect(predicate('portal-tenant-a-bootstrap')).toBe(true)
    expect(predicate('portal-tenant-b-documents')).toBe(true)
    expect(predicate('dashboard-public-data')).toBe(false)
  })

  it('clears private data on an external sign-out or expired session', () => {
    user.value = null
    expect(clearNuxtData).toHaveBeenCalledOnce()
  })

  it('preserves current data when only claims refresh for the same actor', () => {
    user.value = { sub: 'tenant-a', exp: 123456, app_metadata: { role: 'tenant' } }
    expect(clearNuxtData).not.toHaveBeenCalled()
  })
})
