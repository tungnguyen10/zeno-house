import { beforeEach, describe, expect, it, vi } from 'vitest'

interface TableQueryStub {
  select: (columns: string, opts?: unknown) => TableQueryStub
  in: (column: string, values: unknown[]) => TableQueryStub
  eq: (column: string, value: unknown) => TableQueryStub
  is: (column: string, value: unknown) => TableQueryStub
  order: (column: string, opts?: unknown) => TableQueryStub
  range: (from: number, to: number) => TableQueryStub
  then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => Promise<unknown>
}

function thenable(result: { data: unknown; error: unknown }): TableQueryStub {
  const stub: TableQueryStub = {
    select: () => stub,
    in: () => stub,
    eq: () => stub,
    is: () => stub,
    order: () => stub,
    // Single-page default: a plain `.range()` call just resolves the same full result, which
    // matches every existing fixture (well under the 1000-row page size).
    range: () => stub,
    then: resolve => Promise.resolve(resolve(result)),
  }
  return stub
}

const rpc = vi.hoisted(() => vi.fn())
const fromImpl = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc, from: fromImpl }) }))

const event = {} as never

const browseRow = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 'contract-1',
  contract_code: 'HD-001',
  building_id: 'building-1',
  building_name: 'Toà Nguyễn Trãi',
  room_number: '101',
  tenant_name: 'Nguyễn Văn A',
  start_date: '2025-01-01',
  status: 'active',
  deposit: 5_000_000,
  previous_contract_id: null,
  ...overrides,
})

/** Routes `.from(table)` calls to a per-table response map for a single `listShortfalls` run. */
function stubTables(responses: Record<string, { data: unknown; error?: unknown }>) {
  fromImpl.mockImplementation((table: string) => {
    const response = responses[table] ?? { data: [], error: null }
    return thenable({ data: response.data, error: response.error ?? null })
  })
}

