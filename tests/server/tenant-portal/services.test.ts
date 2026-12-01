import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  findProfile: vi.fn(),
  updateProfile: vi.fn(),
  resolveHousing: vi.fn(),
  loadManagementContact: vi.fn(),
  listInvoices: vi.fn(),
  findInvoiceDetail: vi.fn(),
  findInvoiceSnapshotsByIds: vi.fn(),
  resolveInvoiceProfiles: vi.fn(),
  auditAppend: vi.fn(),
  findDomainContract: vi.fn(),
  findIdentityMatches: vi.fn(),
  listTenantAmendments: vi.fn(),
}))

vi.mock('../../../server/utils/scope', () => ({ resolveTenantId: mocks.resolveTenantId }))
vi.mock('../../../server/repositories/tenant-portal/profile', () => ({
  TenantProfileRepository: {
    findByTenantId: mocks.findProfile,
    updateByTenantId: mocks.updateProfile,
  },
}))
vi.mock('../../../server/repositories/tenant-portal/housing', () => ({
  TenantHousingRepository: { resolveActive: mocks.resolveHousing, loadManagementContact: mocks.loadManagementContact },
}))
vi.mock('../../../server/repositories/tenant-portal/invoices', () => ({
  TenantInvoiceRepository: {
    list: mocks.listInvoices,
    findDetail: mocks.findInvoiceDetail,
  },
}))
vi.mock('../../../server/repositories/building-invoice-profiles', () => ({
  BuildingInvoiceProfileRepository: {
    findInvoiceSnapshotsByIds: mocks.findInvoiceSnapshotsByIds,
  },
}))
vi.mock('../../../server/services/billing/invoice-profile-display', () => ({
  InvoiceProfileDisplayService: {
    resolveMany: mocks.resolveInvoiceProfiles,
  },
}))
vi.mock('../../../server/services/audit', () => ({ AuditService: { append: mocks.auditAppend } }))
vi.mock('../../../server/repositories/contracts', () => ({ ContractRepository: { findActiveByTenantId: mocks.findDomainContract } }))
vi.mock('../../../server/repositories/tenants', () => ({
  TenantRepository: { findIdentityMatches: mocks.findIdentityMatches },
}))
vi.mock('../../../server/repositories/contract-amendments', () => ({
  ContractAmendmentRepository: { listTenantVisible: mocks.listTenantAmendments },
}))

const limitMocks = vi.hoisted(() => ({ peek: vi.fn(), record: vi.fn() }))
vi.mock('../../../server/repositories/tenants/identity-conflict-limit', () => ({ TenantIdentityConflictLimitRepository: limitMocks }))
vi.stubGlobal('useRuntimeConfig', () => ({}))
vi.stubGlobal('setResponseHeader', vi.fn())

const tenantUser = { id: 'auth-tenant', app_metadata: { role: 'tenant' } } as never
const internalUser = { id: 'auth-admin', app_metadata: { role: 'admin' } } as never

