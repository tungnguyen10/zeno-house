import { vi } from 'vitest'
import { BI_AS_OF_INSTANT } from '../../../__fixtures__/property/finance'
import { buildLinks } from '../../../../server/services/ai/read/links'
import { routeAiQuestion } from '../../../../server/services/ai/read'
import { dashboardFromFixture, event, fixtureRef, makeFakePorts, owner, portCallCount, stubCapabilities, type FakePortsOptions } from './fake-ports'
import { createFakeSupabase } from '../../performance/fake-supabase'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
  serverSupabaseClient: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
}))

const now = new Date(BI_AS_OF_INSTANT)
let dashboards: FakePortsOptions['dashboards']

describe('AI links', () => {
  beforeAll(async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: {} }))
    dashboards = { owner: await dashboardFromFixture(rpc, ['vinhTan', 'thaoDien', 'binhThanh']) }
    vi.useRealTimers()
  })

  it('builds links with the shared path helpers', () => {
    stubCapabilities()
    expect(buildLinks(owner, [
      { kind: 'building', building: fixtureRef('vinhTan') },
      { kind: 'report', periodYear: 2026, periodMonth: 12 },
      { kind: 'contracts' },
    ])).toEqual([
      { label: 'Vĩnh Tân', href: '/dashboard/buildings/vinh-tan' },
      { label: 'Báo cáo vận hành', href: '/dashboard/operations-report?period_year=2026&period_month=12' },
      { label: 'Danh sách hợp đồng', href: '/dashboard/contracts' },
    ])
  })

  it('drops the report link when the actor lacks operations-report.read', async () => {
    stubCapabilities(['operations-report.read'])
    expect(buildLinks(owner, [{ kind: 'report', periodYear: 2026, periodMonth: 12 }])).toEqual([])
    const answer = await routeAiQuestion(event, owner, { message: 'Tháng này thu được bao nhiêu?', now }, makeFakePorts({ dashboards }))
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.links.some(l => l.href.startsWith('/dashboard/operations-report'))).toBe(false)
  })

  it('refuses overdue without billing.read and links nothing', async () => {
    stubCapabilities(['billing.read'])
    const ports = makeFakePorts({ dashboards })
    const answer = await routeAiQuestion(event, owner, { message: 'Hóa đơn nào quá hạn?', now }, ports)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('refuse')
    expect(answer.text).toBe('Bạn không có quyền xem công nợ.')
    expect(answer.links).toEqual([])
    expect(portCallCount(ports)).toBe(0)
  })
})

describe('aiChatRequestSchema context', () => {
  it('accepts a narrowing screen context and rejects unknown keys', async () => {
    const { aiChatRequestSchema } = await import('~/utils/validators/ai')
    expect(aiChatRequestSchema.parse({
      message: 'còn mấy phòng trống',
      context: { screen: 'building', buildingRef: 'vinh-tan', period: '2026-12', dataScope: 'real' },
    }).context).toEqual({ screen: 'building', buildingRef: 'vinh-tan', period: '2026-12', dataScope: 'real' })
    expect(aiChatRequestSchema.safeParse({ message: 'x', context: { screen: 'other', period: '2026-13' } }).success).toBe(false)
    expect(aiChatRequestSchema.safeParse({ message: 'x', context: { screen: 'other', buildingIds: ['a'] } }).success).toBe(false)
    expect(aiChatRequestSchema.parse({ message: 'x' }).context).toBeUndefined()
  })
})
