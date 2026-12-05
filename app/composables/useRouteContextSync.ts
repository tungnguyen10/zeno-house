import type { Ref } from 'vue'
import type { DataScope } from '~/utils/constants/data-scope'
import { isSameQuery, mergeContextQuery } from '~/utils/routes/context'

interface RouteContextRefs {
  buildingId: Ref<string | null | undefined>
  periodYear?: Ref<number | null | undefined>
  periodMonth?: Ref<number | null | undefined>
  dataScope?: Ref<DataScope>
  extra?: () => Record<string, string | undefined>
}

/** Mirrors page context into the URL so reload, Back and shared links reopen the same view. */
export function useRouteContextSync(refs: RouteContextRefs): void {
  const route = useRoute()
  const router = useRouter()
  watch(
    () => [refs.buildingId.value, refs.periodYear?.value, refs.periodMonth?.value, refs.dataScope?.value, refs.extra?.()],
    () => {
      if (import.meta.server) return
      const next = mergeContextQuery(route.query, {
        buildingId: refs.buildingId.value,
        periodYear: refs.periodYear?.value,
        periodMonth: refs.periodMonth?.value,
        dataScope: refs.dataScope?.value,
      }, refs.extra?.() ?? {})
      if (isSameQuery(next, route.query as Record<string, unknown>)) return
      void router.replace({ query: next, hash: route.hash })
    },
    { deep: true },
  )
}
