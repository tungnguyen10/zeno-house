import type { DataScope } from '~/utils/constants/data-scope'
import { parseDataScope } from '~/utils/data-scope'

// Single source of truth for the dashboard data scope: the `data_scope` route query.
// Shared by the page and the layout so both use one summary fetch/key.
export function useDashboardDataScope() {
  const route = useRoute()
  const router = useRouter()
  return computed<DataScope>({
    get: () => parseDataScope(route.query.data_scope),
    set: (value) => {
      router.replace({ query: { ...route.query, data_scope: value === 'real' ? undefined : value } })
    },
  })
}
