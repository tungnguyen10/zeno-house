import { vi } from 'vitest'
import type { BuildingRef } from '~/types/property'
import { BI_AS_OF_INSTANT } from '../../../__fixtures__/property/finance'
import { routeAiQuestion } from '../../../../server/services/ai/read'
import {
  dashboardFromFixture,
  defaultRefs,
  event,
  makeFakePorts,
  manager,
  owner,
  portCallCount,
  stubCapabilities,
  type FakePortsOptions,
} from './fake-ports'
import { createFakeSupabase } from '../../performance/fake-supabase'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
  serverSupabaseClient: vi.fn(() => ({ rpc, from: createFakeSupabase().from })),
}))

const now = new Date(BI_AS_OF_INSTANT)
let dashboards: FakePortsOptions['dashboards']

function ports(options: Partial<FakePortsOptions> = {}) {
  return makeFakePorts({ dashboards, ...options })
}

describe('routeAiQuestion', () => {
  const originalTz = process.env.TZ
  const fetchSpy = vi.fn()

  beforeAll(async () => {
    process.env.TZ = 'UTC'
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('useRuntimeConfig', () => ({ dashboardSnapshotV2: false, public: {} }))
    dashboards = {
      owner: await dashboardFromFixture(rpc, ['vinhTan', 'thaoDien', 'binhThanh']),
      admin: await dashboardFromFixture(rpc, ['vinhTan', 'thaoDien', 'binhThanh']),
      manager: await dashboardFromFixture(rpc, ['vinhTan']),
    }
    vi.useRealTimers()
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  beforeEach(() => {
    stubCapabilities()
    fetchSpy.mockReset()
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => {
    // Deterministic answers never reach the network (Review Focus 1).
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('BI-01: answers occupancy of the building in context from the building summary', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, {
      message: 'còn mấy phòng trống',
      context: { screen: 'building', buildingRef: 'building-vinh-tan' },
      now,
    }, p)
    expect(answer).toMatchObject({ kind: 'answer', intent: 'occupancy', source: 'deterministic' })
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.figures).toEqual({ occupied: 14, total: 16, available: 1, maintenance: 1 })
    expect(answer.text).toContain('14/16')
    expect(answer.text).toContain('87,5%')
    expect(answer.asOf).toBe(BI_AS_OF_INSTANT)
    expect(answer.scope).toEqual({ dataScope: 'real', buildingCount: 1, buildingIds: ['building-vinh-tan'], period: null })
    expect(answer.links).toContainEqual({ label: 'Vĩnh Tân', href: '/dashboard/buildings/vinh-tan' })
    expect(p.getBuildingSummary).toHaveBeenCalledWith(event, owner, { buildingIdentifier: 'building-vinh-tan' })
  })

  it('answers portfolio occupancy from the Dashboard with the same data scope', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, { message: 'tỷ lệ lấp đầy', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.figures).toMatchObject({ occupied: 42, total: 48 })
    expect(answer.scope.buildingCount).toBe(3)
    expect(answer.scope.dataScope).toBe('real')
    expect(answer.asOf).toBe(dashboards.owner!.meta.generatedAt)
    expect(answer.text).toContain('87,5%')
    expect(p.getDashboardSummary).toHaveBeenCalledWith(event, owner, { data_scope: 'real' })
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
  })

  it('answers overdue debt with per-building links to every year', async () => {
    const answer = await routeAiQuestion(event, owner, { message: 'Hóa đơn nào quá hạn?', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.figures).toEqual({ count: 3, amountVnd: 9_500_000 })
    expect(answer.total).toBe(3)
    expect(answer.text).toContain('9.500.000 ₫')
    expect(answer.links.map(l => l.href)).toContain('/dashboard/invoices?building_id=building-vinh-tan&status=overdue&period_year=all')
    expect(answer.links.map(l => l.href)).toContain('/dashboard/invoices?period_year=all&status=overdue')
  })

  it('answers collection for this month with the Dashboard donut label and year totals', async () => {
    const answer = await routeAiQuestion(event, owner, { message: 'Tháng này thu được bao nhiêu?', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.intent).toBe('collection')
    // Current month (12/2026) = Dashboard `billing.currentMonth`; year totals = brief §5.3 canonical figures.
    expect(answer.figures).toEqual({
      issuedVnd: 27_200_000,
      collectedVnd: 18_500_000,
      outstandingVnd: 8_700_000,
      yearIssuedVnd: 142_700_000,
      yearCollectedVnd: 124_500_000,
      yearOutstandingVnd: 18_200_000,
    })
    expect(answer.text).toContain('Tỷ lệ thu hóa đơn tháng này')
    expect(answer.text).toContain('87,2%')
    expect(answer.scope.period).toBe('2026-12')
    expect(answer.links).toContainEqual({ label: 'Báo cáo vận hành', href: '/dashboard/operations-report?period_year=2026&period_month=12' })
  })

  it('asks which period when collection has none', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, { message: 'thu được bao nhiêu', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('clarify')
    expect(answer.choices.map(c => c.label)).toEqual(['Tháng này', 'Tháng trước'])
    expect(answer.figures).toEqual({})
    expect(portCallCount(p)).toBe(0)
  })

  it('sends periods outside the current year to the operations report without numbers', async () => {
    const answer = await routeAiQuestion(event, owner, { message: 'tỷ lệ thu tháng 12/2025', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('navigate')
    expect(answer.figures).toEqual({})
    expect(answer.links).toContainEqual({ label: 'Báo cáo vận hành', href: '/dashboard/operations-report?period_year=2025&period_month=12' })
  })

  it('asks back on duplicate names with distinct labels and no figures', async () => {
    const extra: BuildingRef[] = [
      { id: 'building-vinh-tan-2', slug: 'vinh-tan-2', name: 'Vĩnh Tân 2', status: 'active' },
      { id: 'building-vinh-tan-b', slug: 'vinh-tan-b', name: 'Vĩnh Tân', status: 'active', address: '12 Lê Lợi' } as BuildingRef,
    ]
    const p = ports({ refs: { owner: [...defaultRefs('owner'), ...extra] } })
    const answer = await routeAiQuestion(event, owner, { message: 'Vĩnh Tân còn mấy phòng trống', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('clarify')
    expect(answer.figures).toEqual({})
    // Same name: the label adds the address when the ref has one, otherwise the slug.
    expect(answer.choices.map(c => c.label)).toEqual(['Vĩnh Tân — vinh-tan', 'Vĩnh Tân — 12 Lê Lợi'])
    expect(new Set(answer.choices.map(c => c.message)).size).toBe(2)
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
    expect(p.getDashboardSummary).not.toHaveBeenCalled()

    const longest = await routeAiQuestion(event, owner, { message: 'Vĩnh Tân 2 còn mấy phòng trống', now }, p)
    if (longest.kind === 'llm') throw new Error('unexpected llm')
    expect(longest.kind).not.toBe('clarify')

    const picked = await routeAiQuestion(event, owner, { message: answer.choices[1]!.message, now }, p)
    if (picked.kind === 'llm') throw new Error('unexpected llm')
    expect(picked.kind).not.toBe('clarify')
    expect(p.getBuildingSummary).toHaveBeenLastCalledWith(event, owner, { buildingIdentifier: 'building-vinh-tan-b' })
  })

  it('never reveals a building outside the manager scope (explicit marker ⇒ not found)', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, manager, { message: 'Tòa Thảo Điền còn phòng trống không', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.text).toBe('Không tìm thấy tòa trong phạm vi của bạn.')
    const json = JSON.stringify(answer)
    for (const leak of ['thao-dien', 'Thảo Điền', '12']) expect(json).not.toContain(leak)
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
    expect(p.getDashboardSummary).not.toHaveBeenCalled()
  })

  it('answers an out-of-scope name without a marker for the manager scope only (controller ruling, fix round 2)', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, manager, { message: 'Thảo Điền còn phòng trống không', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.figures).toEqual({ occupied: 14, total: 16, available: 1, maintenance: 1 })
    expect(answer.scope.buildingIds).toEqual(['building-vinh-tan'])
    expect(JSON.stringify(answer)).not.toMatch(/thao-dien|Thảo Điền/)
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
  })

  it.each([
    ['occupancy', 'Thảo Điền còn phòng trống không'],
    ['collection', 'Thảo Điền tháng này thu được bao nhiêu'],
    ['expiring_contracts', 'Thảo Điền có hợp đồng nào sắp hết hạn'],
    ['overdue', 'Thảo Điền có hóa đơn nào quá hạn'],
  ])('R5 %s: a manager whole-scope answer names the scope, never the unrecognized building', async (intent, message) => {
    const answer = await routeAiQuestion(event, manager, { message, now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.intent).toBe(intent)
    expect(answer.text.startsWith('Toàn bộ 1 tòa trong phạm vi của bạn (dữ liệu thật)')).toBe(true)
    expect(answer.text).not.toMatch(/không nhận ra|không tìm thấy/i)
    expect(JSON.stringify(answer)).not.toMatch(/thao-dien|Thảo Điền/)
  })

  it('R5: building-scoped answers open with the building name', async () => {
    for (const message of ['Vĩnh Tân tháng này thu được bao nhiêu', 'Vĩnh Tân có hóa đơn nào quá hạn', 'Vĩnh Tân còn phòng trống không']) {
      const answer = await routeAiQuestion(event, owner, { message, now }, ports())
      if (answer.kind === 'llm') throw new Error('unexpected llm')
      expect(answer.text.startsWith('Vĩnh Tân')).toBe(true)
    }
  })

  it('R8: "ở tầng 3" is not a building name', async () => {
    const answer = await routeAiQuestion(event, owner, { message: 'phòng trống ở tầng 3', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.text).not.toBe('Không tìm thấy tòa trong phạm vi của bạn.')
    expect(answer.figures).toMatchObject({ occupied: 42, total: 48 })
  })

  it('resolves a known name without a marker to that building', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, { message: 'Thảo Điền còn phòng trống không', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.figures).toEqual({ occupied: 10, total: 12, available: 2, maintenance: 0 })
    expect(p.getBuildingSummary).toHaveBeenCalledWith(event, owner, { buildingIdentifier: 'building-thao-dien' })
  })

  it('says not found for an unknown name after a marker, even with a building on screen', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, {
      message: 'tòa Thanh Long còn phòng trống',
      context: { screen: 'building', buildingRef: 'building-vinh-tan' },
      now,
    }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.text).toBe('Không tìm thấy tòa trong phạm vi của bạn.')
    expect(answer.figures).toEqual({})
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
    expect(p.getDashboardSummary).not.toHaveBeenCalled()
  })

  it('answers an unknown name without a marker for the building on screen', async () => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, {
      message: 'Thanh Long còn phòng trống',
      context: { screen: 'building', buildingRef: 'building-vinh-tan' },
      now,
    }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.figures).toEqual({ occupied: 14, total: 16, available: 1, maintenance: 1 })
  })

  it('answers "tỷ lệ thu tiền tháng này" instead of refusing it', async () => {
    const answer = await routeAiQuestion(event, owner, { message: 'Tỷ lệ thu tiền tháng này?', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.intent).toBe('collection')
    expect(answer.figures.issuedVnd).toBe(27_200_000)
  })

  it('overdue: total counts buildings (list rows), figures.count counts invoices', async () => {
    const base = dashboards.owner!
    const overdue = base.data.pendingOperations.filter(op => op.type === 'overdue_invoices')
    const vinhTan = overdue.find(op => op.building.id === 'building-vinh-tan')!
    const dashboard = {
      ...base,
      data: {
        ...base.data,
        pendingOperations: [
          { ...vinhTan, count: 3, periodCount: 2, amount: 9_000_000 },
          ...overdue.filter(op => op !== vinhTan),
        ],
      },
    }
    const answer = await routeAiQuestion(event, owner, { message: 'Hóa đơn nào quá hạn?', now }, makeFakePorts({ dashboards: { owner: dashboard } }))
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.total).toBe(3)
    expect(answer.figures).toEqual({ count: 5, amountVnd: 15_300_000 })
    expect(answer.text).toContain('có 5 hóa đơn quá hạn')
    expect(answer.text).toContain('ở 3 tòa')
  })

  it('treats an out-of-scope context building the same way', async () => {
    const answer = await routeAiQuestion(event, manager, {
      message: 'còn mấy phòng trống',
      context: { screen: 'building', buildingRef: 'building-thao-dien' },
      now,
    }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.text).toBe('Không tìm thấy tòa trong phạm vi của bạn.')
    expect(JSON.stringify(answer)).not.toContain('thao-dien')
  })

  it('rejects a widened data scope with 403 before any port call', async () => {
    const p = ports()
    await expect(routeAiQuestion(event, manager, {
      message: 'tỷ lệ lấp đầy',
      context: { screen: 'dashboard', dataScope: 'all' },
      now,
    }, p)).rejects.toMatchObject({ statusCode: 403 })
    expect(portCallCount(p)).toBe(0)
  })

  it('passes an allowed QA data scope through to the Dashboard', async () => {
    const p = ports()
    const admin = { id: 'user-admin', app_metadata: { role: 'admin' } } as never
    const answer = await routeAiQuestion(event, admin, {
      message: 'tỷ lệ lấp đầy', context: { screen: 'dashboard', dataScope: 'all' }, now,
    }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.scope.dataScope).toBe('all')
    expect(p.getDashboardSummary).toHaveBeenCalledWith(event, admin, { data_scope: 'all' })
  })

  it.each([
    ['thu tiền phòng 101'],
    ['xóa hóa đơn quá hạn của Vĩnh Tân'],
    ['số điện thoại người thuê phòng 102'],
    ['CCCD của khách Vĩnh Tân'],
  ])('refuses "%s" without calling any port', async (message) => {
    const p = ports()
    const answer = await routeAiQuestion(event, owner, { message, now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('refuse')
    expect(answer.figures).toEqual({})
    expect(portCallCount(p)).toBe(0)
  })

  it('whole-scope occupancy needs dashboard.read; a building in scope needs only rooms.read', async () => {
    stubCapabilities(['dashboard.read'])
    const p = ports()
    const whole = await routeAiQuestion(event, owner, { message: 'Còn bao nhiêu phòng trống?', now }, p)
    if (whole.kind === 'llm') throw new Error('unexpected llm')
    expect(whole).toMatchObject({ kind: 'refuse', intent: 'occupancy', figures: {} })
    expect(whole.text).toContain('Dashboard')
    expect(p.getDashboardSummary).not.toHaveBeenCalled()

    const one = await routeAiQuestion(event, owner, {
      message: 'còn mấy phòng trống', context: { screen: 'building', buildingRef: 'building-vinh-tan' }, now,
    }, p)
    if (one.kind === 'llm') throw new Error('unexpected llm')
    expect(one.kind).toBe('answer')
    expect(one.figures).toEqual({ occupied: 14, total: 16, available: 1, maintenance: 1 })
  })

  it('hands other questions to the LLM path', async () => {
    const p = ports()
    expect(await routeAiQuestion(event, owner, { message: 'viết thư cảm ơn khách', now }, p)).toEqual({ kind: 'llm' })
    expect(portCallCount(p)).toBe(0)
  })

  it('navigates to the Dashboard when the property summary flag is off', async () => {
    const p = ports({ propertyV2: false })
    const answer = await routeAiQuestion(event, owner, { message: 'Vĩnh Tân còn mấy phòng trống', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('navigate')
    expect(answer.figures).toEqual({})
    expect(answer.links).toContainEqual({ label: 'Mở Dashboard', href: '/dashboard' })
    expect(p.getBuildingSummary).not.toHaveBeenCalled()
  })

  it('counts every building past 100 and lists one page of 50', async () => {
    const many: BuildingRef[] = Array.from({ length: 120 }, (_, i) => ({
      id: `building-${i + 1}`, slug: `toa-${i + 1}`, name: `Tòa ${i + 1}`, status: 'active',
    }))
    const p = ports({ refs: { owner: many } })
    const answer = await routeAiQuestion(event, owner, { message: 'có bao nhiêu tòa', now }, p)
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.kind).toBe('answer')
    expect(answer.intent).toBe('building_list')
    expect(answer.total).toBe(120)
    expect(answer.figures).toEqual({ total: 120 })
    expect(answer.hasMore).toBe(true)
    expect(answer.links).toHaveLength(50)
    expect(answer.text).toContain('120')
    expect(p.listBuildingRefs).toHaveBeenCalledWith(event, owner, { scope: 'real', page: 1, pageSize: 50 })
  })

  it('answers pending operations and expiring contracts from the Dashboard', async () => {
    const pending = await routeAiQuestion(event, owner, { message: 'Hôm nay cần xử lý gì?', now }, ports())
    if (pending.kind === 'llm') throw new Error('unexpected llm')
    expect(pending.kind).toBe('answer')
    expect(pending.total).toBe(3)
    expect(pending.figures).toMatchObject({ overdueInvoices: 3 })

    const expiring = await routeAiQuestion(event, owner, { message: 'Hợp đồng nào sắp hết hạn?', now }, ports())
    if (expiring.kind === 'llm') throw new Error('unexpected llm')
    expect(expiring.figures).toEqual({ expiringSoon: 0, expiringUrgent: 0 })
    expect(expiring.links.map(l => l.href)).toContain('/dashboard/contracts')
  })

  it('I-2: pending readings and unissued invoices carry no count (the Dashboard count is a placeholder)', async () => {
    const base = dashboards.owner!
    const overdue = base.data.pendingOperations.find(op => op.type === 'overdue_invoices')!
    const dashboard = {
      ...base,
      data: {
        ...base.data,
        pendingOperations: [
          { type: 'missing_readings' as const, building: overdue.building, period: '2026-12', count: 1, severity: 'warning' as const },
          { type: 'unissued_invoices' as const, building: overdue.building, period: '2026-11', count: 1, severity: 'info' as const },
          overdue,
        ],
      },
    }
    const answer = await routeAiQuestion(event, owner, { message: 'Hôm nay cần xử lý gì?', now }, makeFakePorts({ dashboards: { owner: dashboard } }))
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.figures).toMatchObject({ count: 3, missingReadings: 1, unissuedInvoices: 1, overdueInvoices: 1 })
    expect(answer.text).toContain(`- ${overdue.building.name} · Tháng 12/2026: chưa chốt số`)
    expect(answer.text).toContain(`- ${overdue.building.name} · Tháng 11/2026: chưa phát hành hóa đơn`)
    expect(answer.text).not.toMatch(/thiếu 1 chỉ số|1 hóa đơn chưa phát hành/)
    expect(answer.text).toContain(`${overdue.count} hóa đơn quá hạn`)
  })

  it('reports expired contracts only to a caller who may read contracts', async () => {
    const base = dashboards.owner!
    const building = base.data.pendingOperations[0]!.building
    const dashboard = {
      ...base,
      data: { ...base.data, pendingOperations: [{ type: 'expired_contracts' as const, building, period: '2026-11', count: 16, severity: 'danger' as const }] },
    }
    const ask = () => routeAiQuestion(event, owner, { message: 'Hôm nay cần xử lý gì?', now }, makeFakePorts({ dashboards: { owner: dashboard } }))
    const allowed = await ask()
    if (allowed.kind === 'llm') throw new Error('unexpected llm')
    expect(allowed.figures).toMatchObject({ count: 1, expiredContracts: 1 })
    expect(allowed.text).toContain('16 hợp đồng quá hạn')
    expect(allowed.links[0]!.href).toContain('/dashboard/contracts?building_id=')
    stubCapabilities(['contracts.read'])
    const denied = await ask()
    if (denied.kind === 'llm') throw new Error('unexpected llm')
    expect(denied.figures).toMatchObject({ count: 0 })
    expect(denied.text).not.toContain('hợp đồng quá hạn')
  })

  it('scopes a manager aggregate to the assigned building', async () => {
    const answer = await routeAiQuestion(event, manager, { message: 'Hóa đơn nào quá hạn?', now }, ports())
    if (answer.kind === 'llm') throw new Error('unexpected llm')
    expect(answer.figures).toEqual({ count: 1, amountVnd: 3_200_000 })
    expect(JSON.stringify(answer)).not.toMatch(/thao-dien|binh-thanh|Thảo Điền|Bình Thạnh/)
  })
})
