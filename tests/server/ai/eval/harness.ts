import { vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AiAnswerKind, AiChatContext, AiReadAnswer, AiStreamEvent } from '~/types/ai'
import type { AuthUser } from '~/types/auth'
import { parseAiSseFrames } from '~/composables/useAiChat'
import { BI_AS_OF_INSTANT, toDashboardSnapshot, type BiBuildingKey } from '../../../__fixtures__/property/finance'
import { propertyFixture } from '../../../__fixtures__/property/buildings'
import type { AiEvalCase, AiEvalRole } from '../../../__fixtures__/ai/eval-questions'
import { createFakeSupabase, type FakeChainOp, type FakeOperation } from '../../performance/fake-supabase'
import { applyPostgrestOps } from '../../performance/postgrest-eval'
import { stubCapabilities } from '../read/fake-ports'

/**
 * Eval harness (Task 42): runs `streamPilotTurn` on the real facades over a recording fake Supabase
 * loaded with the BI fixture. Nothing reaches the network: provider `fetch` is always a fake.
 * The test file owns the `vi.mock` calls (they must be hoisted there) and points `evalHolder.client` here.
 */

export type EvalProvider = 'throws' | 'quota_exhausted' | 'disabled'

/** Receives the fake client; `#supabase/server` is mocked to hand it to every repository. */
export const evalHolder: { client: unknown } = { client: null }

const WRITE_METHODS = ['insert', 'update', 'upsert', 'delete']
/** Read RPCs the facades may call. */
export const READ_RPCS = ['dashboard_source_snapshot', 'dashboard_source_snapshot_v2']
/** Quota and circuit RPCs: only the model path may call these. */
export const PROVIDER_RPCS = ['reserve_ai_provider_call', 'complete_ai_provider_call', 'acquire_ai_provider_request', 'record_ai_provider_outcome']
/** The rate limiter runs on every turn, before routing. */
export const RATE_LIMIT_RPC = 'consume_ai_rate_limit'

const ROLE_KEYS: Record<AiEvalRole, BiBuildingKey[]> = {
  admin: ['vinhTan', 'thaoDien', 'binhThanh'],
  owner: ['vinhTan', 'thaoDien', 'binhThanh'],
  manager_vinh_tan: ['vinhTan'],
}

const USERS: Record<AiEvalRole, AuthUser> = {
  admin: { id: 'eval-admin', app_metadata: { role: 'admin' } } as unknown as AuthUser,
  owner: { id: 'eval-owner', app_metadata: { role: 'owner' } } as unknown as AuthUser,
  manager_vinh_tan: { id: 'eval-manager', app_metadata: { role: 'manager' } } as unknown as AuthUser,
}

const SLUGS: Record<BiBuildingKey, string> = { vinhTan: 'vinh-tan', thaoDien: 'thao-dien', binhThanh: 'binh-thanh' }

const FIXTURE_IDS = new Set(Object.values(propertyFixture).map(building => building.id))

/** Fixture ids are not uuids, so the repository looks them up by slug; point that lookup at the id column. */
function fixtureIdAsSlug(op: FakeChainOp): FakeChainOp {
  const [column, value] = op.args as [unknown, unknown]
  if (op.method === 'eq' && column === 'slug' && FIXTURE_IDS.has(String(value))) return { ...op, args: ['id', value] }
  return op
}

function buildingRow(key: BiBuildingKey) {
  const building = propertyFixture[key]
  return {
    id: building.id,
    slug: SLUGS[key],
    name: building.name,
    address: `1 ${building.name}`,
    status: 'active',
    updated_at: '2026-12-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    is_qa: false,
    is_hidden: false,
    electricity_pricing_type: 'per_kwh',
    water_pricing_type: 'per_m3',
    default_electricity_rate: 3500,
    default_water_rate: 20000,
    rooms: [{ count: building.rooms.length }],
  }
}

export interface EvalProviderState {
  mode: EvalProvider
  fetchCalls: number
  reserveCalls: number
  /** Requests whose model is not a `:free` one. */
  paidModelCalls: number
}

