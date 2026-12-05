import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingManagementContact } from '~/types/buildings'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import type { BuildingManagementContactInput } from '~/utils/validators/building-management-contact'
import { BuildingRepository } from '../../repositories/buildings'
import { BuildingManagementContactRepository } from '../../repositories/buildings/management-contact'
import { AuditService } from '../audit'
import { assertBuildingScope } from '../../utils/scope'
import { assertPhase01WriteAllowed } from '../../utils/phase01-write-guard'

export const BuildingManagementContactService = {
  /** Owners and assigned managers publish the building's management phone/Zalo for tenants. */
  async update(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    input: BuildingManagementContactInput,
  ): Promise<BuildingManagementContact> {
    requireCapability(user, 'building-management-contact.write', 'Không có quyền cập nhật liên hệ ban quản lý')
    const building = await BuildingRepository.findByIdentifier(event, buildingIdentifier)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, building.id, 'write')
    await assertPhase01WriteAllowed(event, building.id)

    const saved = await BuildingManagementContactRepository.update(event, building.id, {
      phone: input.management_contact_phone,
      zalo: input.management_contact_zalo,
    })
    await AuditService.append(event, user, {
      building_id: building.id,
      action: AUDIT_ACTIONS.BUILDING_UPDATED,
      entity_type: 'building',
      entity_id: building.id,
      before_data: {
        management_contact_phone: building.managementContactPhone,
        management_contact_zalo: building.managementContactZalo,
      },
      after_data: {
        management_contact_phone: saved.phone,
        management_contact_zalo: saved.zalo,
      },
    })
    return saved
  },
}