describe('tenant portal services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    limitMocks.peek.mockResolvedValue({ allowed: true, retryAfterSeconds: 1 })
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.findProfile.mockResolvedValue({ id: 'tenant-1' })
    mocks.updateProfile.mockResolvedValue({ id: 'tenant-1', phone: '0902000000' })
    mocks.resolveHousing.mockResolvedValue(null)
    mocks.loadManagementContact.mockResolvedValue(null)
    mocks.findDomainContract.mockResolvedValue({ buildingId: 'building-1' })
    mocks.findIdentityMatches.mockResolvedValue([])
    mocks.listTenantAmendments.mockResolvedValue([{ id: 'amendment-1', status: 'scheduled' }])
    mocks.listInvoices.mockResolvedValue({ items: [], total: 0 })
    mocks.findInvoiceDetail.mockResolvedValue(null)
    mocks.findInvoiceSnapshotsByIds.mockResolvedValue(new Map())
    mocks.resolveInvoiceProfiles.mockResolvedValue(new Map())
  })

  it('always resolves self scope and cannot be redirected by an injected tenant id', async () => {
    const { TenantProfileService } = await import('../../../server/services/tenant-portal/profile')

    await (TenantProfileService.get as (...args: unknown[]) => Promise<unknown>)({} as never, tenantUser, 'tenant-2')
    await expect(TenantProfileService.update({} as never, tenantUser, {
      phone: '0902000000', status: 'archived', tenant_id: 'tenant-2',
    } as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.updateProfile).not.toHaveBeenCalled()
    await TenantProfileService.update({} as never, tenantUser, { phone: '0902000000' })

    expect(mocks.resolveTenantId).toHaveBeenCalledTimes(3)
    expect(mocks.findProfile).toHaveBeenCalledWith(expect.anything(), 'tenant-1')
    expect(mocks.updateProfile).toHaveBeenCalledWith(expect.anything(), 'tenant-1', { phone: '0902000000' })
    expect(mocks.auditAppend).toHaveBeenCalledWith(expect.anything(), tenantUser, expect.objectContaining({
      action: 'tenant.profile_updated', entity_type: 'tenant', entity_id: 'tenant-1',
      building_id: 'building-1',
      before_data: { id: 'tenant-1' }, after_data: { id: 'tenant-1', phone: '0902000000' },
    }))
  })

  it.each(['phone'] as const)('rejects duplicate portal %s without field details or identity', async (field) => {
    mocks.findIdentityMatches.mockResolvedValue([{ tenantId: 'tenant-2', field, value: '0903000000' }])
    const { TenantProfileService } = await import('../../../server/services/tenant-portal/profile')
    const error = await TenantProfileService.update({} as never, tenantUser, { phone: '0903000000' }).catch(e => e)
    expect(error).toMatchObject({ statusCode: 409, data: { error: { code: 'TENANT_IDENTITY_CONFLICT' } } })
    expect(error.data.error.details).toBeUndefined()
    expect(mocks.updateProfile).not.toHaveBeenCalled()
    expect(mocks.auditAppend).toHaveBeenCalledWith(expect.anything(), tenantUser, expect.objectContaining({ action: 'tenant.identity_conflict' }))
  })

  it('redacts sensitive identity fields in the profile audit', async () => {
    mocks.updateProfile.mockResolvedValue({ id: 'tenant-1', idNumber: '012345678901' })
    const { TenantProfileService } = await import('../../../server/services/tenant-portal/profile')
    await TenantProfileService.update({} as never, tenantUser, { occupation: 'Fixture' })
    expect(JSON.stringify(mocks.auditAppend.mock.calls[0]![2])).not.toContain('012345678901')
    expect(mocks.auditAppend.mock.calls[0]![2].after_data.idNumber).toBe('•••• 8901')
  })

  it('maps a portal update race to a generic conflict', async () => {
    const { TenantIdentityUniqueViolation } = await import('../../../server/repositories/tenants/identity-errors')
    mocks.updateProfile.mockRejectedValueOnce(new TenantIdentityUniqueViolation('phone'))
    const { TenantProfileService } = await import('../../../server/services/tenant-portal/profile')
    const error = await TenantProfileService.update({} as never, tenantUser, { phone: '0903000000' }).catch(e => e)
    expect(error).toMatchObject({ statusCode: 409, data: { error: { code: 'TENANT_IDENTITY_CONFLICT' } } })
    expect(error.data.error.details).toBeUndefined()
    expect(mocks.findIdentityMatches).toHaveBeenCalledTimes(2)
    expect(limitMocks.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ units: 1 }))
  })

  it('rechecks tenant capabilities and rejects internal roles', async () => {
    const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')
    await expect(TenantContractService.get({} as never, internalUser)).rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.resolveTenantId).not.toHaveBeenCalled()
  })

  it('returns the resolved tenant active contract summary', async () => {
    const contract = {
      id: 'contract-1',
      contractCode: 'C-001',
      roomNumber: 'A101',
      buildingName: 'Zeno One',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 5_000_000,
      deposit: 10_000_000,
      status: 'active',
    }
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-1', buildingId: 'building-1', primaryTenantId: 'tenant-1',
      assignmentRole: 'primary', primaryTenantName: 'Tenant', contract,
    })
    const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')

    const result = await TenantContractService.get({} as never, tenantUser, '2026-07-16')

    expect(mocks.resolveTenantId).toHaveBeenCalledWith(expect.anything(), tenantUser)
    expect(mocks.resolveHousing).toHaveBeenCalledWith(expect.anything(), 'tenant-1', '2026-07-16')
    expect(result).toEqual({ ...contract, managementContact: null })
  })

  it('adds the building management contact only for the contract display (D7)', async () => {
    const contract = { id: 'contract-1', roomNumber: 'A101', buildingName: 'Zeno One', managementContact: null }
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-1', buildingId: 'building-1', primaryTenantId: 'tenant-1',
      assignmentRole: 'primary', primaryTenantName: 'Tenant', contract,
    })
    mocks.loadManagementContact.mockResolvedValue({ phone: '0901234567', zalo: null })
    const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')

    const result = await TenantContractService.get({} as never, tenantUser, '2026-07-16')

    expect(mocks.loadManagementContact).toHaveBeenCalledWith(expect.anything(), 'building-1')
    expect(result?.managementContact).toEqual({ phone: '0901234567', zalo: null })
  })

  it('does not look up a contact when the tenant has no active housing (D7)', async () => {
    mocks.resolveHousing.mockResolvedValue(null)
    const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')

    await expect(TenantContractService.get({} as never, tenantUser, '2026-07-16')).resolves.toBeNull()
    expect(mocks.loadManagementContact).not.toHaveBeenCalled()
  })

  it('returns published amendments only to the primary tenant', async () => {
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-1', buildingId: 'building-1', primaryTenantId: 'tenant-1',
      assignmentRole: 'primary', primaryTenantName: 'Tenant', contract: {},
    })
    const { TenantContractService } = await import('../../../server/services/tenant-portal/contract')

    await expect(TenantContractService.listAmendments({} as never, tenantUser, '2026-07-16'))
      .resolves.toEqual([{ id: 'amendment-1', status: 'scheduled' }])
    expect(mocks.listTenantAmendments).toHaveBeenCalledWith(expect.anything(), 'contract-1')

    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-1', buildingId: 'building-1', primaryTenantId: 'tenant-primary',
      assignmentRole: 'roommate', primaryTenantName: 'Primary', contract: {},
    })
    await expect(TenantContractService.listAmendments({ context: {} } as never, tenantUser, '2026-07-17'))
      .resolves.toEqual([])
  })

  it('derives overdue status and paginates only tenant invoices', async () => {
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-1', buildingId: 'building-1', primaryTenantId: 'tenant-1',
      assignmentRole: 'primary', primaryTenantName: 'Tenant', contract: {},
    })
    mocks.listInvoices.mockResolvedValue({
      total: 1,
      items: [{
        id: 'invoice-1', invoice_code: 'INV-1', billing_period_id: 'period-1',
        period_year: 2026, period_month: 7, building_id: 'building-1', building_name: 'Zeno',
        room_id: 'room-1', room_number: 'A101', contract_id: 'contract-1', contract_code: 'C-1',
        tenant_id: 'tenant-1', tenant_name: 'Tenant', total_amount: 1000, paid_amount: 0,
        balance_amount: 1000, due_date: '2026-07-01', grace_period_days: 2,
        overdue_date: '2026-07-03', status: 'issued', issued_at: '2026-07-01T00:00:00Z',
      }],
    })
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    const result = await TenantInvoiceService.list(
      {} as never,
      tenantUser,
      { page: 1, page_size: 20 },
      '2026-07-16',
    )

    expect(mocks.listInvoices).toHaveBeenCalledWith(expect.anything(), { tenantId: 'tenant-1' }, { page: 1, page_size: 20 }, '2026-07-16')
    expect(result.data[0]).toMatchObject({ id: 'invoice-1', status: 'overdue' })
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 })
  })

  it('scopes roommate invoices to the resolved shared contract', async () => {
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-shared', buildingId: 'building-1', primaryTenantId: 'tenant-primary',
      assignmentRole: 'roommate', primaryTenantName: 'Primary Tenant', contract: {},
    })
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    await TenantInvoiceService.list(
      {} as never,
      tenantUser,
      { page: 1, page_size: 20 },
      '2026-07-16',
    )

    expect(mocks.listInvoices).toHaveBeenCalledWith(
      expect.anything(),
      { contractId: 'contract-shared' },
      { page: 1, page_size: 20 },
      '2026-07-16',
    )
  })

  it('uses the same not-found response for missing or cross-tenant invoice detail', async () => {
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    await expect(TenantInvoiceService.getDetail({} as never, tenantUser, 'invoice-other'))
      .rejects.toMatchObject({ statusCode: 404, data: { error: { code: 'NOT_FOUND' } } })
    expect(mocks.findInvoiceSnapshotsByIds).not.toHaveBeenCalled()
    expect(mocks.resolveInvoiceProfiles).not.toHaveBeenCalled()
  })

  it('uses the shared contract scope for roommate invoice detail', async () => {
    mocks.resolveHousing.mockResolvedValue({
      contractId: 'contract-shared', buildingId: 'building-1', primaryTenantId: 'tenant-primary',
      assignmentRole: 'roommate', primaryTenantName: 'Primary Tenant', contract: {},
    })
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    await expect(TenantInvoiceService.getDetail(
      {} as never,
      tenantUser,
      'invoice-other',
      '2026-07-16',
    )).rejects.toMatchObject({ statusCode: 404 })

    expect(mocks.findInvoiceDetail).toHaveBeenCalledWith(
      expect.anything(),
      { contractId: 'contract-shared' },
      'invoice-other',
    )
  })

  it('returns owned voided invoice detail with void metadata and charge lines', async () => {
    mocks.findInvoiceDetail.mockResolvedValue({
      invoice: {
        id: 'invoice-void',
        invoice_code: 'INV-VOID',
        billing_period_id: 'period-1',
        period_year: 2026,
        period_month: 7,
        building_id: 'building-1',
        building_name: 'Zeno One',
        building_slug: 'zeno-one',
        room_id: 'room-1',
        room_number: 'A101',
        contract_id: 'contract-1',
        contract_code: 'C-001',
        tenant_id: 'tenant-1',
        tenant_name: 'Tenant',
        total_amount: 5_000_000,
        paid_amount: 0,
        balance_amount: 0,
        due_date: '2026-07-10',
        grace_period_days: 0,
        overdue_date: '2026-07-10',
        status: 'void',
        issued_at: '2026-07-01T00:00:00.000Z',
        voided_at: '2026-07-05T00:00:00.000Z',
        void_reason: 'Issued in error',
        notes: null,
      },
      charges: [{
        id: 'charge-1',
        invoice_id: 'invoice-void',
        charge_type: 'rent',
        label: 'Rent',
        quantity: 1,
        unit_price: 5_000_000,
        amount: 5_000_000,
        sort_order: 0,
      }],
    })
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    const result = await TenantInvoiceService.getDetail(
      {} as never,
      tenantUser,
      'invoice-void',
      '2026-07-16',
    )

    expect(result).toMatchObject({
      id: 'invoice-void',
      status: 'void',
      voidedAt: '2026-07-05T00:00:00.000Z',
      voidReason: 'Issued in error',
      invoiceProfile: null,
      charges: [{ id: 'charge-1', chargeType: 'rent', amount: 5_000_000 }],
    })
  })

  it('resolves an owned invoice immutable payment profile after scope succeeds', async () => {
    const invoice = {
      id: 'invoice-owned',
      invoice_code: 'INV-OWNED',
      billing_period_id: 'period-1',
      period_year: 2026,
      period_month: 7,
      building_id: 'building-1',
      building_name: 'Zeno One',
      building_slug: 'zeno-one',
      room_id: 'room-1',
      room_number: 'A101',
      contract_id: 'contract-1',
      contract_code: 'C-001',
      tenant_id: 'tenant-1',
      tenant_name: 'Tenant',
      total_amount: 5_000_000,
      paid_amount: 0,
      balance_amount: 5_000_000,
      due_date: '2026-07-10',
      grace_period_days: 0,
      overdue_date: '2026-07-10',
      status: 'issued',
      issued_at: '2026-07-01T00:00:00.000Z',
      voided_at: null,
      void_reason: null,
      notes: null,
    }
    const snapshot = { bank_name: 'VCB' }
    const profile = {
      bankName: 'VCB',
      accountHolder: 'ZENO HOUSE',
      accountNumber: '0123456789',
      transferContent: 'INV-OWNED A101',
      qrImageUrl: 'https://signed.example/qr',
      logoImageUrl: null,
      snapshottedAt: '2026-07-01T00:00:00.000Z',
    }
    mocks.findInvoiceDetail.mockResolvedValue({ invoice, charges: [] })
    mocks.findInvoiceSnapshotsByIds.mockResolvedValue(new Map([['invoice-owned', snapshot]]))
    mocks.resolveInvoiceProfiles.mockResolvedValue(new Map([['invoice-owned', profile]]))
    const { TenantInvoiceService } = await import('../../../server/services/tenant-portal/invoices')

    const result = await TenantInvoiceService.getDetail(
      {} as never,
      tenantUser,
      'invoice-owned',
      '2026-07-16',
    )

    expect(mocks.findInvoiceDetail).toHaveBeenCalledBefore(mocks.findInvoiceSnapshotsByIds)
    expect(mocks.findInvoiceSnapshotsByIds).toHaveBeenCalledWith(expect.anything(), ['invoice-owned'])
    expect(mocks.resolveInvoiceProfiles).toHaveBeenCalledWith(
      expect.anything(),
      new Map([['invoice-owned', snapshot]]),
      { signAssets: false },
    )
    expect(result.invoiceProfile).toEqual(profile)
  })
})
