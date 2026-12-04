import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findContractsByIds: vi.fn(),
  scope: vi.fn(),
  listShortfalls: vi.fn(),
  reconcile: vi.fn(),
}))
vi.mock('../../../server/repositories/contracts/deposit-reconciliation', () => ({
  DepositReconciliationRepository: {
    listShortfalls: mocks.listShortfalls,
    reconcile: mocks.reconcile,
    findContractsByIds: mocks.findContractsByIds,
  },
}))
vi.mock('../../../server/utils/scope', () => ({
  assertBuildingScope: mocks.scope,
  getVisibleBuildingIds: vi.fn(async () => null),
}))

const event = {} as never
const owner = { id: 'owner-1', app_metadata: { role: 'owner' } } as never
const manager = { id: 'manager-1', app_metadata: { role: 'manager' } } as never
const tenant = { id: 'tenant-1', app_metadata: { role: 'tenant' } } as never

const item = { contract_id: 'contract-1', amount: 1_000_000, paid_at: '2026-01-15' }

describe('DepositReconciliationService.list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listShortfalls.mockResolvedValue([])
  })

  afterEach(() => vi.stubGlobal('can', () => true))

  it('rejects a user without contracts.read', async () => {
    vi.stubGlobal('can', () => false)
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await expect(DepositReconciliationService.list(event, tenant)).rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.listShortfalls).not.toHaveBeenCalled()
  })

  it('scopes an explicit building_id for read before listing', async () => {
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await DepositReconciliationService.list(event, owner, 'building-1')
    expect(mocks.scope).toHaveBeenCalledWith(event, owner, 'building-1', 'read')
    expect(mocks.listShortfalls).toHaveBeenCalledWith(event, null, 'building-1')
  })

  it('delegates to the repository with the visible building scope when no building_id is given', async () => {
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await DepositReconciliationService.list(event, owner)
    expect(mocks.scope).not.toHaveBeenCalled()
    expect(mocks.listShortfalls).toHaveBeenCalledWith(event, null, undefined)
  })
})

describe('DepositReconciliationService.submit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findContractsByIds.mockResolvedValue(new Map([['contract-1', { buildingId: 'building-1', status: 'active' }]]))
    mocks.reconcile.mockResolvedValue({ replayed: false, created: [] })
  })

  afterEach(() => vi.stubGlobal('can', () => true))

  it('rejects a user without contracts.update before loading any contract', async () => {
    vi.stubGlobal('can', () => false)
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await expect(DepositReconciliationService.submit(event, manager, { operation_id: 'op-1', items: [item] }))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.findContractsByIds).not.toHaveBeenCalled()
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })

  it('throws not found when a contract in the batch does not exist', async () => {
    mocks.findContractsByIds.mockResolvedValueOnce(new Map())
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await expect(DepositReconciliationService.submit(event, owner, { operation_id: 'op-1', items: [item] }))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })

  it('rejects a batch touching a building outside the user scope before calling the RPC', async () => {
    mocks.scope.mockRejectedValueOnce(Object.assign(new Error('out of scope'), { statusCode: 403 }))
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await expect(DepositReconciliationService.submit(event, manager, { operation_id: 'op-1', items: [item] }))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })

  it('loads every contract in a single batched lookup (not one call per item)', async () => {
    const items = [
      { contract_id: 'contract-1', amount: 1_000_000, paid_at: '2026-01-15' },
      { contract_id: 'contract-2', amount: 2_000_000, paid_at: '2026-01-15' },
      { contract_id: 'contract-3', amount: 3_000_000, paid_at: '2026-01-15' },
    ]
    mocks.findContractsByIds.mockResolvedValueOnce(new Map([
      ['contract-1', { buildingId: 'building-1', status: 'active' }],
      ['contract-2', { buildingId: 'building-2', status: 'active' }],
      ['contract-3', { buildingId: 'building-1', status: 'active' }],
    ]))
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await DepositReconciliationService.submit(event, owner, { operation_id: 'op-1', items })
    expect(mocks.findContractsByIds).toHaveBeenCalledExactlyOnceWith(event, ['contract-1', 'contract-2', 'contract-3'])
  })

  it('scopes every distinct building exactly once before calling the RPC', async () => {
    mocks.findContractsByIds.mockResolvedValueOnce(new Map([
      ['contract-1', { buildingId: 'building-1', status: 'active' }],
      ['contract-2', { buildingId: 'building-2', status: 'active' }],
      ['contract-3', { buildingId: 'building-1', status: 'active' }],
    ]))
    const items = [
      { contract_id: 'contract-1', amount: 1_000_000, paid_at: '2026-01-15' },
      { contract_id: 'contract-2', amount: 2_000_000, paid_at: '2026-01-15' },
      { contract_id: 'contract-3', amount: 3_000_000, paid_at: '2026-01-15' },
    ]
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    await DepositReconciliationService.submit(event, owner, { operation_id: 'op-1', items })
    expect(mocks.scope).toHaveBeenCalledTimes(2)
    expect(mocks.scope).toHaveBeenCalledWith(event, owner, 'building-1', 'write')
    expect(mocks.scope).toHaveBeenCalledWith(event, owner, 'building-2', 'write')
    expect(mocks.reconcile).toHaveBeenCalledWith(event, 'owner-1', { operation_id: 'op-1', items })
  })

  it('passes the actor id and validated input through to the repository RPC call', async () => {
    const input = { operation_id: 'op-1', items: [item], note: 'Đối soát tháng 1' }
    const { DepositReconciliationService } = await import('../../../server/services/contracts/deposit-reconciliation')
    const result = await DepositReconciliationService.submit(event, owner, input)
    expect(mocks.reconcile).toHaveBeenCalledWith(event, 'owner-1', input)
    expect(result).toEqual({ replayed: false, created: [] })
  })
})
