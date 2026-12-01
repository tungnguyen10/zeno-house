import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  housing: vi.fn(),
  listCrossPeriod: vi.fn(),
  listByTenantId: vi.fn(),
}))

vi.mock('../../../server/utils/scope', () => ({ resolveTenantId: mocks.resolveTenantId }))
vi.mock('../../../server/repositories/tenant-portal/housing', () => ({ TenantHousingRepository: { resolveActive: mocks.housing } }))
vi.mock('../../../server/repositories/invoices', () => ({
  CrossPeriodInvoiceRepository: { listCrossPeriod: mocks.listCrossPeriod, findCrossPeriodById: vi.fn() },
}))
vi.mock('../../../server/repositories/tenant-portal/requests', () => ({
  TenantSupportRequestRepository: { listByTenantId: mocks.listByTenantId },
}))
vi.mock('../../../server/repositories/building-invoice-profiles', () => ({
  BuildingInvoiceProfileRepository: { findInvoiceSnapshotsByIds: async () => new Map() },
}))
vi.mock('../../../server/services/billing/invoice-profile-display', () => ({
  InvoiceProfileDisplayService: { resolveMany: async () => new Map() },
}))

const actor = { id: 'auth-roommate', app_metadata: { role: 'tenant' } } as never
const event = { context: {} } as never
const today = '2026-11-27'
const page = { page: 1, page_size: 20 }

async function invoices() {
  return (await import('../../../server/services/tenant-portal/invoices')).TenantInvoiceService
}

async function requests() {
  return (await import('../../../server/services/tenant-portal/requests')).TenantSupportRequestService
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveTenantId.mockResolvedValue('tenant-roommate')
  mocks.housing.mockResolvedValue({ assignmentRole: 'roommate', contractId: 'shared-contract' })
  mocks.listCrossPeriod.mockResolvedValue({ items: [], total: 0 })
  mocks.listByTenantId.mockResolvedValue({ rows: [], total: 0 })
})

describe('roommate invoice list scope', () => {
  it('keeps the shared-contract scope identical for unscoped, outstanding and history lists', async () => {
    const service = await invoices()
    await service.list(event, actor, page, today)
    await service.list(event, actor, { ...page, scope: 'outstanding' }, today)
    await service.list(event, actor, { ...page, scope: 'history' }, today)

    const calls = mocks.listCrossPeriod.mock.calls
    expect(calls).toHaveLength(3)
    const unscoped = calls[0]![2]
    expect(unscoped).toEqual({ contractId: 'shared-contract' })
    for (const call of calls) {
      expect(call[2]).toEqual(unscoped)
      expect(call[2]).not.toHaveProperty('tenantId')
    }
  })

  it('applies the status filter on top of the scope without widening it', async () => {
    const service = await invoices()
    await service.list(event, actor, { ...page, scope: 'outstanding' }, today)
    await service.list(event, actor, { ...page, scope: 'history' }, today)
    await service.list(event, actor, page, today)

    expect(mocks.listCrossPeriod.mock.calls.map(call => call[1].status)).toEqual([
      ['issued', 'partial', 'overdue'],
      ['paid', 'void'],
      [],
    ])
    expect(mocks.listCrossPeriod.mock.calls.every(call => !('scope' in call[1]))).toBe(true)
  })

  it('scopes a primary tenant by their own tenant id for the same filters', async () => {
    mocks.housing.mockResolvedValue({ assignmentRole: 'primary', contractId: 'shared-contract' })
    mocks.resolveTenantId.mockResolvedValue('tenant-primary')
    const service = await invoices()
    await service.list(event, actor, { ...page, scope: 'outstanding' }, today)
    expect(mocks.listCrossPeriod.mock.calls[0]![2]).toEqual({ tenantId: 'tenant-primary' })
  })
})

describe('roommate support request list', () => {
  it('always lists with the resolved tenant id for the open filter', async () => {
    const service = await requests()
    await service.list(event, actor, { status: 'open' })
    await service.list(event, actor, { status: 'open', page: 2, limit: 5 })
    await service.list(event, actor, {})

    expect(mocks.listByTenantId).toHaveBeenCalledTimes(3)
    for (const call of mocks.listByTenantId.mock.calls) expect(call[1]).toBe('tenant-roommate')
    expect(mocks.listByTenantId.mock.calls[0]![2]).toMatchObject({ status: 'open' })
  })

  it('rejects a caller-supplied tenant id before reading any tenant', async () => {
    const service = await requests()
    await expect(service.list(event, actor, { status: 'open', tenant_id: 'tenant-primary' }))
      .rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.listByTenantId).not.toHaveBeenCalled()
  })
})
