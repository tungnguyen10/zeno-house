import type { H3Event } from 'h3'
import type { TenantInvoiceScope } from '../../repositories/tenant-portal/invoices'
import { TenantHousingRepository } from '../../repositories/tenant-portal/housing'

/** Shared by invoice reads and reconciliation creation; historical roommate scope is not expanded. */
export async function resolveTenantInvoiceScope(event: H3Event, tenantId: string, today: string): Promise<TenantInvoiceScope> {
  const housing = await TenantHousingRepository.resolveActive(event, tenantId, today)
  return housing?.assignmentRole === 'roommate'
    ? { contractId: housing.contractId }
    : { tenantId }
}
