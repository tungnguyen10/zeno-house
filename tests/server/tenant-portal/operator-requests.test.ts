import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const mocks = vi.hoisted(() => ({ candidates: vi.fn(), find: vi.fn(), details: vi.fn(), update: vi.fn(), scope: vi.fn(), access: vi.fn(), sign: vi.fn() }))
vi.mock('../../../server/repositories/tenant-portal/requests', () => ({ TenantSupportRequestRepository: { listOperatorCandidates: mocks.candidates, findOperatorCandidate: mocks.find, findByIds: mocks.details, updateStatusWithAudit: mocks.update } }))
vi.mock('../../../server/services/tenants/authorization', () => ({ TenantAuthorizationService: { resolveAccessMany: mocks.access } }))
vi.mock('../../../server/utils/scope', () => ({ getVisibleBuildingIds: mocks.scope }))
vi.mock('../../../server/repositories/tenant-portal/documents', () => ({ TenantDocumentRepository: { createSignedUrl: mocks.sign } }))
const owner = { id: 'owner', app_metadata: { role: 'owner' } } as AuthUser
const tenant = { id: 'tenant-user', app_metadata: { role: 'tenant' } } as AuthUser
const row = { id: 'request-1', tenant_id: 'tenant-1', building_id: 'building-1', contract_id: 'contract-1', title: 'Correction', description: 'Private correction text', status: 'new', attachment_path: 'tenant-1/requests/one.pdf', created_at: '2026-11-10', updated_at: '2026-11-10' }
const candidate = { id: row.id, tenant_id: row.tenant_id, building_id: row.building_id, contract_id: row.contract_id, status: row.status, created_at: row.created_at }
const expectedVersion = '2026-11-10T00:00:00.000Z'
const svc = async () => (await import('../../../server/services/tenant-portal/operator-requests')).TenantSupportRequestOperatorService
beforeEach(() => {
  vi.clearAllMocks()
  mocks.scope.mockResolvedValue(['building-1'])
  mocks.candidates.mockResolvedValue([candidate])
  mocks.find.mockResolvedValue(candidate)
  mocks.details.mockResolvedValue([row])
  mocks.update.mockResolvedValue({ ...row, status: 'in_progress' })
  mocks.access.mockResolvedValue(new Map([['tenant-1', { level: 'full', tenant: { fullName: 'Synthetic Tenant' } }]]))
  mocks.sign.mockResolvedValue('https://evidence.example/signed')
})
describe('staff request queue authorization', () => {
  it.each(['admin', 'owner', 'manager'])('allows %s with full access before fetching text or signing', async (role) => {
    const result = await (await svc()).list({} as never, { ...owner, app_metadata: { role } } as AuthUser, {})
    expect(result.meta.total).toBe(1)
    expect(result.data[0]).toMatchObject({ tenantLabel: 'Synthetic Tenant', description: row.description })
    expect(mocks.access.mock.invocationCallOrder[0]).toBeLessThan(mocks.details.mock.invocationCallOrder[0]!)
    expect(mocks.details.mock.invocationCallOrder[0]).toBeLessThan(mocks.sign.mock.invocationCallOrder[0]!)
  })
  it.each(['basic', 'none'])('never fetches text or signs %s access', async (level) => {
    mocks.access.mockResolvedValue(new Map([['tenant-1', { level }]]))
    expect(await (await svc()).list({} as never, owner, {})).toMatchObject({ data: [], meta: { total: 0 } })
    expect(mocks.details).not.toHaveBeenCalled()
    expect(mocks.sign).not.toHaveBeenCalled()
  })
  it('counts and paginates only authorized candidates', async () => {
    mocks.candidates.mockResolvedValue([{ ...candidate, id: 'private', tenant_id: 'tenant-private' }, candidate])
    const result = await (await svc()).list({} as never, owner, { page: 1, limit: 1 })
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 1, totalPages: 1 })
    expect(mocks.details).toHaveBeenCalledWith(expect.anything(), ['request-1'])
  })
  it('never falls back to an unscoped query for empty visible scope', async () => {
    mocks.scope.mockResolvedValue([])
    expect(await (await svc()).list({} as never, owner, {})).toMatchObject({ data: [], meta: { total: 0 } })
    expect(mocks.candidates).not.toHaveBeenCalled()
  })
  it('rejects tenant callers before scope/query', async () => {
    await expect((await svc()).list({} as never, tenant, {})).rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.scope).not.toHaveBeenCalled()
  })
  it('contains missing attachment errors per row', async () => {
    mocks.sign.mockRejectedValue(new Error('missing private path'))
    const result = await (await svc()).list({} as never, owner, {})
    expect(result.data[0]).toMatchObject({ attachmentSignedUrl: null, attachmentUnavailable: true })
    expect(JSON.stringify(result)).not.toContain('attachment_path')
  })
  it('does not sign malformed or cross-tenant evidence paths', async () => {
    mocks.details.mockResolvedValue([{ ...row, attachment_path: 'tenant-2/requests/private.pdf' }])
    expect((await (await svc()).list({} as never, owner, {})).data[0]?.attachmentUnavailable).toBe(true)
    expect(mocks.sign).not.toHaveBeenCalled()
  })
})
describe('staff request status', () => {
  it('authorizes full scope before invoking atomic RPC with actor and expected status', async () => {
    await (await svc()).updateStatus({} as never, owner, 'request-1', { status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion })
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), 'request-1', { status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion }, 'owner')
    expect(mocks.access.mock.invocationCallOrder[0]).toBeLessThan(mocks.update.mock.invocationCallOrder[0]!)
  })
  it.each(['basic', 'none'])('returns consistent404 for %s access', async (level) => {
    mocks.access.mockResolvedValue(new Map([['tenant-1', { level }]]))
    await expect((await svc()).updateStatus({} as never, owner, 'request-1', { status: 'resolved', expected_status: 'in_progress', expected_updated_at: expectedVersion })).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('returns the same404 outside visible building scope', async () => {
    mocks.scope.mockResolvedValue(['other-building'])
    await expect((await svc()).updateStatus({} as never, owner, 'request-1', { status: 'resolved', expected_status: 'in_progress', expected_updated_at: expectedVersion })).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.access).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('strictly rejects unsupported/extra status input before repository reads', async () => {
    await expect((await svc()).updateStatus({} as never, owner, 'request-1', { status: 'approved', expected_status: 'new', description: 'private' })).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.find).not.toHaveBeenCalled()
  })
  it('preserves atomic stale409 from the repository without a second write', async () => {
    mocks.update.mockRejectedValue({ statusCode: 409 })
    await expect((await svc()).updateStatus({} as never, owner, 'request-1', { status: 'resolved', expected_status: 'in_progress', expected_updated_at: expectedVersion })).rejects.toMatchObject({ statusCode: 409 })
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })
  it('allows a reply-only update and returns only the public reply DTO', async () => {
    mocks.update.mockResolvedValue({ ...row, status: 'in_progress', public_response: 'Checked with maintenance.', responded_at: expectedVersion })
    const result = await (await svc()).updateStatus({} as never, owner, 'request-1', {
      status: 'in_progress', expected_status: 'in_progress', expected_updated_at: expectedVersion,
      public_response: '  Checked with maintenance.  ',
    })
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), 'request-1', expect.objectContaining({ expected_updated_at: expectedVersion, public_response: 'Checked with maintenance.' }), 'owner')
    expect(result).toMatchObject({ publicResponse: 'Checked with maintenance.', respondedAt: expectedVersion })
    expect(JSON.stringify(result)).not.toContain('attachment_path')
  })
  it.each([
    { status: 'in_progress', expected_status: 'new' },
    { status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion, public_response: ' ' },
    { status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion, public_response: 'a'.repeat(4001) },
  ])('rejects a missing version or invalid public reply before reading private details', async (input) => {
    await expect((await svc()).updateStatus({} as never, owner, 'request-1', input)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.find).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('invoice-scoped receiving queue', () => {
  const invoiceId = '10000000-0000-4000-8000-000000000001'
  const invoice = { id: invoiceId, invoice_code: 'INV-A-001', period: { building_id: row.building_id }, contract_id: row.contract_id }
  const linked = { ...row, invoice_id: invoiceId, invoice }
  const linkedCandidate = { ...candidate, invoice_id: invoiceId, invoice }
  const basic = new Map([['tenant-1', { level: 'basic', tenant: { fullName: 'Former Tenant', code: 'TENANT-1' } }]])

  it('counts and loads only validated linked requests for the original-building operator with basic profile access', async () => {
    mocks.access.mockResolvedValue(basic)
    mocks.candidates.mockResolvedValue([candidate, { ...linkedCandidate, id: 'linked' }])
    mocks.details.mockResolvedValue([{ ...linked, id: 'linked' }])
    const result = await (await svc()).list({} as never, owner, { limit: 1 })
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 1, totalPages: 1 })
    expect(mocks.details).toHaveBeenCalledWith(expect.anything(), ['linked'])
    expect(result.data[0]).toMatchObject({ invoiceId, invoiceCode: 'INV-A-001', tenantAccessLevel: 'basic' })
  })

  it('allows a scoped reply without granting tenant-profile mutation rights', async () => {
    mocks.access.mockResolvedValue(basic)
    mocks.find.mockResolvedValue(linkedCandidate)
    // Atomic RPC returns the table row, not the SELECT relation.
    mocks.update.mockResolvedValue({ ...row, invoice_id: invoiceId, status: 'in_progress', public_response: 'Đang đối chiếu.' })
    const result = await (await svc()).updateStatus({} as never, owner, row.id, {
      status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion, public_response: 'Đang đối chiếu.',
    })
    expect(result).toMatchObject({ invoiceId, invoiceCode: 'INV-A-001', tenantAccessLevel: 'basic', publicResponse: 'Đang đối chiếu.' })
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it.each([
    null,
    { ...invoice, id: 'foreign' },
    { ...invoice, period: { building_id: 'building-B' } },
    { ...invoice, contract_id: 'foreign-contract' },
  ])('does not authorize an invalid invoice association even with full tenant access: %j', async (reference) => {
    mocks.candidates.mockResolvedValue([{ ...linkedCandidate, invoice: reference }])
    mocks.find.mockResolvedValue({ ...linkedCandidate, invoice: reference })
    expect(await (await svc()).list({} as never, owner, {})).toMatchObject({ data: [], meta: { total: 0 } })
    await expect((await svc()).updateStatus({} as never, owner, row.id, {
      status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion,
    })).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.details).not.toHaveBeenCalled()
    expect(mocks.sign).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('denies the current building operator when the report belongs to the old building', async () => {
    mocks.scope.mockResolvedValue(['building-B'])
    mocks.candidates.mockResolvedValue([linkedCandidate])
    mocks.find.mockResolvedValue(linkedCandidate)
    expect(await (await svc()).list({} as never, owner, {})).toMatchObject({ data: [], meta: { total: 0 } })
    await expect((await svc()).updateStatus({} as never, owner, row.id, {
      status: 'in_progress', expected_status: 'new', expected_updated_at: expectedVersion,
    })).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.details).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rechecks the authorized association before signing a detail returned by an inconsistent adapter', async () => {
    mocks.access.mockResolvedValue(basic)
    mocks.candidates.mockResolvedValue([linkedCandidate])
    mocks.details.mockResolvedValue([{ ...linked, contract_id: 'another-contract' }])
    expect((await (await svc()).list({} as never, owner, {})).data).toEqual([])
    expect(mocks.sign).not.toHaveBeenCalled()
  })
})
