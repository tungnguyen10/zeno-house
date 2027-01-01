import { vi } from 'vitest'
import { BI_AS_OF_INSTANT } from '../../__fixtures__/property/finance'
import { buildPilotTools, PILOT_TOOL_NAMES } from '../../../server/services/ai/pilot-tools'
import {
  dashboardFromFixture,
  event,
  fixtureRef,
  makeFakePorts,
  manager,
  owner,
  stubCapabilities,
  type FakePortsOptions,
} from './read/fake-ports'
import { createFakeSupabase } from '../performance/fake-supabase'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
  serverSupabaseClient: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
}))
vi.mock('../../../server/utils/ai-telemetry', () => ({ emitAiTelemetry: vi.fn() }))

const ANSWER_KEYS = ['asOf', 'choices', 'figures', 'hasMore', 'intent', 'kind', 'links', 'scope', 'source', 'text', 'total']
const now = new Date(BI_AS_OF_INSTANT)
let dashboards: FakePortsOptions['dashboards']

function toolsFor(user = owner, ports = makeFakePorts({ dashboards })) {
  return buildPilotTools({
    event, user, requestId: 'request-1', conversationId: 'conversation-1',
    signal: new AbortController().signal, ports, now: () => now.getTime(),
  })
}

type ToolLike = { execute: (input: unknown, options: unknown) => Promise<unknown> }

async function run(tools: ReturnType<typeof toolsFor>, name: string, input: unknown) {
  const tool = (tools as Record<string, ToolLike>)[name]!
  return tool.execute(input, { toolCallId: 'call-1', messages: [], abortSignal: new AbortController().signal })
}

describe('buildPilotTools', () => {
  const originalTz = process.env.TZ

  beforeAll(async () => {
    process.env.TZ = 'UTC'
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: {} }))
    dashboards = {
      owner: await dashboardFromFixture(rpc, ['vinhTan', 'thaoDien', 'binhThanh']),
      manager: await dashboardFromFixture(rpc, ['vinhTan']),
    }
    vi.useRealTimers()
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  beforeEach(() => stubCapabilities())

  it('exposes only the three pilot read tools', () => {
    expect(Object.keys(toolsFor()).sort()).toEqual(['get_building_summary', 'get_portfolio_summary', 'list_buildings'])
    expect([...PILOT_TOOL_NAMES].sort()).toEqual(['get_building_summary', 'get_portfolio_summary', 'list_buildings'])
  })

  it.each([
    ['list_buildings', {}],
    ['list_buildings', { page: 1, page_size: 2 }],
    ['get_building_summary', { building_ref: fixtureRef('vinhTan').slug }],
    ['get_building_summary', { building_ref: 'Vĩnh Tân', topic: 'overdue' }],
    ['get_portfolio_summary', { topic: 'occupancy' }],
    ['get_portfolio_summary', { topic: 'overdue' }],
    ['get_portfolio_summary', { topic: 'collection' }],
    ['get_portfolio_summary', { topic: 'pending_operations' }],
    ['get_portfolio_summary', { topic: 'expiring_contracts' }],
  ])('%s %j returns only AiReadAnswer keys and no personal fields', async (name, input) => {
    const result = await run(toolsFor(), name, input)
    expect(Object.keys(result as object).sort()).toEqual(ANSWER_KEYS)
    const json = JSON.stringify(result).toLowerCase()
    for (const word of ['tenant', 'phone', 'email', 'identity']) expect(json).not.toContain(word)
  })

  it('answers a building with the same numbers as the deterministic path', async () => {
    const result = await run(toolsFor(), 'get_building_summary', { building_ref: 'Vĩnh Tân' }) as { kind: string, figures: Record<string, number> }
    expect(result.kind).toBe('answer')
    expect(result.figures).toMatchObject({ occupied: 14, total: 16 })
  })

  it('pages the building list', async () => {
    const result = await run(toolsFor(), 'list_buildings', { page: 1, page_size: 2 }) as { total: number, hasMore: boolean, links: unknown[] }
    expect(result.total).toBe(3)
    expect(result.hasMore).toBe(true)
    expect(result.links).toHaveLength(2)
  })

  it('keeps a manager inside the scope', async () => {
    const result = await run(toolsFor(manager), 'get_building_summary', { building_ref: fixtureRef('thaoDien').name }) as { text: string, figures: object }
    expect(result.text).toBe('Không tìm thấy tòa trong phạm vi của bạn.')
    expect(result.figures).toEqual({})
  })

  it('refuses without the capability', async () => {
    stubCapabilities(['buildings.read'])
    const result = await run(toolsFor(), 'list_buildings', {}) as { kind: string }
    expect(result.kind).toBe('refuse')
  })

  it('stops when the turn deadline has passed', async () => {
    const controller = new AbortController()
    controller.abort()
    const tools = buildPilotTools({
      event, user: owner, requestId: 'r', conversationId: 'c', signal: controller.signal,
      ports: makeFakePorts({ dashboards }),
    })
    await expect(run(tools, 'list_buildings', {})).rejects.toThrow()
  })
})
