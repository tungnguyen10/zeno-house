import type { TenantSupportRequestPage } from '~/types/tenant-support-requests'

/** Count of open support requests, read from the paged response total. */
export function usePortalOpenRequestCount() {
  const { data, status, refresh } = useFetch<TenantSupportRequestPage>('/api/tenant/requests', {
    key: usePortalSessionKey('open-request-count'),
    query: { status: 'open', limit: 1, page: 1 },
  })
  const count = computed(() => data.value?.meta?.total ?? 0)

  return { count, status, refresh }
}
