import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { biFinanceFixture } from '../../__fixtures__/property/finance'
import { propertyFixture } from '../../__fixtures__/property/buildings'
import { createFakeSupabase, type FakeSupabase } from '../performance/fake-supabase'
import { applyPostgrestOps } from '../performance/postgrest-eval'

/**
 * MM-G06 / Review Focus 1: every `read` tool runs its real service path on a fake Supabase that
 * records every operation, and none of them writes. Only the facades are exercised; nothing is mocked
 * below `server/services/ai/tools.ts` except the Supabase client.
 */

vi.mock('../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../server/repositories/buildings/visibility'))

const holder = vi.hoisted(() => ({ fake: null as unknown }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

const WRITE_METHODS = ['insert', 'update', 'upsert', 'delete']
const READ_RPCS = ['billing_period_input_snapshot', 'dashboard_source_snapshot', 'dashboard_source_snapshot_v2', 'search_match_ids']

const VINH_TAN = propertyFixture.vinhTan
const PERIOD = biFinanceFixture.periods.find(p => p.building_id === VINH_TAN.id && p.period_month === 12)!

// Fixture ids are not uuids; the meter path looks buildings up by uuid, so the row gets a real one.
const BUILDING_ID = '00000000-0000-4000-8000-00000000b17a'

const buildingRow = {
  id: BUILDING_ID,
  slug: 'vinh-tan',
  name: VINH_TAN.name,
  address: '1 Vĩnh Tân',
  status: 'active',
  updated_at: '2026-12-01T00:00:00.000Z',
  created_at: '2026-01-01T00:00:00.000Z',
  is_qa: false,
  is_hidden: false,
  electricity_pricing_type: 'per_kwh',
  water_pricing_type: 'per_m3',
  default_electricity_rate: 3500,
  default_water_rate: 20000,
  rooms: [{ count: VINH_TAN.rooms.length }],
}

const periodRow = {
  id: PERIOD.id,
  building_id: BUILDING_ID,
  period_year: PERIOD.period_year,
  period_month: PERIOD.period_month,
  status: PERIOD.status,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
}

function install(): FakeSupabase {
  const fake = createFakeSupabase({
    tables: {
      buildings: ops => applyPostgrestOps([buildingRow] as never, ops.filter(op => op.method !== 'ilike')) as never,
      billing_periods: [periodRow],
      rooms: VINH_TAN.rooms.map(room => ({ ...room, building_id: BUILDING_ID, floor: 1, contracts: [], created_at: '2026-01-01T00:00:00.000Z' })),
      user_building_assignments: [{ user_id: manager.id, building_id: BUILDING_ID }],
    },
    rpc: {},
  })
  holder.fake = fake
  return fake
}

const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as AuthUser
// A scoped manager makes every read tool touch the database (admin context needs no query).
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser

function context(user: AuthUser) {
  return {
    event: { method: 'POST', path: '/api/ai/chat', context: {} } as unknown as H3Event,
    user,
    conversationId: 'conversation-1',
    currentUserMessageId: 'message-1',
    requestId: 'request-1',
  }
}

const VALID_ARGS: Record<string, unknown> = {
  get_user_context: {},
  list_buildings: { page: 1, page_size: 20 },
  get_meter_status: { building_ref: 'vinh-tan' },
  get_billing_period_overview: { period_id: PERIOD.id },
}

describe('AI read tools write nothing (MM-G06)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('every read tool has valid arguments in this test', async () => {
    const { AI_TOOL_POLICIES } = await import('../../../server/services/ai/tools')
    const readTools = AI_TOOL_POLICIES.filter(policy => policy.mode === 'read').map(policy => policy.name)
    expect(readTools.sort()).toEqual(Object.keys(VALID_ARGS).sort())
  })

  it.each(Object.keys(VALID_ARGS))('%s performs no insert/update/upsert/delete and only read RPCs', async (name) => {
    const fake = install()
    const { buildAiTools } = await import('../../../server/services/ai/tools')
    const tools = buildAiTools(context(manager)) as Record<string, { execute?: (args: unknown, options: unknown) => Promise<unknown> }>
    const tool = tools[name]
    expect(tool?.execute).toBeTypeOf('function')

    await tool!.execute!(VALID_ARGS[name], { toolCallId: 'call-1', messages: [] })

    expect(fake.operations.length).toBeGreaterThan(0)
    expect(fake.operations.filter(op => WRITE_METHODS.includes(op.method))).toEqual([])
    const rpcs = fake.operations.filter(op => op.kind === 'rpc' && op.method === 'rpc').map(op => op.name)
    expect(rpcs.filter(rpc => !READ_RPCS.includes(rpc))).toEqual([])
    expect(rpcs).not.toContain('apply_due_contract_amendments')
  })

  it('get_meter_status defaults to the current Vietnam period, not the server clock', async () => {
    vi.useFakeTimers()
    // 2026-12-31 18:00 UTC is already 2027-01-01 in Vietnam.
    vi.setSystemTime(new Date('2026-12-31T18:00:00.000Z'))
    try {
      const fake = install()
      const { buildAiTools } = await import('../../../server/services/ai/tools')
      const tools = buildAiTools(context(manager)) as Record<string, { execute?: (args: unknown, options: unknown) => Promise<unknown> }>
      await tools.get_meter_status!.execute!({ building_ref: 'vinh-tan' }, { toolCallId: 'call-1', messages: [] })
      const periodFilters = fake.operations
        .filter(op => op.method === 'eq' && (op.args[0] === 'period_year' || op.args[0] === 'period_month'))
        .map(op => op.args)
      expect(periodFilters).toContainEqual(['period_year', 2027])
      expect(periodFilters).toContainEqual(['period_month', 1])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('calculate_billing_draft is not a read tool', async () => {
    const { AI_TOOL_POLICIES, allowedAiToolNames } = await import('../../../server/services/ai/tools')
    expect(AI_TOOL_POLICIES.find(policy => policy.name === 'calculate_billing_draft')?.mode).toBe('plan')

    const readOnly = {
      chatEnabled: true,
      readToolsEnabled: true,
      mutationPlanningEnabled: false,
      mutationExecutionEnabled: false,
    } as Parameters<typeof allowedAiToolNames>[1]
    const names = allowedAiToolNames(admin, readOnly)
    expect(names).toContain('get_billing_period_overview')
    expect(names).not.toContain('calculate_billing_draft')
  })

  it('negative control: the fake does see the draft path write (apply_due_contract_amendments)', async () => {
    const fake = install()
    const { calculateBillingDraft } = await import('../../../server/domains/billing')
    await calculateBillingDraft(context(manager).event, manager, PERIOD.id).catch(() => undefined)
    const rpcs = fake.operations.filter(op => op.kind === 'rpc').map(op => op.name)
    expect(rpcs).toContain('apply_due_contract_amendments')
  })
})
