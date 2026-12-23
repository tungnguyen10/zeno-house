import {
  getDashboardSummary,
} from '../../../domains/operations'
import {
  getBuildingSummary,
  listAllBuildingRefs,
  listBuildingRefs,
  propertySummaryV2Enabled,
} from '../../../domains/property'

/** Everything the read router reads, as the public facades sign it (MM-G06). Tests inject fakes. */
export interface AiReadPorts {
  getDashboardSummary: typeof getDashboardSummary
  getBuildingSummary: typeof getBuildingSummary
  listBuildingRefs: typeof listBuildingRefs
  listAllBuildingRefs: typeof listAllBuildingRefs
  propertySummaryV2Enabled: typeof propertySummaryV2Enabled
}

export function defaultAiReadPorts(): AiReadPorts {
  return { getDashboardSummary, getBuildingSummary, listBuildingRefs, listAllBuildingRefs, propertySummaryV2Enabled }
}
