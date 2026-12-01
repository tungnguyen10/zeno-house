import type { H3Event } from 'h3'
import type { BuildingManagementContact } from '~/types/buildings'
import { db } from '../../utils/db'

interface ManagementContactRow {
  id: string
  management_contact_phone: string | null
  management_contact_zalo: string | null
}

export const BuildingManagementContactRepository = {
  async update(
    event: H3Event,
    buildingId: string,
    contact: { phone: string | null, zalo: string | null },
  ): Promise<BuildingManagementContact> {
    // Columns from 20261206090000_building_management_contact.sql are not in the generated types yet.
    const { data, error } = await db(event)
      .from('buildings')
      .update({ management_contact_phone: contact.phone, management_contact_zalo: contact.zalo } as never)
      .eq('id', buildingId)
      .select('id, management_contact_phone, management_contact_zalo' as never)
      .single()

    if (error) throwDbError(error, 'buildings.managementContact.update')
    const row = data as unknown as ManagementContactRow
    return { buildingId: row.id, phone: row.management_contact_phone, zalo: row.management_contact_zalo }
  },
}
