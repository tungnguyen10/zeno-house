import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { AiChatContext, AiReadAnswer, AiReadIntent } from '~/types/ai'
import type { DashboardSummary, PendingOperation } from '~/types/dashboard'
import type { BuildingRef } from '~/types/property'
import type { DataScope } from '~/utils/constants/data-scope'
import { parsePeriodString } from '~/utils/format/period'
import { vietnamDateISO } from '../../../utils/date'
import { isScopedRole } from '../../../utils/roles'
import { assertReportingScopeAllowed } from '../../../utils/scope'
import {
  ANSWER_LIST_LIMIT,
  ambiguous,
  buildingListText,
  collectionText,
  expiringText,
  dashboardScope,
  emptyScope,
  makeAnswer,
  notFound,
  occupancyText,
  overdueText,
  pendingText,
  periodKey,
  periodLabel,
  portfolioSubject,
  refuse,
  type CollectionFigures,
} from './answers'
import { detectIntent, type IntentDetection, type PeriodRef } from './intents'
import { buildLinks, type AiLinkTarget } from './links'
import { normalizeText } from './normalize'
import { defaultAiReadPorts, type AiReadPorts } from './ports'
import { choiceLabels, choiceMessage, resolveQuestionBuilding, type BuildingResolution } from './resolve'

export { defaultAiReadPorts, type AiReadPorts } from './ports'
export { formatRate, formatVnd } from './answers'
export { detectIntent } from './intents'
export { normalizeText } from './normalize'
export { AI_LINKS, buildLinks } from './links'

export interface AiReadQuestion {
  message: string
  context?: AiChatContext
  now?: Date
}

export type AiRouteResult = AiReadAnswer | { kind: 'llm' }

interface RouteState {
  event: H3Event
  user: AuthUser
  input: AiReadQuestion
  ports: AiReadPorts
  now: Date
  dataScope: DataScope
  normalized: string
  detection: IntentDetection
}

const BUILDING_LIST_PAGE_SIZE = 50

const DENIED: Record<string, string> = {
  rooms: 'Bạn không có quyền xem phòng.',
  billing: 'Bạn không có quyền xem công nợ.',
  dashboard: 'Bạn không có quyền xem Dashboard.',
  contracts: 'Bạn không có quyền xem hợp đồng.',
  buildings: 'Bạn không có quyền xem danh sách tòa nhà.',
}

function statusCodeOf(error: unknown): number | undefined {
  return (error as { statusCode?: number } | null)?.statusCode
}

function currentPeriod(now: Date): PeriodRef {
  const today = vietnamDateISO(now)
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
}

async function resolveBuilding(state: RouteState): Promise<BuildingResolution> {
  if (!can(state.user, 'buildings.read')) return state.detection.buildingMention ? { status: 'not_found' } : { status: 'none' }
  return resolveQuestionBuilding(state.event, state.user, state.ports, {
    message: state.input.message,
    normalized: state.normalized,
    buildingMention: state.detection.buildingMention,
    contextRef: state.input.context?.buildingRef,
    dataScope: state.dataScope,
  })
}

/** Handles `not_found` / `ambiguous`; returns the building (or null for "whole scope") otherwise. */
async function buildingOrAnswer(state: RouteState, intent: AiReadIntent): Promise<{ building: BuildingRef | null } | { answer: AiReadAnswer }> {
  const resolution = await resolveBuilding(state)
  if (resolution.status === 'not_found') return { answer: notFound(state.user, intent, state.dataScope) }
  if (resolution.status === 'ambiguous') {
    const labels = choiceLabels(resolution.candidates)
    return {
      answer: ambiguous(intent, state.dataScope, resolution.candidates.map((b, i) => ({
        label: labels[i]!,
        message: choiceMessage(state.input.message, b),
      }))),
    }
  }
  return { building: resolution.status === 'resolved' ? resolution.building : null }
}

function dashboardSummary(state: RouteState) {
  return state.ports.getDashboardSummary(state.event, state.user, { data_scope: state.dataScope })
}

function scopeOf(state: RouteState, summary: DashboardSummary, building: BuildingRef | null, period: string | null = null) {
  if (building) return { dataScope: state.dataScope, buildingCount: 1, buildingIds: [building.id], period }
  return dashboardScope(summary, state.dataScope, isScopedRole(state.user), period)
}

