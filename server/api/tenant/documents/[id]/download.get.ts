import { tenantDocumentIdSchema } from '~/utils/validators/tenant-portal'
import { TenantDocumentService } from '../../../../services/tenant-portal/documents'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const parsed = tenantDocumentIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!parsed.success) throwNotFound('Không tìm thấy tài liệu')
  return { data: await TenantDocumentService.download(event, user, parsed.data) }
})
