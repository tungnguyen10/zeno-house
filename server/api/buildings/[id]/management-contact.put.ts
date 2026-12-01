import { buildingManagementContactSchema } from '~/utils/validators/building-management-contact'
import { BuildingManagementContactService } from '../../../services/buildings/management-contact'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const id = getRouterParam(event, 'id')!
  const parsed = buildingManagementContactSchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throwValidationError('Liên hệ ban quản lý không hợp lệ', parsed.error.flatten())
  }
  return { data: await BuildingManagementContactService.update(event, user, id, parsed.data) }
})
