import type { BuildingRefMatch, BuildingRefResolution } from '~/types/property'
import type { DataScope } from '~/utils/constants/data-scope'

export type AiConversationStatus = 'active' | 'completed' | 'expired'
export type AiMessageRole = 'user' | 'assistant'
export type AiActionPlanStatus =
  | 'pending'
  | 'executing'
  | 'succeeded'
  | 'cancelled'
  | 'expired'
  | 'stale'
  | 'failed'

export type AgentErrorCategory =
  | 'TOOL_VALIDATION'
  | 'TOOL_NOT_ALLOWED'
  | 'CONFIRMATION_REQUIRED'
  | 'ACTION_EXPIRED'
  | 'ACTION_NOT_EXECUTABLE'
  | 'ACTION_RECOVERY_PENDING'
  | 'IDEMPOTENCY_REPLAY'
  | 'OPTIMISTIC_LOCK_CONFLICT'
  | 'LOOP_LIMIT_EXCEEDED'
  | 'INTERNAL_TOOL_FAILURE'

export interface AgentErrorDetails {
  category: AgentErrorCategory
  toolName?: string
  actionPlanId?: string
  retryable: boolean
  conversationId?: string
  requestId?: string
  details?: unknown
  retryAfterSeconds?: number
}

export interface AiConversation {
  id: string
  userId: string
  status: AiConversationStatus
  title: string | null
  expiresAt: string
  createdAt: string
  updatedAt: string
}

export interface AiMessage {
  id: string
  conversationId: string
  userId: string
  role: AiMessageRole
  content: string
  metadata: Record<string, unknown>
  createdAt: string
}

export interface AiActionPlan {
  id: string
  conversationId: string
  userId: string
  buildingId: string | null
  actionType: string
  title: string
  summary: string
  normalizedPayload: Record<string, unknown>
  payloadHash: string
  preview: Record<string, unknown>
  warnings: string[]
  resourceVersions: Record<string, string>
  idempotencyKey: string
  status: AiActionPlanStatus
  result: unknown
  error: unknown
  expiresAt: string
  confirmedAt: string | null
  executedAt: string | null
  executionLeaseUntil?: string | null
  createdAt: string
  updatedAt: string
}

export interface AiActionPlanDto {
  id: string
  conversationId: string
  actionType: string
  status: AiActionPlanStatus
  title: string
  summary: string
  buildingId: string | null
  preview: Record<string, unknown>
  warnings: string[]
  expiresAt: string
  result?: unknown
  error?: unknown
}

export interface AiConversationTranscript {
  conversation: AiConversation
  messages: AiMessage[]
  actionPlans: AiActionPlanDto[]
}

/** Building lookups come from the property facade (MM-G06). */
export type AiBuildingSummary = BuildingRefMatch

export type AiBuildingResolution = BuildingRefResolution

export type AiMeterImportField = 'row' | 'room' | 'electricity' | 'water'

export interface AiMeterImportIssue {
  line: number
  field: AiMeterImportField
  code: string
  message: string
}

export interface AiMeterImportParsedRow {
  line: number
  roomReference: string
  electricity?: number
  water?: number
}

export interface AiMeterImportNormalizedReading {
  sourceLine: number
  roomId: string
  roomNumber: string
  meterType: 'electricity' | 'water'
  readingValue: number
  previousValue: number | null
  existingReadingId: string | null
  expectedUpdatedAt: string | null
}

export interface AiMeterImportPreview {
  building: AiBuildingSummary
  billingPeriodId: string | null
  billingPeriodUpdatedAt: string | null
  periodYear: number
  periodMonth: number
  readingDate: string
  rows: AiMeterImportNormalizedReading[]
  warnings: AiMeterImportIssue[]
  blockers: AiMeterImportIssue[]
}

export type AiBillingDraftNextStep =
  | 'correct_billing_inputs'
  | 'preview_invoice_issue'
  | 'review_existing_invoices'
  | 'no_billable_contracts'

export interface AiBillingDraftExplanation {
  periodId: string
  draftCount: number
  blockedDraftCount: number
  issuableDraftCount: number
  existingInvoiceCount: number
  draftTotal: number
  chargeTotals: Record<string, number>
  blockerGroups: Array<{ code: string; count: number; rooms: string[] }>
  warningGroups: Array<{ code: string; count: number; rooms: string[] }>
  nextStep: AiBillingDraftNextStep
}

