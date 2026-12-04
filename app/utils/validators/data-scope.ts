import { z } from 'zod'
import { DATA_SCOPES } from '~/utils/constants/data-scope'

export const dataScopeSchema = z.enum(DATA_SCOPES).default('real')

export const dashboardSummaryQuerySchema = z.object({
  data_scope: dataScopeSchema,
})

export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>
