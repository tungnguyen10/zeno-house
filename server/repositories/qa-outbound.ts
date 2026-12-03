import type { H3Event } from 'h3'
import { db } from '../utils/db'

export const QaOutboundRepository = {
  async pushBuildingId(event: H3Event, notificationId: string): Promise<string | null> {
    const { data, error } = await db(event)
      .from('tenant_notifications' as never)
      .select('building_id')
      .eq('id' as never, notificationId as never)
      .maybeSingle()
    if (error) throwDbError({ code: error.code, message: 'Cannot resolve notification scope' }, 'qaOutbound.pushBuilding')
    return (data as { building_id: string } | null)?.building_id ?? null
  },
}
