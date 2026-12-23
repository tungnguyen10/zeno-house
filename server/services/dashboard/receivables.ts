import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { ReceivablesOverview } from '~/types/finance'
import type { DataScope } from '~/utils/constants/data-scope'
import { getReceivablesOverview } from '../../domains/finance'
import { getReportingScope } from '../../utils/scope'

/** Receivables for the same reporting scope as the Dashboard summary. */
export async function getDashboardReceivables(
  event: H3Event,
  user: AuthUser,
  query: { data_scope: DataScope },
): Promise<ReceivablesOverview | null> {
  requireCapability(user, 'dashboard.read', 'Không có quyền xem dashboard')
  requireCapability(user, 'billing.read', 'Không có quyền xem công nợ')
  const { buildingIds } = await getReportingScope(event, user, query.data_scope)
  return getReceivablesOverview(event, user, { buildingIds })
}
