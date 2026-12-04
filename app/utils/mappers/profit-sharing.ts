import type {
  ProfitAllocation,
  ProfitAllocationLine,
  ProfitDistribution,
  ProfitSharePlan,
  ProfitSharePlanLine,
  ProfitShareholder,
} from '~/types/profit-sharing'

type Numeric = number | string

export interface ProfitShareholderRow {
  id: string
  display_name: string
  archived_at: string | null
}

export interface ProfitSharePlanRow {
  id: string
  effective_year: number
  effective_month: number
  note: string | null
  created_at: string
}

export interface ProfitSharePlanLineRow {
  shareholder_id: string
  ratio_bp: Numeric
  is_remainder_recipient: boolean
  position: Numeric
}

export interface ProfitAllocationRow {
  id: string
  plan_id: string
  profit_basis: Numeric
  reserve_accrual: Numeric
  distributable: Numeric
  report_closed_at: string
  created_at: string
  superseded_at: string | null
  supersede_reason: string | null
}

export interface ProfitAllocationLineRow {
  shareholder_id: string
  ratio_bp: Numeric
  amount: Numeric
  is_remainder_recipient: boolean
}

export interface ProfitDistributionRow {
  id: string
  shareholder_id: string
  amount: Numeric
  paid_date: string
  method: string | null
  reference: string | null
  note: string | null
  created_at: string
  voided_at: string | null
  void_reason: string | null
}

const UNKNOWN_SHAREHOLDER = 'Người nhận đã xóa'

function nameOf(names: Map<string, string>, id: string): string {
  return names.get(id) ?? UNKNOWN_SHAREHOLDER
}

export function mapProfitShareholder(row: ProfitShareholderRow): ProfitShareholder {
  return { id: row.id, displayName: row.display_name, archived: row.archived_at !== null }
}

export function mapProfitSharePlan(
  row: ProfitSharePlanRow,
  lines: readonly ProfitSharePlanLineRow[],
  names: Map<string, string>,
): ProfitSharePlan {
  const mapped: ProfitSharePlanLine[] = lines
    .map(line => ({
      shareholderId: line.shareholder_id,
      displayName: nameOf(names, line.shareholder_id),
      ratioBp: Number(line.ratio_bp),
      isRemainderRecipient: line.is_remainder_recipient,
      position: Number(line.position),
    }))
    .sort((a, b) => a.position - b.position)
  return {
    id: row.id,
    effectiveYear: Number(row.effective_year),
    effectiveMonth: Number(row.effective_month),
    note: row.note,
    createdAt: row.created_at,
    lines: mapped,
  }
}

export function mapProfitAllocation(
  row: ProfitAllocationRow,
  lines: readonly ProfitAllocationLineRow[],
  names: Map<string, string>,
): ProfitAllocation {
  const mapped: ProfitAllocationLine[] = lines
    .map(line => ({
      shareholderId: line.shareholder_id,
      displayName: nameOf(names, line.shareholder_id),
      ratioBp: Number(line.ratio_bp),
      amount: Number(line.amount),
      isRemainderRecipient: line.is_remainder_recipient,
    }))
    .sort((a, b) => b.amount - a.amount || a.displayName.localeCompare(b.displayName, 'vi'))
  return {
    id: row.id,
    planId: row.plan_id,
    profitBasis: Number(row.profit_basis),
    reserveAccrual: Number(row.reserve_accrual),
    distributable: Number(row.distributable),
    reportClosedAt: row.report_closed_at,
    createdAt: row.created_at,
    supersededAt: row.superseded_at,
    supersedeReason: row.supersede_reason,
    lines: mapped,
  }
}

export function mapProfitDistribution(row: ProfitDistributionRow, names: Map<string, string>): ProfitDistribution {
  return {
    id: row.id,
    shareholderId: row.shareholder_id,
    displayName: nameOf(names, row.shareholder_id),
    amount: Number(row.amount),
    paidDate: row.paid_date,
    method: row.method,
    reference: row.reference,
    note: row.note,
    createdAt: row.created_at,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
  }
}
