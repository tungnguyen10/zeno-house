// Module ownership map for the modular-monolith boundary checker.
// Ownership follows docs/changes/modular-monolith-ai-foundation/brief.md §3 (which module owns which writes).
// The longest matching glob wins, so a file-level glob overrides its folder's module.
// Provisional assignments are listed in docs/changes/modular-monolith-ai-foundation/baseline.md ("Gán tạm").

const S = 'server/services'
const R = 'server/repositories'
const A = 'server/api'

export const modules = {
  'identity-access': {
    entry: 'server/domains/identity-access/index.ts',
    owns: [
      'server/domains/identity-access/**',
      `${S}/users/**`,
      `${S}/assignments/**`,
      `${S}/access-requests.ts`,
      // Account credentials for tenant logins (password set during onboarding).
      `${S}/tenant-portal/password.ts`,
      `${S}/tenant-portal/onboarding.ts`,
      `${R}/users.ts`,
      `${R}/user-avatars.ts`,
      `${R}/assignments.ts`,
      `${R}/access-requests.ts`
    ],
    apiRoots: [
      `${A}/users/**`,
      `${A}/assignments/**`,
      `${A}/access-requests/**`,
      `${A}/auth/**`,
      `${A}/tenant/password.post.ts`,
      // Audit itself is shared infrastructure; its read/reconcile routes are an admin surface.
      `${A}/audit/**`,
      `${A}/internal/audit/**`
    ]
  },
  property: {
    entry: 'server/domains/property/index.ts',
    owns: [
      'server/domains/property/**',
      `${S}/buildings/**`,
      `${S}/rooms/**`,
      `${S}/building-services/**`,
      `${S}/service-catalog/**`,
      `${S}/inventory.ts`,
      `${R}/buildings/**`,
      `${R}/rooms/**`,
      `${R}/building-services/**`,
      `${R}/service-catalog/**`,
      `${R}/building-contract-profiles.ts`,
      `${R}/building-invoice-profiles.ts`,
      `${R}/building-invoice-email-settings.ts`,
      `${R}/inventory.ts`,
      // Generic bulk RPC over rooms/tenants/contracts; parked here until each module owns its writes.
      `${R}/bulk-actions.ts`
    ],
    apiRoots: [
      `${A}/buildings/**`,
      `${A}/rooms/**`,
      `${A}/building-services/**`,
      `${A}/service-catalog/**`
    ]
  },
  tenancy: {
    entry: 'server/domains/tenancy/index.ts',
    owns: [
      'server/domains/tenancy/**',
      `${S}/tenants/**`,
      `${S}/identity/**`,
      `${S}/tenant-portal/**`,
      `${R}/tenants/**`,
      `${R}/identity-ocr-usage.ts`,
      `${R}/tenant-portal/**`
    ],
    apiRoots: [
      `${A}/tenants/**`,
      `${A}/identity/**`,
      `${A}/tenant-accounts/**`,
      `${A}/tenant-support-requests/**`,
      // Tenant portal: default to tenancy; sub-areas owned by another module are listed there.
      `${A}/tenant/**`
    ]
  },
  leasing: {
    entry: 'server/domains/leasing/index.ts',
    owns: [
      'server/domains/leasing/**',
      `${S}/contracts/**`,
      `${S}/contract-amendments.ts`,
      `${S}/contract-occupants.ts`,
      `${S}/contract-renewals.ts`,
      `${S}/contract-services/**`,
      `${S}/checkout.ts`,
      `${S}/tenant-portal/contract.ts`,
      `${R}/contracts/**`,
      `${R}/contract-amendments/**`,
      `${R}/contract-occupants/**`,
      `${R}/contract-renewals/**`,
      `${R}/contract-services/**`,
      `${R}/contract-vehicles.ts`,
      `${R}/contract-create-drafts.ts`,
      `${R}/checkout.ts`
    ],
    apiRoots: [
      `${A}/contracts/**`,
      `${A}/contract-services/**`,
      `${A}/internal/contracts/**`,
      `${A}/tenant/contract.get.ts`
    ]
  },
  utilities: {
    entry: 'server/domains/utilities/index.ts',
    owns: [
      'server/domains/utilities/**',
      `${S}/meter-readings/**`,
      `${S}/billing/utility-usages.ts`,
      `${R}/meter-readings/**`,
      `${R}/billing/utility-usages.ts`
    ],
    apiRoots: [`${A}/meter-readings/**`, `${A}/billing/periods/*/utility-usages**`]
  },
  billing: {
    entry: 'server/domains/billing/index.ts',
    owns: [
      'server/domains/billing/**',
      `${S}/billing/**`,
      `${S}/tenant-portal/invoices.ts`,
      `${S}/tenant-portal/invoice-scope.ts`,
      `${R}/billing/**`,
      `${R}/invoices.ts`,
      `${R}/tenant-portal/invoices.ts`
    ],
    apiRoots: [`${A}/billing/**`, `${A}/invoices/**`, `${A}/tenant/invoices/**`]
  },
  finance: {
    entry: 'server/domains/finance/index.ts',
    owns: [
      'server/domains/finance/**',
      `${S}/billing/payments.ts`,
      `${S}/billing/undo-payment.ts`,
      `${S}/contract-payments.ts`,
      `${S}/contracts/deposit-reconciliation.ts`,
      `${R}/billing/payments.ts`,
      `${R}/contract-payments/**`,
      `${R}/finance/**`,
      `${R}/contracts/deposit-reconciliation.ts`
    ],
    apiRoots: [
      `${A}/billing/invoices/*/payments**`,
      `${A}/billing/invoices/bulk-payments.post.ts`,
      `${A}/contracts/*/payments**`,
      `${A}/contracts/deposit-reconciliation.*`
    ]
  },
  operations: {
    entry: 'server/domains/operations/index.ts',
    owns: [
      'server/domains/operations/**',
      `${S}/dashboard/**`,
      `${S}/operations-report/**`,
      `${S}/profit-sharing/**`,
      `${S}/shared-expenses.ts`,
      // Global search is a cross-domain read model, like the dashboard.
      `${S}/search/**`,
      `${R}/dashboard/**`,
      `${R}/operations-report/**`,
      `${R}/profit-sharing.ts`,
      `${R}/shared-expenses.ts`,
      `${R}/search.ts`,
      'server/tasks/operations-report/**'
    ],
    apiRoots: [
      `${A}/dashboard/**`,
      `${A}/operations-report/**`,
      `${A}/internal/operations-report/**`,
      `${A}/profit-sharing/**`,
      `${A}/shared-expenses/**`,
      `${A}/building-expenses/**`,
      `${A}/building-fixed-costs/**`,
      `${A}/building-other-incomes/**`,
      `${A}/prepaid-expenses/**`,
      `${A}/recurring-expenses/**`,
      `${A}/reserve-fund-rates/**`,
      `${A}/reserve-funds/**`,
      `${A}/search/**`
    ]
  },
  documents: {
    entry: 'server/domains/documents/index.ts',
    owns: [
      'server/domains/documents/**',
      `${S}/contract-documents/**`,
      `${S}/tenant-portal/contract-documents.ts`,
      `${S}/tenant-portal/documents.ts`,
      `${R}/contract-documents.ts`,
      `${R}/tenant-portal/documents.ts`
    ],
    apiRoots: [
      `${A}/contract-documents/**`,
      `${A}/internal/contract-documents/**`,
      `${A}/contracts/*/documents/**`,
      `${A}/tenant/contract-documents/**`,
      `${A}/tenant/documents/**`
    ]
  },
  notifications: {
    entry: 'server/domains/notifications/index.ts',
    owns: [
      'server/domains/notifications/**',
      `${S}/tenant-notifications/**`,
      `${S}/invoice-email/**`,
      `${S}/qa-outbound.ts`,
      `${S}/tenant-portal/notifications.ts`,
      `${S}/tenant-portal/push-subscriptions.ts`,
      `${R}/tenant-notifications/**`,
      `${R}/invoice-email-deliveries.ts`,
      `${R}/qa-outbound.ts`,
      `${R}/tenant-portal/notifications.ts`,
      `${R}/tenant-portal/push-subscriptions.ts`,
      'server/tasks/invoice-email/**'
    ],
    apiRoots: [
      `${A}/internal/tenant-notifications/**`,
      `${A}/internal/invoice-email/**`,
      `${A}/webhooks/**`,
      `${A}/buildings/*/announcements/**`,
      `${A}/billing/invoices/email-deliveries.post.ts`,
      `${A}/billing/invoices/*/email-deliveries**`,
      `${A}/tenant/notifications/**`,
      `${A}/tenant/push-subscriptions/**`
    ]
  },
  ai: {
    entry: 'server/domains/ai/index.ts',
    owns: ['server/domains/ai/**', `${S}/ai/**`, `${R}/ai/**`, 'server/tasks/ai/**'],
    apiRoots: [`${A}/ai/**`, `${A}/internal/ai/**`]
  }
}

export const SHARED = [
  'server/utils/**',
  'server/plugins/**',
  'server/middleware/**',
  'server/types/**',
  'server/assets/**',
  'app/types/**',
  'app/utils/**',
  // Nuxt 4 root shared/ folder (imported as ~~/shared/**), if the project adds one.
  'shared/**',
  // Audit is shared infrastructure (brief §3): every module writes audit events.
  'server/services/audit.ts',
  'server/services/audit-operations.ts',
  'server/services/audit-enrichment.ts',
  'server/repositories/audit.ts',
  'server/repositories/audit-operations.ts',
  // Accent-insensitive list filter RPC used by every list `q` (server/utils/list-match.ts).
  'server/repositories/list-match.ts',
  // Public, domain-free route.
  'server/routes/sitemap.xml.get.ts'
]

export const ADAPTERS = ['server/api/**', 'server/routes/**']
