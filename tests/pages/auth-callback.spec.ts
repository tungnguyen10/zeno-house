import { flushPromises, shallowMount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const navigateTo = vi.fn()
const currentUser = ref<Record<string, unknown> | null>(null)

vi.stubGlobal('definePageMeta', vi.fn())
vi.stubGlobal('navigateTo', navigateTo)
vi.stubGlobal('useSupabaseUser', () => currentUser)

const AuthCallback = (await import('../../app/pages/auth/callback.vue')).default

describe('auth callback', () => {
  beforeEach(() => {
    currentUser.value = null
    navigateTo.mockClear()
  })

  it.each([
    ['admin', '/dashboard'],
    ['owner', '/dashboard'],
    ['manager', '/dashboard'],
    ['tenant', '/portal'],
  ])('routes a %s callback to %s', async (role, expected) => {
    currentUser.value = { app_metadata: { role } }

    const wrapper = shallowMount(AuthCallback)
    await flushPromises()

    expect(navigateTo).toHaveBeenCalledWith(expected)
    wrapper.unmount()
  })

  it('sends a tenant to the kept portal target once, and ignores it for other roles', async () => {
    sessionStorage.setItem('zeno:post-login-redirect', '/portal/notifications/n_3')
    currentUser.value = { app_metadata: { role: 'tenant' } }
    const tenant = shallowMount(AuthCallback)
    await flushPromises()
    expect(navigateTo).toHaveBeenCalledWith('/portal/notifications/n_3')
    expect(sessionStorage.getItem('zeno:post-login-redirect')).toBeNull()
    tenant.unmount()

    navigateTo.mockClear()
    sessionStorage.setItem('zeno:post-login-redirect', '/portal/notifications/n_3')
    currentUser.value = { app_metadata: { role: 'manager' } }
    const manager = shallowMount(AuthCallback)
    await flushPromises()
    expect(navigateTo).toHaveBeenCalledWith('/dashboard')
    manager.unmount()
  })

  it('routes a callback without role to pending', async () => {
    currentUser.value = { app_metadata: {} }
    const wrapper = shallowMount(AuthCallback)
    await flushPromises()
    expect(navigateTo).toHaveBeenCalledWith('/auth/pending')
    wrapper.unmount()
  })

  it('returns a tenant with unfinished onboarding to complete-account', async () => {
    currentUser.value = {
      app_metadata: { role: 'tenant', tenant_onboarding: 'password_required' },
    }

    const wrapper = shallowMount(AuthCallback)
    await flushPromises()

    expect(navigateTo).toHaveBeenCalledWith('/auth/complete-account')
    wrapper.unmount()
  })

  it.each(['email_required', 'google_required'])('routes legacy %s metadata to the portal', async (stage) => {
    currentUser.value = { app_metadata: { role: 'tenant', tenant_onboarding: stage } }

    const wrapper = shallowMount(AuthCallback)
    await flushPromises()

    expect(navigateTo).toHaveBeenCalledWith('/portal')
    wrapper.unmount()
  })
})
