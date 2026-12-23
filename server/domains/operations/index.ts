import { DashboardService } from '../../services/dashboard'

/** Operations public facade (MM-G06, MM-G22): every AI aggregate comes from the Dashboard summary. */
export const getDashboardSummary = DashboardService.getSummary