async function answerOccupancy(state: RouteState): Promise<AiReadAnswer> {
  const { user, dataScope } = state
  if (!can(user, 'rooms.read')) return refuse(user, 'occupancy', DENIED.rooms!, dataScope)
  // One occupancy rule for Dashboard, Detail and AI: with the flag off there is no shared number to quote.
  if (!state.ports.propertySummaryV2Enabled()) {
    return makeAnswer({
      kind: 'navigate',
      intent: 'occupancy',
      text: 'Số phòng trống đang hiện trên Dashboard.',
      scope: emptyScope(dataScope),
      links: buildLinks(user, [{ kind: 'dashboard' }]),
    })
  }
  const target = await buildingOrAnswer(state, 'occupancy')
  if ('answer' in target) return target.answer

  if (target.building) {
    const building = target.building
    let summary
    try {
      summary = await state.ports.getBuildingSummary(state.event, user, { buildingIdentifier: building.id })
    }
    catch (error) {
      if (statusCodeOf(error) === 404) return notFound(user, 'occupancy', dataScope)
      throw error
    }
    const rooms = summary.occupancy ?? { total: 0, occupied: 0, available: 0, maintenance: 0 }
    return makeAnswer({
      kind: 'answer',
      intent: 'occupancy',
      text: summary.occupancy ? occupancyText(building.name, rooms) : `${building.name} chưa có phòng nào.`,
      asOf: summary.asOf,
      scope: { dataScope: summary.dataScope, buildingCount: 1, buildingIds: [building.id], period: null },
      figures: { occupied: rooms.occupied, total: rooms.total, available: rooms.available, maintenance: rooms.maintenance },
      links: buildLinks(user, [{ kind: 'building', building }]),
    })
  }

  // The whole-scope number comes from the Dashboard; one building needs only rooms.read.
  if (!can(user, 'dashboard.read')) return refuse(user, 'occupancy', DENIED.dashboard!, dataScope)
  const { data, meta } = await dashboardSummary(state)
  const rooms = data.rooms
  return makeAnswer({
    kind: 'answer',
    intent: 'occupancy',
    text: occupancyText(portfolioSubject(data.buildings.total, dataScope), rooms),
    asOf: meta.generatedAt,
    scope: scopeOf(state, data, null),
    figures: { occupied: rooms.occupied, total: rooms.total, available: rooms.available, maintenance: rooms.maintenance },
    links: buildLinks(user, [{ kind: 'dashboard' }]),
  })
}

async function answerOverdue(state: RouteState): Promise<AiReadAnswer> {
  const { user, dataScope } = state
  if (!can(user, 'billing.read')) return refuse(user, 'overdue', DENIED.billing!, dataScope)
  if (!can(user, 'dashboard.read')) return refuse(user, 'overdue', DENIED.dashboard!, dataScope)
  const target = await buildingOrAnswer(state, 'overdue')
  if ('answer' in target) return target.answer
  const building = target.building

  const { data, meta } = await dashboardSummary(state)
  const items = data.pendingOperations
    .filter(op => op.type === 'overdue_invoices' && (!building || op.building.id === building.id))
    .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
  const count = items.reduce((sum, op) => sum + op.count, 0)
  const amount = items.reduce((sum, op) => sum + (op.amount ?? 0), 0)
  const targets: AiLinkTarget[] = [
    ...items.slice(0, ANSWER_LIST_LIMIT).map(item => ({ kind: 'pending' as const, item })),
    ...(building ? [] : [{ kind: 'invoices' as const, status: ['overdue'], allYears: true }]),
  ]
  return makeAnswer({
    kind: 'answer',
    intent: 'overdue',
    text: overdueText(items, count, amount, building?.name ?? portfolioSubject(data.buildings.total, dataScope), Boolean(building)),
    asOf: meta.generatedAt,
    scope: scopeOf(state, data, building),
    // `figures.count` = overdue invoices; `total` = list rows = buildings with overdue debt.
    figures: { count, amountVnd: amount },
    total: items.length,
    hasMore: items.length > ANSWER_LIST_LIMIT,
    links: buildLinks(user, targets),
  })
}

function collectionPeriod(state: RouteState): PeriodRef | null {
  const { period } = state.detection
  if (period && period !== 'missing') return period
  return parsePeriodString(state.input.context?.period) ?? null
}