describe('DepositReconciliationRepository.listShortfalls', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns a contract whose agreed deposit has no receipt yet', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow()] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-1', approved_amount: 5_000_000 }] },
      contract_payments: { data: [] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toEqual([
      expect.objectContaining({ contractId: 'contract-1', agreed: 5_000_000, received: 0, shortfall: 5_000_000 }),
    ])
  })

  it('computes the shortfall after a partial receipt', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow()] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-1', approved_amount: 5_000_000 }] },
      contract_payments: { data: [{ contract_id: 'contract-1', amount: 2_000_000 }] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toEqual([
      expect.objectContaining({ agreed: 5_000_000, received: 2_000_000, shortfall: 3_000_000 }),
    ])
  })

  it('is fully received (and excluded) via the predecessor chain (chain-aware received)', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow({ id: 'contract-2', previous_contract_id: 'contract-1' })] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-2', approved_amount: 5_000_000 }] },
      contracts: { data: [{ id: 'contract-1', previous_contract_id: null }] },
      contract_payments: { data: [{ contract_id: 'contract-1', amount: 5_000_000 }] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    // Fully received via the predecessor's receipt: no row (shortfall must be > 0 to list).
    expect(rows).toHaveLength(0)
  })

  it('counts a partial predecessor receipt toward the chain-aware shortfall', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow({ id: 'contract-2', previous_contract_id: 'contract-1' })] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-2', approved_amount: 5_000_000 }] },
      contracts: { data: [{ id: 'contract-1', previous_contract_id: null }] },
      contract_payments: { data: [{ contract_id: 'contract-1', amount: 2_000_000 }] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toEqual([
      expect.objectContaining({ contractId: 'contract-2', agreed: 5_000_000, received: 2_000_000, shortfall: 3_000_000 }),
    ])
  })

  it('does not list a contract with a deposit but no deposit source row (agreed = 0)', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow({ deposit: 4_000_000 })] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [] },
      contract_payments: { data: [] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toEqual([])
  })

  it('excludes a contract that already has a checkout settlement statement', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow(), browseRow({ id: 'contract-settled' })] },
      contract_checkouts: { data: [{ id: 'checkout-1', contract_id: 'contract-settled' }] },
      contract_checkout_statements: { data: [{ checkout_id: 'checkout-1' }] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-1', approved_amount: 5_000_000 }] },
      contract_payments: { data: [] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toHaveLength(1)
    expect(rows[0].contractId).toBe('contract-1')
  })

  it('excludes a contract that has fully received its deposit', async () => {
    stubTables({
      contract_browse_rows: { data: [browseRow()] },
      contract_checkouts: { data: [] },
      contract_checkout_sources: { data: [{ contract_id: 'contract-1', approved_amount: 5_000_000 }] },
      contract_payments: { data: [{ contract_id: 'contract-1', amount: 5_000_000 }] },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)
    expect(rows).toEqual([])
  })

  it('never queries a contract outside an empty visible-building scope', async () => {
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, [])
    expect(rows).toEqual([])
    expect(fromImpl).not.toHaveBeenCalled()
  })

  it('pages the base query with .range() past PostgREST max_rows (1000 + n rows -> 2 pages)', async () => {
    const totalRows = 1030
    const allRows = Array.from({ length: totalRows }, (_, i) => browseRow({ id: `contract-${i}`, contract_code: `HD-${i}` }))
    const rangeCalls: Array<[number, number]> = []
    const browseStub: TableQueryStub = {
      select: () => browseStub,
      in: () => browseStub,
      eq: () => browseStub,
      is: () => browseStub,
      order: () => browseStub,
      range: (from, to) => {
        rangeCalls.push([from, to])
        return thenable({ data: allRows.slice(from, to + 1), error: null })
      },
      then: resolve => Promise.resolve(resolve({ data: allRows, error: null })),
    }
    const sources = thenable({ data: allRows.map(r => ({ contract_id: r.id, approved_amount: 4_000_000 })), error: null })
    fromImpl.mockImplementation((table: string) => {
      if (table === 'contract_browse_rows') return browseStub
      return table === 'contract_checkout_sources' ? sources : thenable({ data: [], error: null })
    })

    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const rows = await DepositReconciliationRepository.listShortfalls(event, null)

    // One full 1000-row page, then a short 30-row page that confirms the end.
    expect(rangeCalls).toEqual([[0, 999], [1000, 1999]])
    expect(rows).toHaveLength(totalRows)
  })

  it('applies deterministic .order() before .range() for pagination to prevent skipped/duplicate rows across pages', async () => {
    const totalRows = 1030
    const allRows = Array.from({ length: totalRows }, (_, i) => browseRow({ id: `contract-${i}`, contract_code: `HD-${i}` }))
    const orderCalls: Array<[string, unknown]> = []
    const browseStub: TableQueryStub = {
      select: () => browseStub,
      in: () => browseStub,
      eq: () => browseStub,
      is: () => browseStub,
      order: (column, opts) => {
        orderCalls.push([column, opts])
        return browseStub
      },
      range: (from, to) => {
        return thenable({ data: allRows.slice(from, to + 1), error: null })
      },
      then: resolve => Promise.resolve(resolve({ data: allRows, error: null })),
    }
    fromImpl.mockImplementation((table: string) => (table === 'contract_browse_rows' ? browseStub : thenable({ data: [], error: null })))

    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    await DepositReconciliationRepository.listShortfalls(event, null)

    // .order('id', { ascending: true }) must be called to ensure deterministic pagination.
    expect(orderCalls).toContainEqual(['id', { ascending: true }])
  })

  it('chunks every subsequent .in() id-list query (250 ids -> 3 calls of 100/100/50)', async () => {
    const total = 250
    const rows = Array.from({ length: total }, (_, i) => browseRow({ id: `contract-${i}`, contract_code: `HD-${i}` }))
    const inCalls: unknown[][] = []
    const sourcesStub: TableQueryStub = {
      select: () => sourcesStub,
      in: (_column, values) => {
        inCalls.push(values)
        return sourcesStub
      },
      eq: () => sourcesStub,
      is: () => sourcesStub,
      order: () => sourcesStub,
      range: () => sourcesStub,
      then: resolve => Promise.resolve(resolve({ data: [], error: null })),
    }
    fromImpl.mockImplementation((table: string) => {
      if (table === 'contract_browse_rows') return thenable({ data: rows, error: null })
      if (table === 'contract_checkout_sources') return sourcesStub
      return thenable({ data: [], error: null })
    })

    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    await DepositReconciliationRepository.listShortfalls(event, null)

    expect(inCalls).toHaveLength(3)
    expect(inCalls[0]).toHaveLength(100)
    expect(inCalls[1]).toHaveLength(100)
    expect(inCalls[2]).toHaveLength(50)
  })
})

