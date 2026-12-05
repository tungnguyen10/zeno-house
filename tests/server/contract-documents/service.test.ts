import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'

const findContract = vi.fn()
const repo = {
  listByContract: vi.fn(), reserve: vi.fn(), upload: vi.fn(), finalize: vi.fn(), fail: vi.fn(),
  removeObject: vi.fn(), markSigned: vi.fn(), void: vi.fn(), findById: vi.fn(), signedUrl: vi.fn(), claimStale: vi.fn(),
}
const assertBuildingScope = vi.fn()
const appendAudit = vi.fn()
const gatherContractSources = vi.fn()
const gatherReadinessSources = vi.fn()
const collectMissing = vi.fn()
const renderDocx = vi.fn()
const getItemRaw = vi.fn()
const TEMPLATE_KEY = 'contract-templates/hop-dong-thue-phong/v1.docx'

vi.mock('../../../server/repositories/contracts', () => ({ ContractRepository: { findByIdentifier: findContract } }))
vi.mock('../../../server/repositories/contract-documents', () => ({ ContractDocumentRepository: repo }))
vi.mock('../../../server/utils/scope', () => ({ assertBuildingScope }))
vi.mock('../../../server/services/audit', () => ({ AuditService: { append: appendAudit } }))
vi.mock('../../../server/services/contract-documents/sources', () => ({ gatherContractSources, gatherReadinessSources }))
vi.mock('../../../server/services/contract-documents/missing', () => ({ collectMissing }))
vi.mock('../../../server/services/contract-documents/render', () => ({ renderDocx }))
vi.mock('../../../server/services/contract-documents/build-data', () => ({ buildContractDocumentData: () => ({ built: true }) }))

const owner = { id: 'o-1', app_metadata: { role: 'owner' } } as AuthUser
const manager = { id: 'm-1', app_metadata: { role: 'manager' } } as AuthUser
const ev = () => ({ context: {} }) as never

function row(over: Record<string, unknown> = {}) {
  return {
    id: 'd-1', contract_id: 'c-1', building_id: 'b-1', type: 'contract', amendment_id: null, version_no: 1,
    status: 'issued', template_key: 'hop-dong-thue-phong', template_version: 1, storage_path: 'b-1/c-1/d-1.docx',
    sha256: 'abc', size_bytes: 10, last_error_code: null, snapshot: { built: true }, signed_date: '2026-11-12',
    issued_by: 'o-1', issued_at: 't', signed_by: null, signed_at: null, voided_by: null, voided_at: null,
    void_reason: null, replaces_document_id: null, created_at: 't', ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('can', (user: AuthUser, cap: string) => {
    const role = String(user.app_metadata?.role)
    if (cap === 'contract-documents.sign' || cap === 'contract-documents.void') return role === 'owner' || role === 'admin'
    return ['owner', 'admin', 'manager'].includes(role)
  })
  getItemRaw.mockImplementation(async (key: string) => (key === TEMPLATE_KEY ? Buffer.from('tpl') : null))
  vi.stubGlobal('useStorage', (base: string) => (base === 'assets:server' ? { getItemRaw } : {}))
  findContract.mockResolvedValue({ id: 'c-1', buildingId: 'b-1' })
  assertBuildingScope.mockResolvedValue(undefined)
  repo.listByContract.mockResolvedValue([])
  gatherContractSources.mockResolvedValue({ any: true })
  collectMissing.mockReturnValue([])
  renderDocx.mockReturnValue(Buffer.from('docx'))
  repo.reserve.mockResolvedValue(row({ status: 'pending' }))
  repo.upload.mockResolvedValue(undefined)
  repo.finalize.mockResolvedValue(row({ status: 'issued' }))
  repo.fail.mockResolvedValue(row({ status: 'failed' }))
  repo.removeObject.mockResolvedValue(undefined)
  repo.markSigned.mockResolvedValue(row({ status: 'signed' }))
  repo.void.mockResolvedValue(row({ status: 'voided' }))
  repo.signedUrl.mockResolvedValue({ url: 'https://x', expiresIn: 60 })
})

