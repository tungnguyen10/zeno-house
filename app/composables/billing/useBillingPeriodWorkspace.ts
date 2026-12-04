import type { ApiSuccess } from '~/types/api'
import type {
  BillingPeriod,
  BillingPeriodCloseResult,
  BillingWorkspaceOverview,
  BillingDraftResponse,
  BillingDraftGridResponse,
  Invoice,
  BillingUtilityUsage,
  BillingIncidentalCharge,
  BillingAuditEvent,
  IssueInvoicesResult,
  BillingInvoiceIssuePreview,
  BillingWorkspaceBootstrap,
} from '~/types/billing'
import type { MeterReading } from '~/types/meter-readings'
import type {
  IssueInvoicesInput,
  IssueInvoicesPreviewInput,
  UtilityUsageOverrideInput,
  IncidentalChargeCreateInput,
  IncidentalChargeUpdateInput,
} from '~/utils/validators/billing'
import type { IssueAndPayInput } from '~/utils/validators/billing-issue-pay'
import type { MeterReadingBulkInput } from '~/utils/validators/meter-readings'

export interface SaveReadingsOptions {
  refresh?: boolean
  /** Suppress the success toast shown by the page-level wrapper. */
  silent?: boolean
  /** Refresh the drafts tab after saving (page-level concern). */
  refreshDrafts?: boolean
}

/**
 * Workspace-level data for one billing period: overview, drafts, invoices,
 * utility overrides, and audit events. Each section is its own request so
 * tabs can refresh independently.
 */
