import { POST_LOGIN_REDIRECT_STORAGE_KEY, resolvePostLoginRedirect, safePortalRedirect } from '~/utils/auth-redirect'
import type { AuthRegistrationInput } from '~/utils/validators/access-requests'
import { requiresTenantOnboarding } from '~/utils/tenant-onboarding'
import { clearPrivateClientState } from '~/utils/auth/private-client-state'
import { releasePortalPushDevice } from '~/composables/tenant-portal/usePortalPushSubscription'

function rememberPostLoginRedirect(redirect: unknown) {
  try {
    const target = safePortalRedirect(redirect)
    if (target) sessionStorage.setItem(POST_LOGIN_REDIRECT_STORAGE_KEY, target)
    else sessionStorage.removeItem(POST_LOGIN_REDIRECT_STORAGE_KEY)
  }
  catch {
    // Storage unavailable: the tenant lands on the portal home instead.
  }
}

export function useAuth() {
  const supabase = useSupabaseClient()

  function getRedirectTo() {
    // Always use current origin so redirect works correctly in both local dev and production
    return `${window.location.origin}/auth/callback`
  }

  async function login(email: string, password: string, redirect?: unknown) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    if (requiresTenantOnboarding(data.user)) {
      await navigateTo('/auth/complete-account')
      return
    }
    const role = data.user?.app_metadata?.role as string | null | undefined
    await navigateTo(resolvePostLoginRedirect(role, redirect))
  }

  async function loginWithGoogle(redirect?: unknown) {
    rememberPostLoginRedirect(redirect)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getRedirectTo(),
      },
    })
    if (error) throw error
  }

  async function register(input: AuthRegistrationInput, captchaToken?: string): Promise<{ requiresEmailConfirmation: boolean }> {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.full_name },
        emailRedirectTo: getRedirectTo(),
        ...(captchaToken ? { captchaToken } : {}),
      },
    })
    if (error) throw error
    const requiresEmailConfirmation = !data.session
    if (!requiresEmailConfirmation) await navigateTo('/auth/pending')
    return { requiresEmailConfirmation }
  }

  async function requestPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })
    if (error) throw error
  }

  async function updatePassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }

  async function setOnboardingPassword(password: string) {
    await apiFetch('/api/auth/tenant-onboarding/password', { method: 'POST', body: { password } })
    await refreshSession()
  }

  async function refreshSession() {
    const { data, error } = await supabase.auth.refreshSession()
    if (error) throw error
    return data.session
  }

  async function logout() {
    // While the session cookie is still valid; bounded so sign-out never waits long.
    await releasePortalPushDevice()
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    clearPrivateClientState()
    clearNuxtData()
    await navigateTo('/login')
  }

  return {
    login,
    loginWithGoogle,
    register,
    requestPasswordReset,
    updatePassword,
    setOnboardingPassword,
    refreshSession,
    logout,
  }
}