const issueInput = { type: 'contract' as const, signed_date: '2026-11-12', request_id: '7d0b3f7e-8f43-4a8e-9a4f-1f2b3c4d5e6f' }

describe('ContractDocumentService.issue', () => {
  it('reserve → upload → finalize and audits (no PII)', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const res = await ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)
    expect(res.id).toBe('d-1')
    expect(repo.reserve).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ snapshot: { built: true }, type: 'contract' }))
    expect(repo.upload).toHaveBeenCalled()
    expect(repo.finalize).toHaveBeenCalled()
    const audit = appendAudit.mock.calls[0]![2]
    expect(audit.action).toBe('contract.document.issued')
    expect(JSON.stringify(audit)).not.toContain('built')
  })

  it('rejects with 422 when data is incomplete', async () => {
    collectMissing.mockReturnValue([{ code: 'lessor.id_number', label: 'x' }])
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toMatchObject({ statusCode: 422 })
    expect(repo.reserve).not.toHaveBeenCalled()
  })

  it('fails the document and keeps snapshot when upload fails', async () => {
    repo.upload.mockRejectedValue(new Error('storage down'))
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toThrow('storage down')
    expect(repo.fail).toHaveBeenCalledWith(expect.anything(), 'd-1', 'UPLOAD_FAILED')
    expect(repo.finalize).not.toHaveBeenCalled()
  })

  it('removes the object and fails when finalize fails', async () => {
    repo.finalize.mockRejectedValue(new Error('finalize down'))
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toThrow('finalize down')
    expect(repo.removeObject).toHaveBeenCalled()
    expect(repo.fail).toHaveBeenCalledWith(expect.anything(), 'd-1', 'FINALIZE_FAILED')
  })

  it('is idempotent: returns the existing issued document without a new reserve', async () => {
    repo.listByContract.mockResolvedValue([row({ status: 'issued' })])
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const res = await ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)
    expect(res.id).toBe('d-1')
    expect(repo.reserve).not.toHaveBeenCalled()
  })
})

describe('ContractDocumentService template loading', () => {
  it('reads the template from bundled server assets (works on serverless deploys)', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)
    expect(getItemRaw).toHaveBeenCalledWith(TEMPLATE_KEY)
    expect(renderDocx).toHaveBeenCalledWith(Buffer.from('tpl'), { built: true })
  })

  it('regenerate also reads the template from server assets', async () => {
    repo.findById.mockResolvedValue(row({ status: 'failed', snapshot: { stored: true } }))
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.regenerate(ev(), owner, 'd-1')
    expect(renderDocx).toHaveBeenCalledWith(Buffer.from('tpl'), { stored: true })
  })

  it('fails before reserving when the template asset is missing', async () => {
    getItemRaw.mockResolvedValue(null)
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toThrow('CONTRACT_TEMPLATE_MISSING')
    expect(repo.reserve).not.toHaveBeenCalled()
  })
})

describe('ContractDocumentService appendix', () => {
  it('rejects appendix for check, preview and issue without touching storage', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const appendix = { ...issueInput, type: 'appendix' as const }

    await expect(ContractDocumentService.check(ev(), owner, 'c-1', { type: 'appendix' })).rejects.toMatchObject({ statusCode: 422 })
    await expect(ContractDocumentService.preview(ev(), owner, 'c-1', { type: 'appendix', signed_date: '2026-11-12' })).rejects.toMatchObject({ statusCode: 422 })
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', appendix)).rejects.toMatchObject({ statusCode: 422 })
    expect(repo.reserve).not.toHaveBeenCalled()
    expect(repo.upload).not.toHaveBeenCalled()
    expect(renderDocx).not.toHaveBeenCalled()
  })
})

