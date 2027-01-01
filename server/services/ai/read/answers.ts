import type { AuthUser } from '~/types/auth'
import type { AiAnswerChoice, AiAnswerKind, AiReadAnswer, AiReadIntent } from '~/types/ai'
import type { BuildingRoomStats, DashboardSummary, PendingOperation } from '~/types/dashboard'
import type { BuildingRef, Occupancy } from '~/types/property'
import { DATA_SCOPE_LABELS, type DataScope } from '~/utils/constants/data-scope'
import { formatCurrencyNumber } from '~/utils/format/currency'
import { formatPeriodDisplay, formatPeriodString } from '~/utils/format/period'
import { buildLinks, type AiLinkTarget } from './links'
import type { PeriodRef } from './intents'

/** Rows listed in one answer; the rest stays behind `hasMore` and the links. */
export const ANSWER_LIST_LIMIT = 5

export const NOT_FOUND_TEXT = 'Không tìm thấy tòa trong phạm vi của bạn.'

export function formatVnd(amount: number): string {
  return `${formatCurrencyNumber(amount)} ₫`
}

/** One decimal, decimal comma: 14/16 → "87,5%". */
export function formatRate(numerator: number, denominator: number): string {
  if (denominator <= 0) return '—'
  return `${((numerator / denominator) * 100).toFixed(1).replace('.', ',')}%`
}

function periodLabel(period: PeriodRef): string {
  return formatPeriodDisplay(formatPeriodString(period.year, period.month))!
}

export type AnswerScope = AiReadAnswer['scope']

export function emptyScope(dataScope: DataScope): AnswerScope {
  return { dataScope, buildingCount: 0, buildingIds: [], period: null }
}

export function makeAnswer(input: {
  kind: AiAnswerKind
  intent: AiReadIntent | null
  text: string
  scope: AnswerScope
  asOf?: string | null
  figures?: Record<string, number>
  total?: number | null
  hasMore?: boolean
  links?: AiReadAnswer['links']
  choices?: AiAnswerChoice[]
}): AiReadAnswer {
  return {
    kind: input.kind,
    intent: input.intent,
    text: input.text,
    asOf: input.asOf ?? null,
    scope: input.scope,
    figures: input.figures ?? {},
    total: input.total ?? null,
    hasMore: input.hasMore ?? false,
    links: input.links ?? [],
    choices: input.choices ?? [],
    source: 'deterministic',
  }
}

export function refuse(user: AuthUser, intent: AiReadIntent | null, text: string, dataScope: DataScope, targets: AiLinkTarget[] = []): AiReadAnswer {
  return makeAnswer({ kind: 'refuse', intent, text, scope: emptyScope(dataScope), links: buildLinks(user, targets) })
}

export function notFound(user: AuthUser, intent: AiReadIntent, dataScope: DataScope): AiReadAnswer {
  // Same answer for missing and out of scope: nothing about the building, no as-of, no period.
  return makeAnswer({ kind: 'answer', intent, text: NOT_FOUND_TEXT, scope: emptyScope(dataScope), links: buildLinks(user, [{ kind: 'buildings' }]) })
}

export function ambiguous(intent: AiReadIntent, dataScope: DataScope, choices: AiAnswerChoice[]): AiReadAnswer {
  return makeAnswer({
    kind: 'clarify',
    intent,
    text: 'Có nhiều tòa trùng tên trong phạm vi của bạn. Bạn muốn hỏi tòa nào?',
    scope: emptyScope(dataScope),
    choices,
  })
}

/** Scope of a Dashboard aggregate: admins see "all", scoped roles get their building ids. */
export function dashboardScope(summary: DashboardSummary, dataScope: DataScope, scoped: boolean, period: string | null = null): AnswerScope {
  return {
    dataScope,
    buildingCount: summary.buildings.total,
    buildingIds: scoped ? summary.buildingBreakdown.map(b => b.id) : 'all',
    period,
  }
}

function scopePhrase(count: number, dataScope: DataScope): string {
  return `${count} tòa trong phạm vi của bạn (${DATA_SCOPE_LABELS[dataScope].toLowerCase()})`
}

export function occupancyText(subject: string, rooms: Occupancy | BuildingRoomStats): string {
  return `${subject}: ${rooms.occupied}/${rooms.total} phòng đang thuê (${formatRate(rooms.occupied, rooms.total)}), `
    + `còn ${rooms.available} phòng trống, ${rooms.maintenance} phòng bảo trì.`
}