describe('DepositReconciliationRepository.findContractsByIds', () => {
  beforeEach(() => vi.clearAllMocks())

  it('chunks a large id list across multiple .in() calls and merges the results', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `contract-${i}`)
    const inCalls: unknown[][] = []
    const contractsStub: TableQueryStub = {
      select: () => contractsStub,
      in: (_column, values) => {
        inCalls.push(values)
        return thenable({
          data: values.map(id => ({ id, building_id: 'building-1', status: 'active' })),
          error: null,
        })
      },
      eq: () => contractsStub,
      is: () => contractsStub,
      order: () => contractsStub,
      range: () => contractsStub,
      then: resolve => Promise.resolve(resolve({ data: [], error: null })),
    }
    fromImpl.mockImplementation(() => contractsStub)
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const result = await DepositReconciliationRepository.findContractsByIds(event, ids)

    expect(inCalls).toHaveLength(3)
    expect(inCalls[0]).toHaveLength(100)
    expect(inCalls[1]).toHaveLength(100)
    expect(inCalls[2]).toHaveLength(50)
    expect(result.size).toBe(250)
    expect(result.get('contract-0')).toEqual({ buildingId: 'building-1', status: 'active' })
  })

  it('returns an empty map without querying when given no ids', async () => {
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const result = await DepositReconciliationRepository.findContractsByIds(event, [])
    expect(result.size).toBe(0)
    expect(fromImpl).not.toHaveBeenCalled()
  })
})

const RECONCILE_RPC = 'contract_deposit_reconcile'

describe('DepositReconciliationRepository.reconcile', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calls the RPC with the actor id and items in the order received (no re-sort)', async () => {
    rpc.mockResolvedValue({ data: { replayed: false, created: [] }, error: null })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const items = [
      { contract_id: 'contract-b', amount: 2_000_000, paid_at: '2026-01-15' },
      { contract_id: 'contract-a', amount: 1_000_000, paid_at: '2026-01-15' },
    ]
    await DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items, note: 'note' })
    expect(rpc).toHaveBeenCalledExactlyOnceWith(RECONCILE_RPC, {
      p_actor_id: 'actor-1',
      p_operation_id: 'op-1',
      p_items: items,
      p_note: 'note',
    })
  })

  it('maps the created rows to camelCase', async () => {
    rpc.mockResolvedValue({
      data: { replayed: true, created: [{ contract_id: 'contract-a', payment_id: 'payment-1', amount: 1_000_000 }] },
      error: null,
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const result = await DepositReconciliationRepository.reconcile(event, 'actor-1', {
      operation_id: 'op-1', items: [{ contract_id: 'contract-a', amount: 1_000_000, paid_at: '2026-01-15' }],
    })
    expect(result).toEqual({ replayed: true, created: [{ contractId: 'contract-a', paymentId: 'payment-1', amount: 1_000_000 }] })
  })

  it.each([
    ['DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL', 409, 'Số tiền vượt phần cọc còn thiếu (có thể vừa có người ghi nhận). Tải lại danh sách và thử lại.'],
    ['DEPOSIT_RECONCILE_CONTRACT_LOCKED', 409, 'Có hợp đồng đã quyết toán hoặc đã gia hạn, không thể đối soát cọc.'],
    ['CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED', 409, 'Có hợp đồng đã quyết toán hoặc đã gia hạn, không thể đối soát cọc.'],
    ['DEPOSIT_RECONCILE_CONFLICT', 409, 'Thao tác này đã được ghi với nội dung khác.'],
  ])('maps %s to status %i with the exact Vietnamese message', async (code, status, message) => {
    rpc.mockResolvedValue({ data: null, error: { message: code } })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const error = await DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items: [] }).catch(e => e)
    expect(error.statusCode).toBe(status)
    expect(error.data.error.message).toBe(message)
    expect(error.data.error.details.reason).toBe(code)
  })

  it('maps DEPOSIT_RECONCILE_ITEMS_INVALID to HTTP 400', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'DEPOSIT_RECONCILE_ITEMS_INVALID' } })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const error = await DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items: [] }).catch(e => e)
    expect(error.statusCode).toBe(400)
    expect(error.data.error.message).toBe('Danh sách đối soát không hợp lệ.')
    expect(error.data.error.details.reason).toBe('DEPOSIT_RECONCILE_ITEMS_INVALID')
  })

  it('maps DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND to HTTP 404', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND' } })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    const error = await DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items: [] }).catch(e => e)
    expect(error.statusCode).toBe(404)
  })

  it('fails with HTTP 503 DEPOSIT_RECONCILE_NOT_READY when the RPC is not deployed yet', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.contract_deposit_reconcile' },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    await expect(DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items: [] }))
      .rejects.toMatchObject({ statusCode: 503, data: { error: { code: 'DEPOSIT_RECONCILE_NOT_READY' } } })
  })

  it('also maps the 42883 undefined-function variant to HTTP 503', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: '42883', message: 'function public.contract_deposit_reconcile(...) does not exist' },
    })
    const { DepositReconciliationRepository } = await import('../../../server/repositories/contracts/deposit-reconciliation')
    await expect(DepositReconciliationRepository.reconcile(event, 'actor-1', { operation_id: 'op-1', items: [] }))
      .rejects.toMatchObject({ statusCode: 503 })
  })
})
