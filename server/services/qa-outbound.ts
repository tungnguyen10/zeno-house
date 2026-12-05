import type { H3Event } from 'h3'
import { BuildingQaRepository } from '../repositories/buildings/qa'
import { QaOutboundRepository } from '../repositories/qa-outbound'

function entries(raw: unknown): Set<string> {
  return new Set(String(raw ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean))
}

/** Rechecked on every dispatch attempt, independently of enqueue and retry history. */
export const QaOutboundService = {
  async emailAllowed(event: H3Event, buildingId: string, recipient: string): Promise<boolean> {
    const config = useRuntimeConfig(event)
    if (config.deploymentEnv !== 'production') return false
    if (!await BuildingQaRepository.isQaBuilding(event, buildingId)) return true
    return entries(config.qaOutboundRecipientEmails).has(recipient.trim().toLowerCase())
  },

  async pushAllowed(event: H3Event, notificationId: string, tenantId: string, subscriptionId: string): Promise<boolean> {
    const config = useRuntimeConfig(event)
    if (config.deploymentEnv !== 'production') return false
    const buildingId = await QaOutboundRepository.pushBuildingId(event, notificationId)
    if (!buildingId) return false
    if (!await BuildingQaRepository.isQaBuilding(event, buildingId)) return true
    return entries(config.qaOutboundTenantIds).has(tenantId.toLowerCase())
      && entries(config.qaOutboundPushSubscriptionIds).has(subscriptionId.toLowerCase())
  },
}