export interface AiInvoiceIssuePreviewItem {
  contractId: string
  roomId: string
  tenantId: string
  totalAmount: number
  blockerCodes: string[]
  warningCodes: string[]
  dueDate: string | null
  gracePeriodDays: number
  overdueDate: string | null
}

export interface AiInvoiceIssuePreview {
  periodId: string
  calculationDate: string
  dueDateOverride: string | null
  requestedContractIds: string[]
  issuable: AiInvoiceIssuePreviewItem[]
  blocked: AiInvoiceIssuePreviewItem[]
  alreadyIssued: AiInvoiceIssuePreviewItem[]
  issuableCount: number
  blockedCount: number
  alreadyIssuedCount: number
  totalAmount: number
  snapshotHash: string
}

export type AiInvoicePaymentClassification =
  | 'eligible'
  | 'already_paid'
  | 'no_invoice'
  | 'invalid_room'
  | 'blocked'

export interface AiInvoicePaymentPreviewItem {
  classification: AiInvoicePaymentClassification
  roomRef: string
  roomId: string | null
  roomNumber: string | null
  invoiceId: string | null
  invoiceCode: string | null
  totalAmount: number
  paidAmount: number
  amountToCollect: number
  balanceAfter: number
  reason: string | null
}

export interface AiInvoicePaymentPreview {
  building: AiBuildingSummary
  billingPeriodId: string
  periodYear: number
  periodMonth: number
  paymentDate: string
  paymentMethod: string
  eligible: AiInvoicePaymentPreviewItem[]
  alreadyPaid: AiInvoicePaymentPreviewItem[]
  noInvoice: AiInvoicePaymentPreviewItem[]
  invalidRoom: AiInvoicePaymentPreviewItem[]
  blocked: AiInvoicePaymentPreviewItem[]
  eligibleCount: number
  alreadyPaidCount: number
  noInvoiceCount: number
  invalidRoomCount: number
  blockedCount: number
  totalAmount: number
  snapshotHash: string
}

/** Questions the deterministic read router answers without a model (MM-05A). */
export type AiReadIntent =
  | 'occupancy'
  | 'overdue'
  | 'collection'
  | 'pending_operations'
  | 'expiring_contracts'
  | 'building_list'
  | 'navigate'

export type AiAnswerKind = 'answer' | 'clarify' | 'refuse' | 'navigate' | 'unavailable'

export type AiChatScreen = 'dashboard' | 'building' | 'invoices' | 'billing' | 'contracts' | 'other'

/** Screen context from the client. It can only narrow: the server re-resolves `buildingRef` in scope. */
export interface AiChatContext {
  screen: AiChatScreen
  buildingRef?: string
  /** YYYY-MM */
  period?: string
  dataScope?: DataScope
}

export interface AiAnswerLink {
  label: string
  href: string
}

export interface AiAnswerChoice {
  label: string
  message: string
}

/** A sourced answer: figures as the facade returned them, an as-of instant, the scope and authorized links. */
export interface AiReadAnswer {
  kind: AiAnswerKind
  intent: AiReadIntent | null
  text: string
  /** ISO instant; Dashboard: `meta.generatedAt`, one building: `summary.asOf`. */
  asOf: string | null
  scope: {
    dataScope: DataScope
    buildingCount: number
    buildingIds: string[] | 'all'
    period: string | null
  }
  figures: Record<string, number>
  /**
   * Rows of the listed set (e.g. overdue: buildings with overdue debt; building list: buildings in scope),
   * not an item count: item counts live in `figures` (overdue: `figures.count` = invoices).
   */
  total: number | null
  /** More rows exist than the answer lists. */
  hasMore: boolean
  links: AiAnswerLink[]
  choices: AiAnswerChoice[]
  source: 'deterministic' | 'llm'
}

export type AiStreamEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'answer'; answer: AiReadAnswer }
  | { type: 'tool-status'; tool: string; status: 'started' | 'succeeded' | 'failed'; durationMs?: number }
  | { type: 'action-plan'; plan: AiActionPlanDto }
  | { type: 'error'; error: { code: string; message: string; details?: unknown } }
  | {
    type: 'done'
    conversationId: string
    requestId: string
    model: string
    requestedModel: string
    fallbackUsed: boolean
    provider: string
  }