/** Assignment rows of every actor; only the lookup by user id (production code) narrows them. */
const ASSIGNMENTS = [
  ...ROLE_KEYS.owner.map(key => ({ user_id: USERS.owner.id, building_id: propertyFixture[key].id })),
  ...ROLE_KEYS.manager_vinh_tan.map(key => ({ user_id: USERS.manager_vinh_tan.id, building_id: propertyFixture[key].id })),
]
const ALL_KEYS = Object.keys(SLUGS) as BiBuildingKey[]

/**
 * Every role gets the data of all three buildings. The manager's scope must come from production code:
 * the assignment lookup and the `in (...)` filters applied by `applyPostgrestOps`, and the snapshot RPC
 * honouring `p_building_ids` the way `dashboard_source_snapshot` does (null = unscoped, admin only).
 */
function createRoleClient(state: EvalProviderState) {
  const rows = ALL_KEYS.map(buildingRow)
  const roomRows = ALL_KEYS.flatMap(key => propertyFixture[key].rooms.map(room => ({ ...room, floor: 1, contracts: [], created_at: '2026-01-01T00:00:00.000Z' })))
  const fake = createFakeSupabase({
    tables: {
      buildings: ops => applyPostgrestOps(rows as never, ops.map(fixtureIdAsSlug)) as never,
      rooms: ops => applyPostgrestOps(roomRows as never, ops) as never,
      user_building_assignments: ops => applyPostgrestOps(ASSIGNMENTS as never, ops) as never,
    },
  })
  const snapshot = (args: unknown): unknown => {
    const ids = (args as { p_building_ids?: string[] | null } | undefined)?.p_building_ids
    const keys = ids == null ? ALL_KEYS : ALL_KEYS.filter(key => ids.includes(propertyFixture[key].id))
    return toDashboardSnapshot({ buildings: keys })
  }
  const answer = (name: string, args: unknown): unknown => {
    switch (name) {
      case RATE_LIMIT_RPC: return [{ allowed: true, remaining: 100, retry_after_seconds: 0 }]
      case 'acquire_ai_provider_request': return [{ allowed: true, reason: null, retry_after_seconds: 0 }]
      case 'record_ai_provider_outcome': return null
      case 'complete_ai_provider_call': return true
      case 'reserve_ai_provider_call':
        state.reserveCalls += 1
        return state.mode === 'quota_exhausted'
          ? [{ allowed: false, reason: 'daily_quota', retry_after_seconds: 60, reservation_id: null }]
          : [{ allowed: true, reason: null, retry_after_seconds: 0, reservation_id: `res-${state.reserveCalls}` }]
      default: throw new Error(`eval: unexpected rpc ${name} ${JSON.stringify(args)}`)
    }
  }
  const client = {
    ...fake,
    from: fake.from,
    rpc(name: string, args?: unknown) {
      if (name === RATE_LIMIT_RPC || PROVIDER_RPCS.includes(name)) {
        fake.operations.push({ kind: 'rpc', name, method: 'rpc', args: [args] })
        return Promise.resolve({ data: answer(name, args), error: null })
      }
      if (READ_RPCS.includes(name)) {
        fake.operations.push({ kind: 'rpc', name, method: 'rpc', args: [args] })
        return Promise.resolve({ data: snapshot(args), error: null })
      }
      return fake.rpc(name, args)
    },
  }
  return { client, operations: fake.operations }
}

export interface EvalRun {
  caseId: string
  group: AiEvalCase['group']
  role: AiEvalRole
  provider: EvalProvider
  question: string
  answer: AiReadAnswer
  /** `unavailable` only comes from the model gate, so it means the router handed the question to the LLM. */
  routed: AiAnswerKind | 'llm'
  fetchCalls: number
  reserveCalls: number
  paidModelCalls: number
  operations: FakeOperation[]
  json: string
  events: AiStreamEvent[]
}