describe('ContractDocumentService contract code identifiers', () => {
  it('resolves a contract code to its id before querying documents and sources', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.list(ev(), owner, 'hd-code-0001')
    expect(repo.listByContract).toHaveBeenLastCalledWith(expect.anything(), 'c-1')

    await ContractDocumentService.check(ev(), owner, 'hd-code-0001', { type: 'contract' })
    expect(gatherContractSources).toHaveBeenLastCalledWith(expect.anything(), 'c-1', expect.any(String))

    await ContractDocumentService.preview(ev(), owner, 'hd-code-0001', { type: 'contract', signed_date: '2026-11-12' })
    expect(gatherContractSources).toHaveBeenLastCalledWith(expect.anything(), 'c-1', '2026-11-12')

    await ContractDocumentService.issue(ev(), owner, 'hd-code-0001', issueInput)
    expect(repo.listByContract).toHaveBeenLastCalledWith(expect.anything(), 'c-1')
    expect(gatherContractSources).toHaveBeenLastCalledWith(expect.anything(), 'c-1', '2026-11-12')
  })
})

describe('ContractDocumentService.regenerate', () => {
  it('re-renders from the stored snapshot (not live data)', async () => {
    repo.findById.mockResolvedValue(row({ status: 'failed', snapshot: { stored: true } }))
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.regenerate(ev(), owner, 'd-1')
    expect(renderDocx).toHaveBeenCalledWith(expect.anything(), { stored: true })
    expect(gatherContractSources).not.toHaveBeenCalled()
    expect(repo.finalize).toHaveBeenCalled()
  })
})

describe('ContractDocumentService sign/void permissions', () => {
  it('forbids a manager from signing', async () => {
    repo.findById.mockResolvedValue(row())
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.sign(ev(), manager, 'd-1')).rejects.toMatchObject({ statusCode: 403 })
  })

  it('forbids a manager from voiding', async () => {
    repo.findById.mockResolvedValue(row())
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.void(ev(), manager, 'd-1', 'lý do hủy hợp lệ')).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('ContractDocumentService.readiness', () => {
  it('returns ready when nothing is missing (pre-contract)', async () => {
    gatherReadinessSources.mockResolvedValue({ buildingId: 'b-1', sources: { any: true } })
    collectMissing.mockReturnValue([])
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const res = await ContractDocumentService.readiness(ev(), owner, { room_id: 'r-1', tenant_id: 't-1', occupant_tenant_ids: [] })
    expect(res.ready).toBe(true)
    expect(assertBuildingScope).toHaveBeenCalledWith(expect.anything(), owner, 'b-1', 'read')
  })
})

describe('per-template required fields (D-03)', () => {
  const template = expect.objectContaining({ key: 'hop-dong-thue-phong', requiredFields: expect.any(Array) })

  it('check, preview, issue and readiness all evaluate the contract template', async () => {
    gatherReadinessSources.mockResolvedValue({ buildingId: 'b-1', sources: { any: true } })
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await ContractDocumentService.check(ev(), owner, 'c-1', { type: 'contract' })
    await ContractDocumentService.preview(ev(), owner, 'c-1', { type: 'contract', signed_date: '2026-11-12' })
    await ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)
    await ContractDocumentService.readiness(ev(), owner, { room_id: 'r-1', tenant_id: 't-1', occupant_tenant_ids: [] })
    expect(collectMissing).toHaveBeenCalledTimes(4)
    for (const call of collectMissing.mock.calls) expect(call[1]).toEqual(template)
  })

  it('issue rejects with every missing field and the template, before reserving', async () => {
    const missing = [
      { code: 'lessor.id_number', label: 'Số CMND/CCCD bên cho thuê' },
      { code: 'invoice_profile.account_number', label: 'Số tài khoản trên hồ sơ thanh toán' },
    ]
    collectMissing.mockReturnValue(missing)
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    await expect(ContractDocumentService.issue(ev(), owner, 'c-1', issueInput)).rejects.toMatchObject({
      statusCode: 422,
      data: { error: { details: { reason: 'CONTRACT_DOCUMENT_INCOMPLETE', missing, template: { key: 'hop-dong-thue-phong', version: 1 } } } },
    })
    expect(repo.reserve).not.toHaveBeenCalled()
  })

  it('check reports the template it evaluated', async () => {
    const { ContractDocumentService } = await import('../../../server/services/contract-documents')
    const result = await ContractDocumentService.check(ev(), owner, 'c-1', { type: 'contract' })
    expect(result).toEqual({ ready: true, missing: [], template: { key: 'hop-dong-thue-phong', version: 1 } })
  })
})
