import type { Ref } from 'vue'
import { portalThemeColorMeta } from '~/utils/theme/portal-theme-color'
import type { PortalResolvedTheme } from './usePortalTheme'

/** Replaces the app-wide theme-color while the tenant portal is mounted. */
export function usePortalThemeColor(resolvedTheme: Ref<PortalResolvedTheme>, ready: Ref<boolean>) {
  useHead(() => ({ meta: portalThemeColorMeta(ready.value ? resolvedTheme.value : null) }))
}
