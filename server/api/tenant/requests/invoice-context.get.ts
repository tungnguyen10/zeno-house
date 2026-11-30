import { tenantSupportRequestInvoiceQuerySchema } from '~/utils/validators/tenant-support-requests'
import { TenantSupportRequestService } from '../../../services/tenant-portal/requests'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  await resolveTenantId(event, user)
  const { invoiceId } = parseQuery(event, tenantSupportRequestInvoiceQuerySchema)
  return { data: await TenantSupportRequestService.invoiceContext(event, user, invoiceId) }
})
