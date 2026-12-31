import { isPortalDataKey, portalSessionIdentity } from '~/utils/tenant-portal/session'
import { claimSessionOwner } from '~/utils/auth/private-client-state'

export default defineNuxtPlugin((nuxtApp) => {
  const user = useSupabaseUser()
  const initial = portalSessionIdentity(user.value)
  if (initial !== null && claimSessionOwner(initial)) nuxtApp.runWithContext(() => clearNuxtData())
  // Also covers expiry, external sign-out and switching accounts in another tab.
  watch(() => portalSessionIdentity(user.value), (identity, previous) => {
    if (identity === previous) return
    nuxtApp.runWithContext(() => clearNuxtData(isPortalDataKey))
    // A different user on the same device must not inherit drafts or other internal data.
    // Expiry (identity -> null) keeps drafts so the same user can resume.
    if (identity !== null && claimSessionOwner(identity)) nuxtApp.runWithContext(() => clearNuxtData())
  }, { flush: 'sync' })
})
