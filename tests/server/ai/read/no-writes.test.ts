import { vi } from 'vitest'
import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import { BI_AS_OF_INSTANT, toDashboardSnapshot } from '../../../__fixtures__/property/finance'
import { propertyFixture } from '../../../__fixtures__/property/buildings'
import { createFakeSupabase, type FakeSupabase } from '../../performance/fake-supabase'
import { applyPostgrestOps } from '../../performance/postgrest-eval'
import { stubCapabilities } from './fake-ports'

/**
 * Review Focus 1: the router on the real facades (`defaultAiReadPorts`) over a Supabase fake that
 * records every operation. No insert/update/upsert/delete, only read RPCs, no fetch.
 */

vi.mock('../../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../../server/repositories/buildings/visibility'))

const holder = vi.hoisted(() => ({ fake: null as unknown }))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => holder.fake,
  serverSupabaseClient: () => holder.fake,
}))

const WRITE_METHODS = ['insert', 'update', 'upsert', 'delete']
const READ_RPCS = ['dashboard_source_snapshot', 'dashboard_source_snapshot_v2']
const VINH_TAN = propertyFixture.vinhTan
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

const admin = { id: 'admin-1', app_metadata: { role: 'admin' } } as AuthUser
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as AuthUser

function install(): FakeSupabase {
  const fake = createFakeSupabase({
    tables: {
      buildings: ops => applyPostgrestOps([buildingRow] as never, ops) as never,
      rooms: VINH_TAN.rooms.map(room => ({ ...room, building_id: BUILDING_ID, floor: 1, contracts: [], created_at: '2026-01-01T00:00:00.000Z' })),
      user_building_assignments: [{ user_id: manager.id, building_id: BUILDING_ID }],
    },
    rpc: { dashboard_source_snapshot: toDashboardSnapshot({ buildings: ['vinhTan'] }) },
  })
  holder.fake = fake
  return fake
}

const QUESTIONS = [
  'Vĩnh Tân còn mấy phòng trống?',
  'tỷ lệ lấp đầy',
  'Hóa đơn nào quá hạn?',
  'Tháng này thu được bao nhiêu?',
  'Hôm nay cần xử lý gì?',
  'Hợp đồng nào sắp hết hạn?',
  'Có bao nhiêu tòa?',
  'Thảo Điền còn phòng trống không',
]

describe('read router writes nothing on the real facades', () => {
  const fetchSpy = vi.fn()

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: { propertySummaryV2: true } }))
    vi.stubGlobal('fetch', fetchSpy)
    stubCapabilities()
  })

  it.each(QUESTIONS.flatMap(q => [[q, 'admin'], [q, 'manager']]))('"%s" as %s', async (message, role) => {
    const fake = install()
    const { routeAiQuestion } = await import('../../../../server/services/ai/read')
    const { clearDashboardSummaryCache } = await import('../../../../server/services/dashboard')
    clearDashboardSummaryCache()
    const user = role === 'admin' ? admin : manager
    const event = { method: 'POST', path: '/api/ai/chat', context: {} } as unknown as H3Event

    const answer = await routeAiQuestion(event, user, { message, now: new Date(BI_AS_OF_INSTANT) })

    expect(answer.kind).not.toBe('llm')
    expect(fake.operations.length).toBeGreaterThan(0)
    expect(fake.operations.filter(op => WRITE_METHODS.includes(op.method))).toEqual([])
    const rpcs = fake.operations.filter(op => op.kind === 'rpc' && op.method === 'rpc').map(op => op.name)
    expect(rpcs.filter(rpc => !READ_RPCS.includes(rpc))).toEqual([])
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
