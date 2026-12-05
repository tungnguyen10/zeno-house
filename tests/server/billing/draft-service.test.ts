import { vi } from 'vitest'
import { buildPeriod } from '../../__fixtures__/billing/period'

const listByPeriod = vi.fn()
const listInvoicesByPeriod = vi.fn()
const findPeriodById = vi.fn()
const loadSnapshot = vi.fn()
const applyDueAmendments = vi.fn()
let meterReadingCall = 0

vi.mock('../../../server/repositories/billing/periods', () => ({
  BillingPeriodRepository: {
    findById: findPeriodById,
  },
}))

vi.mock('../../../server/repositories/billing/invoices', () => ({
  InvoiceRepository: {
    listByPeriod: listInvoicesByPeriod,
  },
}))

vi.mock('../../../server/repositories/billing/utility-usages', () => ({
  BillingUtilityUsageRepository: {
    listByPeriod,
  },
}))
vi.mock('../../../server/repositories/billing/snapshot', () => ({
  BillingSnapshotRepository: { load: loadSnapshot },
}))
vi.mock('../../../server/services/contract-amendments', () => ({
  ContractAmendmentService: { applyDue: applyDueAmendments },
}))

vi.mock('#supabase/server', () => ({
  serverSupabaseClient: vi.fn(async () => createSupabaseMock()),
  serverSupabaseServiceRole: vi.fn(() => createSupabaseMock()),
}))

function createQuery(table: string) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    single: vi.fn(async () => ({ data: resolveTable(table), error: null })),
    then(resolve: (value: unknown) => void, reject: (reason: unknown) => void) {
      return Promise.resolve({ data: resolveTable(table), error: null }).then(resolve, reject)
    },
  }
}