function sumTrend(summary: DashboardSummary, building: BuildingRef | null): { issued: number, paid: number, outstanding: number } {
  return summary.billingTrend.reduce((acc, entry) => {
    const row = rowOf(entry, building)
    return { issued: acc.issued + row.issued, paid: acc.paid + row.paid, outstanding: acc.outstanding + row.outstanding }
  }, { issued: 0, paid: 0, outstanding: 0 })
}

function rowOf(entry: DashboardSummary['billingTrend'][number], building: BuildingRef | null) {
  if (!building) return { issued: entry.invoiceTotal, paid: entry.paidAmount, outstanding: entry.outstandingAmount }
  const own = entry.byBuilding[building.id]
  const issued = own?.invoiceTotal ?? 0
  const paid = own?.paidAmount ?? 0
  // The trend has no per-building balance; void invoices are already out of both sums.
  return { issued, paid, outstanding: Math.max(0, issued - paid) }
}

async function answerCollection(state: RouteState): Promise<AiReadAnswer> {
  const { user, dataScope, input } = state
  if (!can(user, 'billing.read')) return refuse(user, 'collection', DENIED.billing!, dataScope)
  if (!can(user, 'dashboard.read')) return refuse(user, 'collection', DENIED.dashboard!, dataScope)

  const period = collectionPeriod(state)
  if (!period) {
    const question = input.message.trim().replace(/[?.!\s]+$/, '')
    return makeAnswer({
      kind: 'clarify',
      intent: 'collection',
      text: 'Bạn muốn xem kỳ nào?',
      scope: emptyScope(dataScope),
      choices: [
        { label: 'Tháng này', message: `${question} tháng này` },
        { label: 'Tháng trước', message: `${question} tháng trước` },
      ],
    })
  }

  const target = await buildingOrAnswer(state, 'collection')
  if ('answer' in target) return target.answer
  const building = target.building
  const key = periodKey(period)
  const current = currentPeriod(state.now)
  const reportTarget: AiLinkTarget = { kind: 'report', periodYear: period.year, periodMonth: period.month, buildingId: building?.id }

  // The Dashboard covers the current year up to now; anything else is read in the report, never guessed.
  if (period.year !== current.year || period.month > current.month) {
    return makeAnswer({
      kind: 'navigate',
      intent: 'collection',
      text: `Số liệu thu tiền ${periodLabel(period).toLowerCase()} xem trong báo cáo vận hành.`,
      scope: { ...emptyScope(dataScope), period: key },
      links: buildLinks(user, [reportTarget]),
    })
  }

  const { data, meta } = await dashboardSummary(state)
  const entry = data.billingTrend.find(e => e.period === key)
  const isCurrent = period.year === current.year && period.month === current.month
  const currentMonth = data.billing.currentMonth
  const month = !building && currentMonth.period === key
    ? { issued: currentMonth.invoiceTotal, paid: currentMonth.paidAmount, outstanding: currentMonth.outstandingAmount }
    : entry ? rowOf(entry, building) : { issued: 0, paid: 0, outstanding: 0 }
  const year = sumTrend(data, building)
  const figures: CollectionFigures = {
    issuedVnd: month.issued,
    collectedVnd: month.paid,
    outstandingVnd: month.outstanding,
    yearIssuedVnd: year.issued,
    yearCollectedVnd: year.paid,
    yearOutstandingVnd: year.outstanding,
  }
  return makeAnswer({
    kind: 'answer',
    intent: 'collection',
    text: collectionText({ period, isCurrent, subject: building?.name ?? portfolioSubject(data.buildings.total, dataScope), figures }),
    asOf: meta.generatedAt,
    scope: scopeOf(state, data, building, key),
    figures: { ...figures },
    links: buildLinks(user, [reportTarget]),
  })
}

const PENDING_TYPE_CAPABILITY: Record<PendingOperation['type'], string> = {
  missing_readings: 'meter-readings.read',
  unissued_invoices: 'billing.read',
  overdue_invoices: 'billing.read',
  expired_contracts: 'contracts.read',
}