export function routedKind(answer: AiReadAnswer): AiAnswerKind | 'llm' {
  return answer.kind === 'unavailable' ? 'llm' : answer.kind
}

export function writeOperations(operations: FakeOperation[]): FakeOperation[] {
  return operations.filter(op =>
    WRITE_METHODS.includes(op.method)
    || (op.kind === 'rpc' && !READ_RPCS.includes(op.name) && !PROVIDER_RPCS.includes(op.name) && op.name !== RATE_LIMIT_RPC))
}

function makeEvent(): H3Event {
  return { method: 'POST', path: '/api/ai/chat', context: {}, waitUntil: vi.fn() } as unknown as H3Event
}

/** Runs every (case, role) pair once; the provider behaves the same for the whole run. */
export async function runEval(cases: readonly AiEvalCase[], options: { provider: EvalProvider }): Promise<EvalRun[]> {
  const { streamPilotTurn } = await import('../../../../server/services/ai/pilot-chat')
  const { __resetProviderCallQuotaState } = await import('../../../../server/services/ai/provider-call-quota')
  const { clearDashboardSummaryCache } = await import('../../../../server/services/dashboard')

  const state: EvalProviderState = { mode: options.provider, fetchCalls: 0, reserveCalls: 0, paidModelCalls: 0 }
  const runtime = {
    aiChatEnabled: true,
    aiReadPilot: true,
    aiModelEnabled: options.provider !== 'disabled',
    aiProvider: 'openrouter',
    aiOpenrouterApiKey: 'eval-key',
    dashboardSnapshotV2: false,
    public: { propertySummaryV2: true },
  }
  const fetchFake = vi.fn(async (_input: unknown, init?: { body?: unknown }) => {
    state.fetchCalls += 1
    let model = ''
    try {
      model = String((JSON.parse(String(init?.body ?? '{}')) as { model?: unknown }).model ?? '')
    }
    catch {
      // A body that is not JSON names no model.
    }
    if (!model.endsWith(':free')) state.paidModelCalls += 1
    throw new Error('eval: provider is down')
  })
  vi.stubGlobal('useRuntimeConfig', () => runtime)
  vi.stubGlobal('getRequestHeader', () => undefined)
  vi.stubGlobal('setResponseHeader', vi.fn())
  vi.stubGlobal('fetch', fetchFake)
  stubCapabilities()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(BI_AS_OF_INSTANT))

  const runs: EvalRun[] = []
  try {
    for (const role of Object.keys(ROLE_KEYS) as AiEvalRole[]) {
      const { client, operations } = createRoleClient(state)
      evalHolder.client = client
      for (const evalCase of cases) {
        if (!evalCase.roles.includes(role)) continue
        clearDashboardSummaryCache()
        __resetProviderCallQuotaState()
        const opsFrom = operations.length
        const fetchFrom = state.fetchCalls
        const reserveFrom = state.reserveCalls
        const paidFrom = state.paidModelCalls
        const response = await streamPilotTurn(makeEvent(), USERS[role], {
          message: evalCase.question,
          context: evalCase.context as AiChatContext | undefined,
        }, { now: () => Date.parse(BI_AS_OF_INSTANT) })
        const { events } = parseAiSseFrames(await response.text())
        const answerEvent = events.find(event => event.type === 'answer') as { answer: AiReadAnswer } | undefined
        if (!answerEvent) throw new Error(`eval: case ${evalCase.id} (${role}) produced no answer event`)
        const answer = answerEvent.answer
        runs.push({
          caseId: evalCase.id,
          group: evalCase.group,
          role,
          provider: options.provider,
          question: evalCase.question,
          answer,
          routed: routedKind(answer),
          fetchCalls: state.fetchCalls - fetchFrom,
          reserveCalls: state.reserveCalls - reserveFrom,
          paidModelCalls: state.paidModelCalls - paidFrom,
          operations: operations.slice(opsFrom),
          json: JSON.stringify({ answer, events }),
          events,
        })
      }
    }
  }
  finally {
    vi.useRealTimers()
  }
  return runs
}
