export type NonprodWritePolicyKind
  = | 'qa-guard'
    | 'blocked-outside-production'
    | 'own-account'
    | 'worker-secret'
    | 'residual-real-write'

export interface NonprodWritePolicy {
  routePrefix: string
  kind: NonprodWritePolicyKind
  guardFiles?: string[]
  reason: string
  removeBy?: string
}

// Every mutating API route resolves to one policy by longest prefix, measured from
// `server/api/` like audit-mutation-registry.ts. The contract test rejects unclassified routes
// and lets the residual route count only go down.
export const NONPROD_WRITE_POLICIES: readonly NonprodWritePolicy[] = [
  { routePrefix: 'buildings/[id]', kind: 'qa-guard', guardFiles: ['server/services/buildings/index.ts'], reason: 'BuildingService update, delete and visibility call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/bulk', kind: 'qa-guard', guardFiles: ['server/services/buildings/index.ts'], reason: 'BuildingService.bulkAction guards each building.' },
  { routePrefix: 'buildings/index', kind: 'blocked-outside-production', guardFiles: ['server/services/buildings/index.ts'], reason: 'Creating a building calls assertPhase01BuildingCreationAllowed.' },
  { routePrefix: 'buildings/[id]/announcements/', kind: 'qa-guard', guardFiles: ['server/services/tenant-notifications/announcements.ts'], reason: 'Publishing calls assertTenantFacingWriteAllowed; preview writes nothing.' },
  { routePrefix: 'buildings/[id]/contract-profile/', kind: 'qa-guard', guardFiles: ['server/services/buildings/contract-profile.ts'], reason: 'Profile writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/invoice-profile/', kind: 'qa-guard', guardFiles: ['server/services/buildings/invoice-profile.ts'], reason: 'Profile writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/invoice-email-settings/', kind: 'qa-guard', guardFiles: ['server/services/buildings/invoice-email-settings.ts'], reason: 'Settings writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/management-contact', kind: 'qa-guard', guardFiles: ['server/services/buildings/management-contact.ts'], reason: 'Contact writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/inventory-template/', kind: 'qa-guard', guardFiles: ['server/services/inventory.ts'], reason: 'InventoryService template writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/rooms/batch', kind: 'qa-guard', guardFiles: ['server/services/rooms/index.ts'], reason: 'Batch room creation calls assertPhase01WriteAllowed.' },
  { routePrefix: 'buildings/[id]/qa-clone', kind: 'residual-real-write', reason: 'Creates a new QA building by copying a real building; the guard does not cover it and the target database is not checked by this route (chưa xác minh).', removeBy: 'DEC-08' },
  { routePrefix: 'rooms/[id]/inventory', kind: 'qa-guard', guardFiles: ['server/services/inventory.ts'], reason: 'InventoryService.saveRoom calls assertPhase01WriteAllowed.' },
  { routePrefix: 'rooms/', kind: 'qa-guard', guardFiles: ['server/services/rooms/index.ts'], reason: 'RoomService writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'building-services/', kind: 'qa-guard', guardFiles: ['server/services/building-services/index.ts'], reason: 'BuildingServiceService writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'service-catalog/', kind: 'qa-guard', guardFiles: ['server/services/service-catalog/index.ts'], reason: 'Catalog writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'contract-services/', kind: 'qa-guard', guardFiles: ['server/services/contract-services/index.ts'], reason: 'Contract service writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'building-fixed-costs/', kind: 'qa-guard', guardFiles: ['server/services/operations-report/fixed-costs.ts'], reason: 'Fixed cost writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'prepaid-expenses/', kind: 'qa-guard', guardFiles: ['server/services/operations-report/prepaid-expenses.ts'], reason: 'Prepaid expense writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'recurring-expenses/', kind: 'qa-guard', guardFiles: ['server/services/operations-report/recurring-expenses.ts'], reason: 'Recurring expense writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'reserve-fund-rates/', kind: 'qa-guard', guardFiles: ['server/services/operations-report/reserve-funds.ts'], reason: 'Rate writes call assertPhase01WriteAllowed.' },
  { routePrefix: 'billing/periods/[id]/issue.', kind: 'qa-guard', guardFiles: ['server/services/billing/invoices.ts'], reason: 'Issuing goes through InvoiceService.issueInvoices, which calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'billing/periods/[id]/issue-and-pay', kind: 'qa-guard', guardFiles: ['server/services/billing/issue-and-pay.ts'], reason: 'Calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'billing/invoices/[id]/reissue', kind: 'qa-guard', guardFiles: ['server/services/billing/invoices.ts'], reason: 'InvoiceService.reissueInvoice calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'billing/invoices/email-deliveries', kind: 'qa-guard', guardFiles: ['server/services/invoice-email/deliveries.ts'], reason: 'Enqueue calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'billing/invoices/[id]/email-deliveries/', kind: 'qa-guard', guardFiles: ['server/services/invoice-email/deliveries.ts'], reason: 'Resend calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'contracts/[id]/checkout/issue-final', kind: 'qa-guard', guardFiles: ['server/services/checkout.ts'], reason: 'CheckoutService.issueFinal calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'contracts/[id]/checkout/confirm', kind: 'qa-guard', guardFiles: ['server/services/checkout.ts'], reason: 'CheckoutService.confirm calls assertTenantFacingWriteAllowed.' },
  { routePrefix: 'access-requests/', kind: 'residual-real-write', reason: 'Approval creates real accounts; no guard (chưa xác minh against the target database).', removeBy: 'DEC-08' },
  { routePrefix: 'ai/', kind: 'residual-real-write', reason: 'AI chat telemetry and confirmed actions run real executors; no guard (chưa xác minh).', removeBy: 'DEC-08' },
  { routePrefix: 'assignments/', kind: 'residual-real-write', reason: 'Manager assignment changes write real scope data.', removeBy: 'DEC-08' },
  { routePrefix: 'billing/', kind: 'residual-real-write', reason: 'Payments, voids, adjustments, period changes and other billing writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'building-expenses/', kind: 'residual-real-write', reason: 'Expense and receipt writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'building-other-incomes/', kind: 'residual-real-write', reason: 'Other income writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'contract-documents/', kind: 'residual-real-write', reason: 'Contract document writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'contracts/', kind: 'residual-real-write', reason: 'Contract, payment, checkout and amendment writes other than issue-final and confirm are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'identity/', kind: 'residual-real-write', reason: 'Identity extraction writes only quota ledger rows; no guard (chưa xác minh).', removeBy: 'DEC-08' },
  { routePrefix: 'meter-readings/', kind: 'residual-real-write', reason: 'Meter reading writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'operations-report/', kind: 'residual-real-write', reason: 'Close and reopen of the operations report are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'profit-sharing/', kind: 'residual-real-write', reason: 'Profit sharing plans, allocations and distributions are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'reserve-funds/', kind: 'residual-real-write', reason: 'Deposits, withdrawals and accrual refresh are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'shared-expenses/', kind: 'residual-real-write', reason: 'Shared expense writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'tenant-accounts/', kind: 'residual-real-write', reason: 'Orphan account removal is not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'tenant-support-requests/', kind: 'residual-real-write', reason: 'Operator updates of support requests are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'tenants/', kind: 'residual-real-write', reason: 'Tenant, account and ID image writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'users/', kind: 'residual-real-write', reason: 'User administration writes are not guarded.', removeBy: 'DEC-08' },
  { routePrefix: 'auth/', kind: 'own-account', reason: 'Tenant onboarding changes only the caller account.' },
  { routePrefix: 'users/me', kind: 'own-account', reason: 'Changes only the caller profile, avatar and password.' },
  { routePrefix: 'tenant/', kind: 'own-account', reason: 'Tenant portal writes only the caller data.' },
  { routePrefix: 'internal/', kind: 'worker-secret', reason: 'Worker routes compare the request secret header with `!== secret`.' },
  { routePrefix: 'internal/tenant-notifications/', kind: 'worker-secret', reason: 'Uses internalSecretMatches.' },
  { routePrefix: 'webhooks/', kind: 'worker-secret', reason: 'Verifies the provider signature with `webhooks.verify`.' },
] as const