export function useBillingPeriodWorkspace(
  periodId: MaybeRefOrGetter<string>,
  initial?: MaybeRefOrGetter<BillingWorkspaceBootstrap | null | undefined>,
) {
  const id = computed(() => toValue(periodId))
  const seed = initial ? toValue(initial) : null

  const period = ref<BillingPeriod | null>(seed?.period ?? null)
  const overview = ref<BillingWorkspaceOverview | null>(seed?.overview ?? seed?.grid?.overview ?? null)
  const drafts = ref<BillingDraftResponse | null>(seed?.drafts ?? null)
  const grid = ref<BillingDraftGridResponse | null>(seed?.grid ?? null)
  const invoices = ref<Invoice[]>(seed?.invoices ?? [])
  const utilityUsages = ref<BillingUtilityUsage[]>(seed?.utilityUsages ?? [])
  const incidentalCharges = ref<BillingIncidentalCharge[]>(seed?.incidentalCharges ?? [])
  const auditEvents = ref<BillingAuditEvent[]>([])

  const overviewLoading = ref(false)
  const draftsLoading = ref(false)
  const gridLoading = ref(false)
  const invoicesLoading = ref(false)
  const utilityLoading = ref(false)
  const incidentalChargesLoading = ref(false)
  const auditLoading = ref(false)

  const unapprovedOverrides = computed(() =>
    utilityUsages.value.filter(usage => !usage.approvedBy),
  )

  async function loadOverview() {
    if (!id.value) return
    overviewLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingWorkspaceOverview>>(`/api/billing/periods/${id.value}/overview`)
      overview.value = resp.data
      period.value = resp.data.period
    } finally {
      overviewLoading.value = false
    }
  }

  async function loadDrafts() {
    if (!id.value) return
    draftsLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingDraftResponse>>(`/api/billing/periods/${id.value}/drafts`)
      drafts.value = resp.data
    } finally {
      draftsLoading.value = false
    }
  }

  async function loadGrid() {
    if (!id.value) return
    gridLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingDraftGridResponse>>(`/api/billing/periods/${id.value}/draft-grid`)
      grid.value = resp.data
      // Merged response includes the workspace overview; sync it so callers
      // can rely on a single grid fetch instead of two parallel requests.
      if (resp.data.overview) {
        overview.value = resp.data.overview
        period.value = resp.data.overview.period
      }
    } finally {
      gridLoading.value = false
    }
  }

  async function saveReadings(
    readings: MeterReadingBulkInput['readings'],
    options: SaveReadingsOptions = {},
  ): Promise<MeterReading[]> {
    if (readings.length === 0) return []
    const resp = await apiFetch<ApiSuccess<MeterReading[]>>(`/api/meter-readings/bulk`, {
      method: 'POST',
      body: { readings },
    })
    if (options.refresh ?? true) await loadGrid()
    return resp.data
  }

  async function loadInvoices() {
    if (!id.value) return
    invoicesLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<Invoice[]>>(`/api/billing/periods/${id.value}/invoices`)
      invoices.value = resp.data
    } finally {
      invoicesLoading.value = false
    }
  }

  async function loadUtilityUsages() {
    if (!id.value) return
    utilityLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingUtilityUsage[]>>(`/api/billing/periods/${id.value}/utility-usages`)
      utilityUsages.value = resp.data
    } finally {
      utilityLoading.value = false
    }
  }

  async function loadIncidentalCharges() {
    if (!id.value) return
    incidentalChargesLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingIncidentalCharge[]>>(
        `/api/billing/periods/${id.value}/incidental-charges`,
      )
      incidentalCharges.value = resp.data
    }
    finally {
      incidentalChargesLoading.value = false
    }
  }

  async function createIncidentalCharge(input: IncidentalChargeCreateInput): Promise<BillingIncidentalCharge> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingIncidentalCharge>>(
      `/api/billing/periods/${id.value}/incidental-charges`,
      { method: 'POST', body: input },
    )
    incidentalCharges.value = [...incidentalCharges.value, resp.data]
    await loadGrid()
    return resp.data
  }

  async function updateIncidentalCharge(
    chargeId: string,
    input: IncidentalChargeUpdateInput,
  ): Promise<BillingIncidentalCharge> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingIncidentalCharge>>(
      `/api/billing/periods/${id.value}/incidental-charges/${chargeId}`,
      { method: 'PATCH', body: input },
    )
    incidentalCharges.value = incidentalCharges.value.map(charge => charge.id === chargeId ? resp.data : charge)
    await loadGrid()
    return resp.data
  }

  async function deleteIncidentalCharge(chargeId: string, expectedUpdatedAt: string): Promise<void> {
    if (!id.value) throw new Error('No period id')
    await apiFetch(`/api/billing/periods/${id.value}/incidental-charges/${chargeId}`, {
      method: 'DELETE',
      body: { expected_updated_at: expectedUpdatedAt },
    })
    incidentalCharges.value = incidentalCharges.value.filter(charge => charge.id !== chargeId)
    await loadGrid()
  }

  async function loadAudit() {
    if (!id.value) return
    auditLoading.value = true
    try {
      const resp = await apiFetch<ApiSuccess<BillingAuditEvent[]>>(`/api/billing/periods/${id.value}/audit`)
      auditEvents.value = resp.data
    } finally {
      auditLoading.value = false
    }
  }

  async function issue(input: IssueInvoicesInput): Promise<IssueInvoicesResult> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<IssueInvoicesResult>>(`/api/billing/periods/${id.value}/issue`, {
      method: 'POST',
      body: input,
    })
    await Promise.all([loadInvoices(), loadGrid()])
    return resp.data
  }

  async function previewIssue(input: IssueInvoicesPreviewInput): Promise<BillingInvoiceIssuePreview> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingInvoiceIssuePreview>>(`/api/billing/periods/${id.value}/issue-preview`, {
      method: 'POST',
      body: input,
    })
    return resp.data
  }

  async function close(): Promise<BillingPeriodCloseResult> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingPeriod, { accrualStatus?: BillingPeriodCloseResult['accrualStatus'] }>>(
      `/api/billing/periods/${id.value}/close`,
      { method: 'POST' },
    )
    period.value = resp.data
    await loadOverview()
    return { period: resp.data, accrualStatus: resp.meta?.accrualStatus ?? null }
  }

  async function reopen(reason: string): Promise<BillingPeriod> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingPeriod>>(`/api/billing/periods/${id.value}/reopen`, {
      method: 'POST',
      body: { reason },
    })
    period.value = resp.data
    await Promise.all([loadGrid(), loadInvoices(), loadAudit()])
    return resp.data
  }

  // Kept across a failed attempt so a retry after a lost response replays it.
  let pendingUnissue: { reason: string, operationId: string } | null = null

  async function unissue(reason: string): Promise<{ voided: number; retained: number; status: BillingPeriod['status'] }> {
    if (!id.value) throw new Error('No period id')
    if (pendingUnissue?.reason !== reason) pendingUnissue = { reason, operationId: crypto.randomUUID() }
    const resp = await apiFetch<ApiSuccess<{ voided: number; retained: number; status: BillingPeriod['status'] }>>(
      `/api/billing/periods/${id.value}/unissue`,
      { method: 'POST', body: { reason, operation_id: pendingUnissue.operationId } },
    )
    pendingUnissue = null
    await Promise.all([loadInvoices(), loadGrid(), loadAudit()])
    return resp.data
  }

  async function exportXlsx(): Promise<{ blob: Blob; fileName: string }> {
    if (!id.value) throw new Error('No period id')
    return useExportDownload().downloadBlob(
      `/api/billing/periods/${id.value}/export`,
      `billing-${id.value}.xlsx`,
    )
  }

  async function saveUtilityOverride(input: UtilityUsageOverrideInput): Promise<BillingUtilityUsage> {
    if (!id.value) throw new Error('No period id')
    const existing = utilityUsages.value.find(usage =>
      usage.roomId === input.room_id && usage.meterType === input.meter_type)
    const resp = await apiFetch<ApiSuccess<BillingUtilityUsage>>(`/api/billing/periods/${id.value}/utility-usages`, {
      method: 'POST',
      body: { ...input, expected_updated_at: existing?.updatedAt ?? null },
    })
    utilityUsages.value = [
      ...utilityUsages.value.filter(usage => usage.id !== resp.data.id),
      resp.data,
    ]
    await loadGrid()
    return resp.data
  }

  async function deleteUtilityOverride(overrideId: string): Promise<void> {
    if (!id.value) throw new Error('No period id')
    await apiFetch(`/api/billing/periods/${id.value}/utility-usages`, {
      method: 'DELETE',
      body: { override_id: overrideId },
    })
    utilityUsages.value = utilityUsages.value.filter(usage => usage.id !== overrideId)
    await loadGrid()
  }

  async function approveUtilityOverride(overrideId: string): Promise<BillingUtilityUsage> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<BillingUtilityUsage>>(
      `/api/billing/periods/${id.value}/utility-usages/${overrideId}/approve`,
      { method: 'POST' },
    )
    await loadUtilityUsages()
    return resp.data
  }

  /**
   * Issue a single ready draft and record full payment in one transaction
   * (feature-flagged auto-issue). Refreshes the dependent sections on success.
   */
  async function issueAndPay(input: IssueAndPayInput): Promise<Invoice> {
    if (!id.value) throw new Error('No period id')
    const resp = await apiFetch<ApiSuccess<Invoice>>(`/api/billing/periods/${id.value}/issue-and-pay`, {
      method: 'POST',
      body: input,
    })
    await Promise.all([loadInvoices(), loadGrid()])
    return resp.data
  }

  /** Undo (soft-delete) a recorded payment and recompute the invoice. */
  async function undoPayment(invoiceId: string, paymentId: string, reason?: string): Promise<Invoice> {
    const resp = await apiFetch<ApiSuccess<Invoice>>(
      `/api/billing/invoices/${invoiceId}/payments/${paymentId}`,
      { method: 'DELETE', body: reason ? { reason } : undefined },
    )
    await Promise.all([loadInvoices(), loadGrid(), loadAudit()])
    return resp.data
  }

  return {
    id,
    period,
    overview,
    drafts,
    grid,
    invoices,
    utilityUsages,
    incidentalCharges,
    unapprovedOverrides,
    auditEvents,
    overviewLoading,
    draftsLoading,
    gridLoading,
    invoicesLoading,
    utilityLoading,
    incidentalChargesLoading,
    auditLoading,
    loadOverview,
    loadDrafts,
    loadGrid,
    loadInvoices,
    loadUtilityUsages,
    loadIncidentalCharges,
    loadAudit,
    issue,
    previewIssue,
    issueAndPay,
    undoPayment,
    close,
    reopen,
    unissue,
    exportXlsx,
    saveReadings,
    saveUtilityOverride,
    deleteUtilityOverride,
    approveUtilityOverride,
    createIncidentalCharge,
    updateIncidentalCharge,
    deleteIncidentalCharge,
  }
}
