import type { AuthUser } from '~/types/auth'
import type { AiAnswerLink } from '~/types/ai'
import type { PendingOperation } from '~/types/dashboard'
import type { BuildingRef } from '~/types/property'
import { formatPeriodDisplay } from '~/utils/format/period'
import {
  billingPeriodsPath,
  contractsListPath,
  invoicesListPath,
  operationsReportPath,
  tenantsListPath,
} from '~/utils/routes/context'
import { buildingPath, pendingOperationPath } from '~/utils/routes/operational'

export type AiLinkTarget =
  | { kind: 'dashboard' }
  | { kind: 'buildings' }
  | { kind: 'building', building: BuildingRef }
  | { kind: 'pending', item: PendingOperation }
  | { kind: 'invoices', buildingId?: string, status?: string[], allYears?: boolean }
  | { kind: 'contracts', buildingId?: string }
  | { kind: 'report', periodYear?: number, periodMonth?: number, buildingId?: string }
  | { kind: 'billing' }
  | { kind: 'tenants' }

type TargetOf<K extends AiLinkTarget['kind']> = Extract<AiLinkTarget, { kind: K }>

interface AiLinkDefinition<K extends AiLinkTarget['kind']> {
  /** The actor must hold this capability, or the link is dropped. */
  requiredCapability: string | ((target: TargetOf<K>) => string)
  build: (target: TargetOf<K>) => AiAnswerLink
}

const PENDING_CAPABILITY: Record<PendingOperation['type'], string> = {
  missing_readings: 'meter-readings.read',
  unissued_invoices: 'billing.read',
  overdue_invoices: 'billing.read',
  expired_contracts: 'contracts.read',
}

const PENDING_LABEL: Record<PendingOperation['type'], string> = {
  missing_readings: 'Thiếu chỉ số',
  unissued_invoices: 'Chưa phát hành hóa đơn',
  overdue_invoices: 'Hóa đơn quá hạn',
  expired_contracts: 'Hợp đồng quá hạn',
}

/** Every link target the read router may show, with the capability it needs. */
export const AI_LINKS: { [K in AiLinkTarget['kind']]: AiLinkDefinition<K> } = {
  dashboard: { requiredCapability: 'dashboard.read', build: () => ({ label: 'Mở Dashboard', href: '/dashboard' }) },
  buildings: { requiredCapability: 'buildings.read', build: () => ({ label: 'Danh sách tòa nhà', href: '/dashboard/buildings' }) },
  building: {
    requiredCapability: 'buildings.read',
    build: ({ building }) => ({ label: building.name, href: buildingPath(building) }),
  },
  pending: {
    requiredCapability: ({ item }) => PENDING_CAPABILITY[item.type],
    build: ({ item }) => ({
      label: `${PENDING_LABEL[item.type]} · ${item.building.name} · ${formatPeriodDisplay(item.period) ?? item.period}`,
      href: pendingOperationPath(item),
    }),
  },
  invoices: {
    requiredCapability: 'billing.read',
    build: target => ({
      label: target.status?.includes('overdue') ? 'Hóa đơn quá hạn' : 'Danh sách hóa đơn',
      href: invoicesListPath({ buildingId: target.buildingId, status: target.status, allYears: target.allYears }),
    }),
  },
  contracts: {
    requiredCapability: 'contracts.read',
    build: target => ({ label: 'Danh sách hợp đồng', href: contractsListPath({ buildingId: target.buildingId }) }),
  },
  report: {
    requiredCapability: 'operations-report.read',
    build: target => ({
      label: 'Báo cáo vận hành',
      href: operationsReportPath({ buildingId: target.buildingId, periodYear: target.periodYear, periodMonth: target.periodMonth }),
    }),
  },
  billing: { requiredCapability: 'billing.read', build: () => ({ label: 'Kỳ thu tiền', href: billingPeriodsPath() }) },
  tenants: { requiredCapability: 'tenants.read', build: () => ({ label: 'Danh sách người thuê', href: tenantsListPath() }) },
}

function linkFor<K extends AiLinkTarget['kind']>(user: AuthUser, target: TargetOf<K>): AiAnswerLink | null {
  const definition = AI_LINKS[target.kind] as unknown as AiLinkDefinition<K>
  const capability = typeof definition.requiredCapability === 'function'
    ? definition.requiredCapability(target)
    : definition.requiredCapability
  return can(user, capability) ? definition.build(target) : null
}

/** Links the actor can open, in order, without duplicates. */
export function buildLinks(user: AuthUser, targets: AiLinkTarget[]): AiAnswerLink[] {
  const links: AiAnswerLink[] = []
  const seen = new Set<string>()
  for (const target of targets) {
    const link = linkFor(user, target)
    if (!link || seen.has(link.href)) continue
    seen.add(link.href)
    links.push(link)
  }
  return links
}
