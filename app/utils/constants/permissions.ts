import { ROLES } from '~/utils/constants/roles'
import type { UserRole } from '~/utils/constants/roles'

/**
 * Capabilities granted to the owner role. Owner has full CRUD over domain
 * content within its assigned scope (the server enforces the building scope).
 */
export const OWNER_CAPABILITIES = [
  'buildings.read',
  'buildings.create',
  'buildings.update',
  'buildings.delete',
  // Copy a building in scope into a QA building with fake tenants (owner of the source, or admin).
  'buildings.qa_clone',
  // Publish the management phone/Zalo tenants see in the portal (also granted to managers).
  'building-management-contact.write',
  'rooms.read',
  'rooms.create',
  'rooms.update',
  'rooms.delete',
  'tenants.read',
  'tenants.export',
  'tenants.create',
  'tenants.update',
  'tenants.delete',
  'contracts.read',
  'contracts.create',
  'contracts.update',
  'contracts.delete',
  'contracts.settle',
  'contracts.refund',
  'contract-documents.read',
  'contract-documents.issue',
  'contract-documents.sign',
  'contract-documents.void',
  'meter-readings.read',
  'meter-readings.write',
  'building-services.read',
  'building-services.write',
  'building-invoice-profile.read',
  'building-invoice-profile.write',
  'building-contract-profile.read',
  'building-contract-profile.write',
  // Full lessor identity (CCCD, date of birth, address); managers only see a masked view.
  'building-contract-profile.pii.read',
  'invoice-email-settings.read',
  'invoice-email-settings.write',
  'contract-services.read',
  'contract-services.write',
  'billing.read',
  'billing.write',
  'billing.corrections',
  'billing.close',
  'dashboard.read',
  // Operations report: report read + expense/fixed-cost management.
  'operations-report.read',
  'operations-report.export',
  'building-expenses.read',
  'building-expenses.write',
  'building-expenses.delete',
  'building-other-incomes.read',
  'building-other-incomes.write',
  'building-other-incomes.delete',
  'building-fixed-costs.read',
  'building-fixed-costs.write',
  'recurring-expenses.read',
  'recurring-expenses.write',
  'recurring-expenses.delete',
  'prepaid-expenses.read',
  'prepaid-expenses.write',
  'shared-expenses.read',
  'shared-expenses.write',
  'shared-expenses.allocate',
  'reserve-fund.read',
  'reserve-fund.manage',
  // Profit sharing (D-08, R9): owners read, edit ratios and record payouts for assigned buildings;
  // locking a month is admin-only.
  'profit-sharing.read',
  'profit-sharing.manage',
  'profit-sharing.record',
  // Scoped user management: owner can manage managers inside owner scope.
  'users.manage.scoped',
  'users.create.manager',
  // Tenant portal account provisioning for existing tenants (owner is scoped to
  // assigned buildings; the service layer enforces the scope).
  'tenant.account.provision',
  // Manager announcements to current residents (scoped to assigned buildings by the service).
  'tenant_announcements.read',
  'tenant_announcements.publish',
  // Self-service account profile (display name, avatar, password) — every
  // internal role manages their own account.
  'account.profile.update',
] as const

export const ADMIN_ONLY_CAPABILITIES = [
  'operations-report.close',
  'operations-report.reopen',
  'reserve-fund.refresh-accrual',
  'users.approve.pending',
  // Hiding a building removes it from every list and aggregate for everyone, so
  // it stays out of the owner's `buildings.update` grant.
  'buildings.visibility.manage',
  // Choosing the QA or all data scope in dashboard and operations reporting.
  'reporting.qa-scope',
  // Locking or re-locking a month's profit allocation.
  'profit-sharing.lock',
] as const

export const TENANT_CAPABILITIES = [
  'tenant.profile.read',
  'tenant.profile.update',
  'tenant.contract.read',
  'tenant.invoices.read',
  'tenant.notifications.read',
  'tenant.documents.read',
  'tenant.documents.write',
  'tenant.requests.read',
  'tenant.requests.write',
] as const

/**
 * Single source of truth for role capabilities, shared by the client (UI
 * visibility) and the server (authorization). The server remains authoritative;
 * the client uses this only to decide which controls to render.
 */
export const ROLE_CAPABILITIES: Record<UserRole, readonly string[]> = {
  [ROLES.ADMIN]: [
    ...OWNER_CAPABILITIES,
    ...ADMIN_ONLY_CAPABILITIES,
    'billing.reopen',
    'billing.unissue',
    // Global user management: admin sees/manages everyone.
    'users.manage.global',
    'users.create.owner',
    // Note: `users.create.admin` is intentionally granted to NO role.
    // Admin accounts are bootstrapped outside the app.
  ],
  [ROLES.OWNER]: OWNER_CAPABILITIES,
  [ROLES.MANAGER]: [
    'buildings.read',
    'rooms.read',
    'rooms.update',
    'tenants.read',
    'contracts.read',
    'contract-documents.read',
    'contract-documents.issue',
    'meter-readings.read',
    'meter-readings.write',
    'building-services.read',
    'building-services.write',
    'building-invoice-profile.read',
    'building-contract-profile.read',
    'building-management-contact.write',
    'invoice-email-settings.read',
    'contract-services.read',
    'contract-services.write',
    'billing.read',
    'billing.write',
    'billing.corrections',
    'dashboard.read',
    // Operations report: manager may read reports and create/edit expenses in
    // scope, but not void expenses or configure fixed costs.
    'operations-report.read',
    'building-expenses.read',
    'building-expenses.write',
    'building-other-incomes.read',
    'building-other-incomes.write',
    'recurring-expenses.read',
    'tenant_announcements.read',
    'tenant_announcements.publish',
    'account.profile.update',
  ],
  [ROLES.TENANT]: TENANT_CAPABILITIES,
}

export type Capability =
  | (typeof OWNER_CAPABILITIES)[number]
  | (typeof ADMIN_ONLY_CAPABILITIES)[number]
  | (typeof TENANT_CAPABILITIES)[number]

const CAPABILITY_SETS: Record<UserRole, Set<string>> = {
  [ROLES.ADMIN]: new Set(ROLE_CAPABILITIES[ROLES.ADMIN]),
  [ROLES.OWNER]: new Set(ROLE_CAPABILITIES[ROLES.OWNER]),
  [ROLES.MANAGER]: new Set(ROLE_CAPABILITIES[ROLES.MANAGER]),
  [ROLES.TENANT]: new Set(ROLE_CAPABILITIES[ROLES.TENANT]),
}

/** Returns true when the given role is granted the capability. */
export function hasCapability(role: UserRole | null | undefined, capability: string): boolean {
  if (!role) return false
  return CAPABILITY_SETS[role]?.has(capability) ?? false
}
