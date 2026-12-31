import { expect, type APIRequestContext } from '@playwright/test'
import { pickQaBuilding, type BuildingLite } from './safety'

/**
 * Re-checks, against the live API, that the building a spec is about to write to is the QA building.
 * The local write guard does not cover every service (tenants, contracts, accounts), so a stale or
 * overridden E2E_QA_BUILDING_ID must stop the spec here, before any write.
 */
export async function expectQaBuilding(request: APIRequestContext, buildingId: string): Promise<void> {
  const response = await request.get('/api/buildings?include_hidden=true&limit=100')
  expect(response.ok(), `Danh sách toà: HTTP ${response.status()}`).toBe(true)
  const buildings = (await response.json() as { data: BuildingLite[] }).data
  pickQaBuilding(buildings, buildingId)
}
