import { BillingPeriodService } from '../../services/billing/periods'
import { BillingDraftService } from '../../services/billing/drafts'
import { InvoiceQueryService } from '../../services/billing/invoice-query'

/**
 * Billing public facade (MM-G06). Read entry points for other modules.
 * `calculateBillingDraft` still applies due contract amendments before it reads (a write), so AI
 * exposes it only as a `plan` tool until MM-05B ships a read-only draft.
 */
export const getBillingPeriodOverview = BillingPeriodService.getOverview
export const calculateBillingDraft = BillingDraftService.calculateDraft
export const listInvoices = InvoiceQueryService.list