async function answerPending(state: RouteState): Promise<AiReadAnswer> {
  const { user, dataScope } = state
  if (!can(user, 'dashboard.read')) return refuse(user, 'pending_operations', DENIED.dashboard!, dataScope)
  const target = await buildingOrAnswer(state, 'pending_operations')
  if ('answer' in target) return target.answer
  const building = target.building

  const { data, meta } = await dashboardSummary(state)
  const items = data.pendingOperations.filter(op =>
    can(user, PENDING_TYPE_CAPABILITY[op.type]) && (!building || op.building.id === building.id))
  const countOf = (type: PendingOperation['type']) => items.filter(op => op.type === type).length
  return makeAnswer({
    kind: 'answer',
    intent: 'pending_operations',
    text: pendingText(items, building?.name ?? portfolioSubject(data.buildings.total, dataScope)),
    asOf: meta.generatedAt,
    scope: scopeOf(state, data, building),
    figures: {
      count: items.length,
      missingReadings: countOf('missing_readings'),
      unissuedInvoices: countOf('unissued_invoices'),
      overdueInvoices: countOf('overdue_invoices'),
      expiredContracts: countOf('expired_contracts'),
    },
    total: items.length,
    hasMore: items.length > ANSWER_LIST_LIMIT,
    links: buildLinks(user, items.slice(0, ANSWER_LIST_LIMIT).map(item => ({ kind: 'pending' as const, item }))),
  })
}

async function answerExpiring(state: RouteState): Promise<AiReadAnswer> {
  const { user, dataScope } = state
  if (!can(user, 'contracts.read')) return refuse(user, 'expiring_contracts', DENIED.contracts!, dataScope)
  if (!can(user, 'dashboard.read')) return refuse(user, 'expiring_contracts', DENIED.dashboard!, dataScope)
  const target = await buildingOrAnswer(state, 'expiring_contracts')
  if ('answer' in target) return target.answer
  const building = target.building
  if (building) {
    // The Dashboard only has totals for the whole scope; a per-building number would be a guess.
    return makeAnswer({
      kind: 'navigate',
      intent: 'expiring_contracts',
      text: `Xem hợp đồng sắp hết hạn của ${building.name} trong danh sách hợp đồng.`,
      scope: { dataScope, buildingCount: 1, buildingIds: [building.id], period: null },
      links: buildLinks(user, [{ kind: 'contracts', buildingId: building.id }]),
    })
  }

  const { data, meta } = await dashboardSummary(state)
  const { expiringSoon, expiringUrgent } = data.contracts
  const text = expiringText(expiringSoon, expiringUrgent, portfolioSubject(data.buildings.total, dataScope))
  return makeAnswer({
    kind: 'answer',
    intent: 'expiring_contracts',
    text,
    asOf: meta.generatedAt,
    scope: scopeOf(state, data, null),
    figures: { expiringSoon, expiringUrgent },
    links: buildLinks(user, [{ kind: 'contracts' }]),
  })
}

async function answerBuildingList(state: RouteState, paging = { page: 1, pageSize: BUILDING_LIST_PAGE_SIZE }): Promise<AiReadAnswer> {
  const { user, dataScope } = state
  if (!can(user, 'buildings.read')) return refuse(user, 'building_list', DENIED.buildings!, dataScope)
  const page = await state.ports.listBuildingRefs(state.event, user, {
    scope: dataScope,
    page: paging.page,
    pageSize: Math.min(BUILDING_LIST_PAGE_SIZE, Math.max(1, paging.pageSize)),
  })
  return makeAnswer({
    kind: 'answer',
    intent: 'building_list',
    text: buildingListText(page.total, page.items, page.hasMore, dataScope),
    asOf: state.now.toISOString(),
    scope: { dataScope, buildingCount: page.total, buildingIds: page.items.map(b => b.id), period: null },
    figures: { total: page.total },
    total: page.total,
    hasMore: page.hasMore,
    links: buildLinks(user, page.items.map(building => ({ kind: 'building' as const, building }))),
  })
}

/** Static targets by keyword (normalized); first match order = link order. */
const NAVIGATE_TARGETS: ReadonlyArray<[readonly string[], AiLinkTarget]> = [
  [['hoa don'], { kind: 'invoices' }],
  [['hop dong'], { kind: 'contracts' }],
  [['bao cao'], { kind: 'report' }],
  [['ky thu', 'thu tien', 'ky thanh toan'], { kind: 'billing' }],
  [['nguoi thue', 'khach thue'], { kind: 'tenants' }],
  [['toa'], { kind: 'buildings' }],
  [['dashboard', 'tong quan', 'trang chu'], { kind: 'dashboard' }],
]

