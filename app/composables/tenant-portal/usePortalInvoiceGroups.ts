import { usePortalPagedList } from './usePortalPagedList'
import type { TenantInvoiceListItem } from '~/types/tenant-portal'

/** Outstanding invoices (never aged out of view) and paid history, each paged independently. */
export function usePortalInvoiceGroups() {
  const outstanding = usePortalPagedList<TenantInvoiceListItem>({
    key: usePortalSessionKey('invoice-outstanding'),
    url: '/api/tenant/invoices',
    query: { scope: 'outstanding' },
    pageSize: 100,
    errorMessage: 'Không thể tải thêm hóa đơn.',
  })
  const history = usePortalPagedList<TenantInvoiceListItem>({
    key: usePortalSessionKey('invoice-history'),
    url: '/api/tenant/invoices',
    query: { scope: 'history' },
    pageSize: 20,
    errorMessage: 'Không thể tải thêm hóa đơn.',
  })

  const loaded = computed<TenantInvoiceListItem[]>(() => {
    const merged = new Map<string, TenantInvoiceListItem>()
    for (const invoice of [...outstanding.items.value, ...history.items.value]) {
      if (!merged.has(invoice.id)) merged.set(invoice.id, invoice)
    }
    return [...merged.values()]
  })

  async function refresh(): Promise<void> {
    await Promise.all([outstanding.refresh(), history.refresh()])
  }

  return { outstanding, history, loaded, refresh }
}