export function portfolioSubject(count: number, dataScope: DataScope): string {
  return `Toàn bộ ${scopePhrase(count, dataScope)}`
}

/**
 * Every answer opens with its subject: the building name, or the whole-scope phrase from
 * `portfolioSubject`. The text never repeats a name the router did not resolve (R5).
 */
export function overdueText(items: PendingOperation[], count: number, amount: number, subject: string, isBuilding: boolean): string {
  if (count === 0) return `${subject}: không có hóa đơn quá hạn.`
  const head = `${subject}: có ${count} hóa đơn quá hạn, tổng ${formatVnd(amount)}${isBuilding ? '' : ` ở ${items.length} tòa`}.`
  if (isBuilding) return head
  const lines = items.slice(0, ANSWER_LIST_LIMIT).map(item =>
    `- ${item.building.name}: ${formatVnd(item.amount ?? 0)} (${item.count} hóa đơn, từ ${formatPeriodDisplay(item.period)?.toLowerCase() ?? item.period})`)
  return [head, ...lines].join('\n')
}

export interface CollectionFigures {
  issuedVnd: number
  collectedVnd: number
  outstandingVnd: number
  yearIssuedVnd: number
  yearCollectedVnd: number
  yearOutstandingVnd: number
}

export function collectionText(input: { period: PeriodRef, isCurrent: boolean, subject: string, figures: CollectionFigures }): string {
  const { figures: f, period } = input
  const label = input.isCurrent ? 'Tỷ lệ thu hóa đơn tháng này' : 'Tỷ lệ thu hóa đơn'
  const month = f.issuedVnd > 0
    ? `đã thu ${formatVnd(f.collectedVnd)} trên ${formatVnd(f.issuedVnd)} (${formatRate(f.collectedVnd, f.issuedVnd)}), còn phải thu ${formatVnd(f.outstandingVnd)}.`
    : 'chưa có hóa đơn phát hành.'
  const year = f.yearIssuedVnd > 0
    ? `Từ đầu năm ${period.year}: đã thu ${formatVnd(f.yearCollectedVnd)} trên ${formatVnd(f.yearIssuedVnd)} `
    + `(${formatRate(f.yearCollectedVnd, f.yearIssuedVnd)}), còn phải thu ${formatVnd(f.yearOutstandingVnd)}.`
    : ''
  return `${input.subject}. ${label} (${periodLabel(period)}): ${month}${year ? ` ${year}` : ''}`
}

// The Dashboard sends a placeholder `count: 1` per building-period for readings and unissued invoices, so those two
// use its labels without a number; the overdue and expired-contract counts are real (review I-2).
const PENDING_TEXT: Record<PendingOperation['type'], (count: number) => string> = {
  missing_readings: () => 'chưa chốt số',
  unissued_invoices: () => 'chưa phát hành hóa đơn',
  overdue_invoices: count => `${count} hóa đơn quá hạn`,
  expired_contracts: count => `${count} hợp đồng quá hạn chưa gia hạn hoặc trả phòng`,
}

export function pendingText(items: PendingOperation[], subject: string): string {
  if (items.length === 0) return `${subject}: không có việc cần xử lý.`
  const head = `${subject}: có ${items.length} việc cần xử lý:`
  const lines = items.slice(0, ANSWER_LIST_LIMIT).map(item =>
    `- ${item.building.name} · ${formatPeriodDisplay(item.period) ?? item.period}: ${PENDING_TEXT[item.type](item.count)}`)
  return [head, ...lines].join('\n')
}

export function expiringText(soon: number, urgent: number, subject: string): string {
  if (soon === 0) return `${subject}: không có hợp đồng sắp hết hạn.`
  return `${subject}: có ${soon} hợp đồng sắp hết hạn, trong đó ${urgent} hợp đồng cần xử lý gấp.`
}

export function buildingListText(total: number, shown: BuildingRef[], hasMore: boolean, dataScope: DataScope): string {
  if (total === 0) return 'Không có tòa nào trong phạm vi của bạn.'
  const head = `Có ${scopePhrase(total, dataScope)}`
  if (hasMore) return `${head}. Đang hiện ${shown.length} tòa đầu tiên.`
  return `${head}: ${shown.map(b => b.name).join(', ')}.`
}

export function periodKey(period: PeriodRef): string {
  return formatPeriodString(period.year, period.month)
}

export { periodLabel }
