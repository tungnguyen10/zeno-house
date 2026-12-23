import { beforeEach, describe, expect, it, vi } from 'vitest'

const signOut = vi.fn(async () => ({ error: null }))
const clearNuxtData = vi.fn()
const navigateTo = vi.fn()

vi.stubGlobal('useSupabaseClient', () => ({ auth: { signOut } }))
vi.stubGlobal('clearNuxtData', clearNuxtData)
vi.stubGlobal('navigateTo', navigateTo)
vi.mock('~/composables/tenant-portal/usePortalPushSubscription', () => ({ releasePortalPushDevice: vi.fn(async () => {}) }))

const { useAuth } = await import('../../app/composables/auth/useAuth')

describe('logout', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    clearNuxtData.mockClear()
  })

  it('clears internal async data, not only portal keys', async () => {
    await useAuth().logout()
    expect(clearNuxtData).toHaveBeenCalledOnce()
    expect(clearNuxtData.mock.calls[0]).toEqual([])
  })

  it('removes form drafts and the AI conversation id but keeps device preferences', async () => {
    localStorage.setItem('tenant-form:create', '{}')
    localStorage.setItem('contract-form:edit:x', '{}')
    sessionStorage.setItem('zeno-ai-conversation-id', 'c1')
    localStorage.setItem('zeno.sidebar-collapsed', 'true')
    localStorage.setItem('dashboard-theme-preference', 'dark')
    localStorage.setItem('zeno-portal-device', '1')
    await useAuth().logout()
    // Not Object.keys: on Node versions where tests/setup.ts installs the in-memory Storage it lists method names.
    const left = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort()
    expect(left).toEqual(['dashboard-theme-preference', 'zeno-portal-device', 'zeno.sidebar-collapsed'])
    expect(sessionStorage.getItem('zeno-ai-conversation-id')).toBeNull()
  })
})