function resolveTable(table: string) {
  if (table === 'buildings') {
    return {
      id: 'building-1',
      name: 'Building',
      electricity_pricing_type: 'per_kwh',
      default_electricity_rate: 4_000,
      water_pricing_type: 'per_m3',
      default_water_rate: 15_000,
    }
  }
  if (table === 'contracts') {
    return [{
      id: 'contract-1',
      building_id: 'building-1',
      room_id: 'room-1',
      tenant_id: 'tenant-1',
      start_date: '2026-05-16',
      end_date: null,
      monthly_rent: 3_100_000,
      occupant_count: 2,
      discount_amount: 100_000,
      surcharge_amount: 0,
      payment_due_day: 5,
      status: 'active',
    }]
  }
  if (table === 'contract_services' || table === 'contract_occupants') return []
  if (table === 'meter_readings') {
    meterReadingCall += 1
    if (meterReadingCall === 1) {
      return [
        { id: 'current-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 125 },
        { id: 'current-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 18 },
      ]
    }
    if (meterReadingCall === 2) {
      return [
        { id: 'previous-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 100 },
        { id: 'previous-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 10 },
      ]
    }
    return []
  }
  if (table === 'rooms') return [{ id: 'room-1', room_number: '101' }]
  if (table === 'tenants') return [{ id: 'tenant-1', full_name: 'Tenant One' }]
  return []
}

function createSupabaseMock() {
  return {
    from: vi.fn((table: string) => createQuery(table)),
  }
}

describe('BillingDraftService.calculateDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    meterReadingCall = 0
    findPeriodById.mockResolvedValue(buildPeriod({ id: 'period-1', buildingId: 'building-1', periodYear: 2026, periodMonth: 5 }))
    listByPeriod.mockResolvedValue([])
    listInvoicesByPeriod.mockResolvedValue([])
    applyDueAmendments.mockResolvedValue([])
    loadSnapshot.mockResolvedValue({
      building: resolveTable('buildings'),
      contracts: resolveTable('contracts'),
      services: [],
      occupants: [],
      readings: [
        { id: 'current-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 125 },
        { id: 'current-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 18 },
        { id: 'previous-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 100 },
        { id: 'previous-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 10 },
      ],
      overrides: [],
      incidentalCharges: [],
      invoices: [],
      rooms: resolveTable('rooms'),
      tenants: resolveTable('tenants'),
    })
  })

  it('applies due contract amendments before loading billing inputs', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')

    await BillingDraftService.calculateDraft(
      {} as never,
      { id: 'user-1', app_metadata: { role: 'admin' } } as never,
      'period-1',
    )

    expect(applyDueAmendments).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'building-1')
    expect(applyDueAmendments.mock.invocationCallOrder[0]).toBeLessThan(loadSnapshot.mock.invocationCallOrder[0]!)
  })

  it('reloads a caller snapshot unless amendments were already applied before it was loaded', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')
    const period = buildPeriod({ id: 'period-1', buildingId: 'building-1', periodYear: 2026, periodMonth: 5 })
    const snapshot = await loadSnapshot()
    loadSnapshot.mockClear()

    await BillingDraftService.calculateDraft(
      {} as never,
      { id: 'user-1', app_metadata: { role: 'admin' } } as never,
      'period-1',
      { period, snapshot },
    )

    expect(applyDueAmendments).toHaveBeenCalledTimes(1)
    expect(loadSnapshot).toHaveBeenCalledWith(expect.anything(), 'period-1')
  })

  it('calculates production draft rows with prorated rent, utilities, and discount', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')

    const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')

    expect(result.drafts).toHaveLength(1)
    const [draft] = result.drafts
    expect(draft?.subtotalAmount).toBe(1_820_000)
    expect(draft?.discountAmount).toBe(100_000)
    expect(draft?.totalAmount).toBe(1_720_000)
    expect(draft?.lines.find(line => line.chargeType === 'rent')).toMatchObject({
      amount: 1_600_000,
      metadata: { billable_days: 16, period_days: 31 },
    })
    expect(draft?.lines.find(line => line.chargeType === 'electricity')).toMatchObject({
      quantity: 25,
      amount: 100_000,
    })
    expect(draft?.lines.find(line => line.chargeType === 'water')).toMatchObject({
      quantity: 8,
      amount: 120_000,
    })
  })

  it('prorates electricity and water per_person charges by contract start date', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')

    loadSnapshot.mockResolvedValueOnce({
      building: {
        id: 'building-1',
        name: 'Building',
        electricity_pricing_type: 'per_person',
        default_electricity_rate: 50_000,
        water_pricing_type: 'per_person',
        default_water_rate: 40_000,
      },
      contracts: [{
        id: 'contract-1',
        building_id: 'building-1',
        room_id: 'room-1',
        tenant_id: 'tenant-1',
        start_date: '2026-05-16', // 16 billable days in May (31-day month)
        end_date: null,
        monthly_rent: 3_100_000,
        occupant_count: 2,
        discount_amount: 0,
        surcharge_amount: 0,
        payment_due_day: 5,
        status: 'active',
      }],
      services: [],
      occupants: [],   // fallback to contract.occupant_count = 2
      readings: [],
      overrides: [],
      incidentalCharges: [],
      invoices: [],
      rooms: [{ id: 'room-1', room_number: '101' }],
      tenants: [{ id: 'tenant-1', full_name: 'Tenant One' }],
    })

    const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')

    const [draft] = result.drafts
    // 16 billable days out of 31 — both charges are prorated
    expect(draft?.lines.find(line => line.chargeType === 'electricity')).toMatchObject({
      quantity: 2,
      unitPrice: 50_000,
      amount: 52_000, // roundUpToThousand(Math.round(2 * 50_000 * 16 / 31))
      metadata: { pricing_type: 'per_person', billable_days: 16, period_days: 31 },
    })
    expect(draft?.lines.find(line => line.chargeType === 'water')).toMatchObject({
      quantity: 2,
      unitPrice: 40_000,
      amount: 42_000, // roundUpToThousand(Math.round(2 * 40_000 * 16 / 31))
      metadata: { pricing_type: 'per_person', billable_days: 16, period_days: 31 },
    })
  })

  it('adds incidental charges once in their period without prorating or merging them into contract surcharge', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')

    loadSnapshot.mockResolvedValueOnce({
      building: resolveTable('buildings'),
      contracts: [{
        ...resolveTable('contracts')[0],
        surcharge_amount: 50_000,
      }],
      services: [],
      occupants: [],
      readings: [
        { id: 'current-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 125 },
        { id: 'current-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 18 },
        { id: 'previous-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 100 },
        { id: 'previous-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 10 },
      ],
      overrides: [],
      incidentalCharges: [{
        id: 'charge-1',
        billingPeriodId: 'period-1',
        contractId: 'contract-1',
        roomId: 'room-1',
        label: 'Thay khóa cửa',
        amount: 150_000,
        note: 'Theo biên bản bàn giao',
        operationId: 'operation-1',
        createdBy: 'user-1',
        createdAt: '2026-05-20T00:00:00.000Z',
        updatedAt: '2026-05-20T00:00:00.000Z',
      }, {
        id: 'charge-2', billingPeriodId: 'period-1', contractId: 'contract-1', roomId: 'room-1',
        label: 'Làm lại thẻ xe', amount: 25_000, note: null, operationId: 'operation-2',
        createdBy: 'user-1', createdAt: '2026-05-21T00:00:00.000Z', updatedAt: '2026-05-21T00:00:00.000Z',
      }, {
        id: 'charge-other', billingPeriodId: 'period-1', contractId: 'contract-other', roomId: 'room-other',
        label: 'Không thuộc phòng này', amount: 999_000, note: null, operationId: 'operation-other',
        createdBy: 'user-1', createdAt: '2026-05-21T00:00:00.000Z', updatedAt: '2026-05-21T00:00:00.000Z',
      }],
      invoices: [],
      rooms: resolveTable('rooms'),
      tenants: resolveTable('tenants'),
    })

    const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')
    const [draft] = result.drafts

    expect(draft?.lines.find(line => line.chargeType === 'incidental')).toMatchObject({
      label: 'Thay khóa cửa',
      sourceType: 'billing_incidental_charge',
      sourceId: 'charge-1',
      quantity: 1,
      unitPrice: 150_000,
      amount: 150_000,
      metadata: {
        billing_period_id: 'period-1',
        contract_id: 'contract-1',
        room_id: 'room-1',
        note: 'Theo biên bản bàn giao',
      },
    })
    expect(draft?.lines.filter(line => line.chargeType === 'incidental')).toHaveLength(2)
    expect(draft?.subtotalAmount).toBe(1_995_000)
    expect(draft?.surchargeAmount).toBe(50_000)
    expect(draft?.totalAmount).toBe(1_945_000)
  })
  it('uses the new occupant contract handover instead of the preceding occupant monthly baseline', async () => {
    const snapshot = await loadSnapshot()
    snapshot.readings.push({ id: 'own-handover', contract_id: 'contract-1', room_id: 'room-1', meter_type: 'electricity', reading_type: 'handover_in', period_year: 2026, period_month: 5, reading_value: 120 })
    snapshot.readings.push({ id: 'other-handover', contract_id: 'contract-old', room_id: 'room-1', meter_type: 'electricity', reading_type: 'handover_in', period_year: 2026, period_month: 5, reading_value: 110 })
    loadSnapshot.mockResolvedValueOnce(snapshot)
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')
    const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')
    expect(result.drafts[0]?.lines.find(line => line.chargeType === 'electricity')).toMatchObject({ quantity: 5, metadata: { previous_reading_id: 'own-handover' } })
  })

  it('tags meter-scoped blockers with meta.meter_type (P04-3)', async () => {
    const { BillingDraftService } = await import('../../../server/services/billing/drafts')
    const base = await loadSnapshot()
    loadSnapshot.mockResolvedValueOnce({
      ...base,
      readings: [
        { id: 'current-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 5, reading_value: 90 },
        { id: 'previous-electricity', room_id: 'room-1', meter_type: 'electricity', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 100 },
        { id: 'previous-water', room_id: 'room-1', meter_type: 'water', reading_type: 'monthly', period_year: 2026, period_month: 4, reading_value: 10 },
      ],
    })
    const result = await BillingDraftService.calculateDraft({} as never, { id: 'user-1', app_metadata: { role: 'admin' } } as never, 'period-1')
    expect(result.drafts[0]!.blockers).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'negative_consumption', meta: expect.objectContaining({ meter_type: 'electricity', room_id: 'room-1' }) }),
      expect.objectContaining({ code: 'missing_current_reading', meta: expect.objectContaining({ meter_type: 'water', room_id: 'room-1' }) }),
    ]))
  })

  describe('same-month multi-contract utility split (period 2026-07)', () => {
    const admin = { id: 'user-1', app_metadata: { role: 'admin' } } as never

    const contractRow = (id: string, startDate: string, endDate: string | null) => ({
      ...resolveTable('contracts')[0],
      id,
      room_id: 'R',
      tenant_id: `tenant-${id}`,
      start_date: startDate,
      end_date: endDate,
      occupant_count: 1,
      discount_amount: 0,
    })
    const reading = (id: string, type: 'monthly' | 'handover_in', month: number, value: number, contractId?: string) => ({
      id, room_id: 'R', meter_type: 'electricity', reading_type: type,
      period_year: 2026, period_month: month, reading_value: value,
      ...(contractId ? { contract_id: contractId } : {}),
    })
    const checkoutRow = (contractId: string, returnDate: string, kwh: number, financialMode = 'standard') => ({
      id: `checkout-${contractId}`,
      contract_id: contractId,
      status: 'returned',
      financial_mode: financialMode,
      actual_return_date: returnDate,
      final_bill_issued: false,
      settlement_confirmed: false,
      charges: [{ chargeType: 'electricity', label: 'Tiền điện', quantity: kwh, unitPrice: 3_000, amount: kwh * 3_000, metadata: {} }],
    })
    const calculate = async (snapshot: Record<string, unknown>) => {
      findPeriodById.mockResolvedValueOnce(buildPeriod({ id: 'period-1', buildingId: 'building-1', periodYear: 2026, periodMonth: 7 }))
      loadSnapshot.mockResolvedValueOnce({
        building: { ...resolveTable('buildings'), default_electricity_rate: 3_000 },
        services: [],
        occupants: [],
        overrides: [],
        incidentalCharges: [],
        invoices: [],
        checkouts: [],
        rooms: [{ id: 'R', room_number: 'R' }],
        tenants: [],
        ...snapshot,
      })
      const { BillingDraftService } = await import('../../../server/services/billing/drafts')
      return BillingDraftService.calculateDraft({} as never, admin, 'period-1')
    }
    const electricityOf = (draft: { lines: Array<{ chargeType: string }> } | undefined) =>
      draft?.lines.filter(line => line.chargeType === 'electricity')

    const baseReadings = [reading('prev', 'monthly', 6, 1_200), reading('cur', 'monthly', 7, 1_400)]

    it('bills the successor only its own segment after a returned predecessor', async () => {
      const result = await calculate({
        contracts: [contractRow('A', '2026-06-01', '2026-07-15'), contractRow('B', '2026-07-16', null)],
        readings: [...baseReadings, reading('b-in', 'handover_in', 7, 1_280, 'B')],
        checkouts: [checkoutRow('A', '2026-07-15', 80)],
      })

      const draftA = result.drafts.find(draft => draft.contractId === 'A')
      const draftB = result.drafts.find(draft => draft.contractId === 'B')
      expect(result.drafts).toHaveLength(2)
      expect(draftA?.blockers.map(blocker => blocker.code)).toEqual(['checkout_required'])
      expect(electricityOf(draftA)).toMatchObject([{ quantity: 80, unitPrice: 3_000, amount: 240_000, sourceType: 'checkout' }])
      expect(electricityOf(draftB)).toMatchObject([{ quantity: 120, unitPrice: 3_000, amount: 360_000, metadata: { previous_reading_id: 'b-in', previous_reading_value: 1_280 } }])
    })

    it('three tenancies in one month split 1200 → 1250 → 1320 → 1400', async () => {
      const result = await calculate({
        contracts: [
          contractRow('A', '2026-06-01', '2026-07-10'),
          contractRow('B', '2026-07-11', '2026-07-20'),
          contractRow('C', '2026-07-21', null),
        ],
        readings: [...baseReadings, reading('b-in', 'handover_in', 7, 1_250, 'B'), reading('c-in', 'handover_in', 7, 1_320, 'C')],
        checkouts: [checkoutRow('A', '2026-07-10', 50), checkoutRow('B', '2026-07-20', 70)],
      })

      const byContract = (id: string) => result.drafts.find(draft => draft.contractId === id)
      expect(result.drafts).toHaveLength(3)
      expect(electricityOf(byContract('A'))).toMatchObject([{ quantity: 50, amount: 150_000 }])
      expect(electricityOf(byContract('B'))).toMatchObject([{ quantity: 70, amount: 210_000 }])
      expect(byContract('A')?.blockers.map(blocker => blocker.code)).toEqual(['checkout_required'])
      expect(byContract('B')?.blockers.map(blocker => blocker.code)).toEqual(['checkout_required'])
      expect(electricityOf(byContract('C'))).toMatchObject([{ quantity: 80, amount: 240_000, metadata: { previous_reading_id: 'c-in', previous_reading_value: 1_320 } }])
    })

    it('a room override applies to the active tenancy only', async () => {
      const result = await calculate({
        contracts: [contractRow('A', '2026-06-01', '2026-07-15'), contractRow('B', '2026-07-16', null)],
        readings: [...baseReadings, reading('b-in', 'handover_in', 7, 1_280, 'B')],
        checkouts: [checkoutRow('A', '2026-07-15', 80)],
        overrides: [{
          id: 'override-1', roomId: 'R', meterType: 'electricity', billableUsage: 100, reason: 'Meter replaced',
          previousReadingId: null, previousReadingValue: null, currentReadingId: null, currentReadingValue: null,
          oldMeterFinalValue: null, newMeterStartValue: null,
        }],
      })

      const draftA = result.drafts.find(draft => draft.contractId === 'A')
      const draftB = result.drafts.find(draft => draft.contractId === 'B')
      expect(electricityOf(draftA)).toMatchObject([{ quantity: 80, amount: 240_000, sourceType: 'checkout' }])
      expect(draftA?.totalAmount).toBe(240_000)
      expect(electricityOf(draftB)).toMatchObject([{ quantity: 100, amount: 300_000, sourceType: 'override', sourceId: 'override-1' }])
    })

    it('legacy checkout contracts are not billed from meters', async () => {
      const result = await calculate({
        contracts: [contractRow('A', '2026-06-01', '2026-07-15'), contractRow('B', '2026-07-16', null)],
        readings: [...baseReadings, reading('b-in', 'handover_in', 7, 1_280, 'B')],
        checkouts: [checkoutRow('A', '2026-07-15', 80, 'legacy')],
      })

      expect(result.drafts.map(draft => draft.contractId)).toEqual(['B'])
      expect(electricityOf(result.drafts[0])).toMatchObject([{ quantity: 120, amount: 360_000 }])
    })
  })
})