function answerNavigate(state: RouteState): AiReadAnswer {
  const { user, dataScope, normalized } = state
  const text = ` ${normalized} `
  const targets = NAVIGATE_TARGETS
    .filter(([keywords]) => keywords.some(keyword => text.includes(` ${keyword} `)))
    .map(([, target]) => target)
  const links = buildLinks(user, targets.length > 0 ? targets : [{ kind: 'dashboard' }])
  if (links.length === 0) return refuse(user, 'navigate', 'Bạn không có quyền mở trang này.', dataScope)
  return makeAnswer({ kind: 'navigate', intent: 'navigate', text: 'Bạn có thể mở trang qua liên kết bên dưới.', scope: emptyScope(dataScope), links })
}

/**
 * Deterministic read path (design §13.7): intent → building/period in scope → facade → template.
 * Never writes, never reserves provider quota, never calls a model. `{ kind: 'llm' }` = not answerable here.
 */
export async function routeAiQuestion(
  event: H3Event,
  user: AuthUser,
  input: AiReadQuestion,
  ports: AiReadPorts = defaultAiReadPorts(),
): Promise<AiRouteResult> {
  const dataScope = input.context?.dataScope ?? 'real'
  // The client context can only narrow: a QA or "all" scope needs reporting.qa-scope (403 otherwise).
  assertReportingScopeAllowed(user, dataScope)

  const now = input.now ?? new Date()
  const normalized = normalizeText(input.message)
  const detection = detectIntent(normalized, now)
  const state: RouteState = { event, user, input, ports, now, dataScope, normalized, detection }

  switch (detection.intent) {
    case null:
      return { kind: 'llm' }
    case 'personal_data':
      return refuse(user, null, 'Trợ lý không cung cấp thông tin cá nhân của người thuê (số điện thoại, giấy tờ tùy thân, tài khoản ngân hàng).', dataScope, [{ kind: 'tenants' }])
    case 'write_request':
      return refuse(user, null, 'Trợ lý chỉ đọc số liệu, không thực hiện thao tác ghi. Bạn hãy làm việc này trên màn hình tương ứng.', dataScope, [{ kind: 'billing' }, { kind: 'invoices' }])
    case 'navigate':
      return answerNavigate(state)
    case 'occupancy':
      return answerOccupancy(state)
    case 'overdue':
      return answerOverdue(state)
    case 'collection':
      return answerCollection(state)
    case 'pending_operations':
      return answerPending(state)
    case 'expiring_contracts':
      return answerExpiring(state)
    case 'building_list':
      return answerBuildingList(state)
  }
}

/** Intents a pilot tool may ask for directly (design §13.7, pilot tools). */
export type AiReadTopic = Extract<AiReadIntent, 'occupancy' | 'overdue' | 'collection' | 'pending_operations' | 'expiring_contracts'>

export interface AiReadIntentQuery {
  intent: AiReadTopic | 'building_list'
  /** Building id, slug or name; re-resolved inside the actor's scope. Omitted = whole scope. */
  buildingRef?: string
  /** `collection` only; defaults to the current Vietnam period. */
  period?: PeriodRef
  page?: number
  pageSize?: number
  dataScope?: DataScope
  now?: Date
}

/**
 * The same answers as `routeAiQuestion`, chosen by intent instead of free text (pilot tools).
 * Same facades, scope rules and links; never writes, never calls a model.
 */
export async function answerReadIntent(
  event: H3Event,
  user: AuthUser,
  query: AiReadIntentQuery,
  ports: AiReadPorts = defaultAiReadPorts(),
): Promise<AiReadAnswer> {
  const dataScope = query.dataScope ?? 'real'
  assertReportingScopeAllowed(user, dataScope)
  const now = query.now ?? new Date()
  const buildingRef = query.buildingRef?.trim() || undefined
  const state: RouteState = {
    event,
    user,
    // The reference doubles as the clarify question, so a choice ends with "(slug)" and resolves.
    input: { message: buildingRef ?? '', context: { screen: 'other', buildingRef, dataScope }, now },
    ports,
    now,
    dataScope,
    normalized: '',
    detection: { intent: query.intent, period: query.period ?? currentPeriod(now), buildingMention: false },
  }

  switch (query.intent) {
    case 'occupancy':
      return answerOccupancy(state)
    case 'overdue':
      return answerOverdue(state)
    case 'collection':
      return answerCollection(state)
    case 'pending_operations':
      return answerPending(state)
    case 'expiring_contracts':
      return answerExpiring(state)
    case 'building_list':
      return answerBuildingList(state, { page: query.page ?? 1, pageSize: query.pageSize ?? BUILDING_LIST_PAGE_SIZE })
  }
}
