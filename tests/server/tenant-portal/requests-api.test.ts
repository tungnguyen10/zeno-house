import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  resolveTenantId: vi.fn(),
  getHeader: vi.fn(),
  parseBody: vi.fn(),
  parseQuery: vi.fn(),
  getRouterParam: vi.fn(),
  readMultipartFormData: vi.fn(),
  list: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  invoiceContext: vi.fn(),
}))

vi.mock('h3', async importOriginal => ({
  ...await importOriginal<typeof import('h3')>(),
  readMultipartFormData: mocks.readMultipartFormData,
}))
vi.mock('../../../server/services/tenant-portal/requests', () => ({
  TenantSupportRequestService: {
    list: mocks.list,
    detail: mocks.detail,
    create: mocks.create,
    invoiceContext: mocks.invoiceContext,
  },
}))

const user = { id: 'auth-tenant', app_metadata: { role: 'tenant' } }
const created = { id: 'request-1', status: 'new' }

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireAuth', mocks.requireAuth)
vi.stubGlobal('resolveTenantId', mocks.resolveTenantId)
vi.stubGlobal('getHeader', mocks.getHeader)
vi.stubGlobal('parseBody', mocks.parseBody)
vi.stubGlobal('parseQuery', mocks.parseQuery)
vi.stubGlobal('getRouterParam', mocks.getRouterParam)
vi.stubGlobal('throwValidationError', (message: string, details?: unknown) => {
  throw { statusCode: 422, data: { error: { code: 'VALIDATION_ERROR', message, details } } }
})

describe('tenant support request API handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAuth.mockResolvedValue(user)
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.getHeader.mockReturnValue('application/json')
    mocks.parseBody.mockResolvedValue({ title: 'Issue', description: 'Details' })
    mocks.parseQuery.mockReturnValue({ page: 1, limit: 20 })
    mocks.getRouterParam.mockReturnValue('11111111-1111-4111-8111-111111111111')
    mocks.list.mockResolvedValue({ data: [created], meta: { total: 1, page: 1, limit: 20, totalPages: 1 } })
    mocks.detail.mockResolvedValue(created)
    mocks.create.mockResolvedValue(created)
    mocks.readMultipartFormData.mockResolvedValue([])
  })

  it('lists the caller requests in the standard data envelope', async () => {
    const { default: handler } = await import(
      '../../../server/api/tenant/requests/index.get'
    )

    await expect(handler({} as never)).resolves.toEqual({ data: [created], meta: { total: 1, page: 1, limit: 20, totalPages: 1 } })
    expect(mocks.resolveTenantId).toHaveBeenCalledWith(expect.anything(), user)
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), user, { page: 1, limit: 20 })
  })

  it('delegates valid direct identifiers to the tenant-scoped detail service', async () => {
    const { default: handler } = await import('../../../server/api/tenant/requests/[id].get')
    await expect(handler({} as never)).resolves.toEqual({ data: created })
    expect(mocks.detail).toHaveBeenCalledWith(expect.anything(), user, '11111111-1111-4111-8111-111111111111')
  })

  it('rejects malformed direct identifiers before reading a request', async () => {
    mocks.getRouterParam.mockReturnValue('../foreign')
    const { default: handler } = await import('../../../server/api/tenant/requests/[id].get')
    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.detail).not.toHaveBeenCalled()
  })

  it('rejects anonymous requests before pagination or detail work', async () => {
    mocks.requireAuth.mockRejectedValue({ statusCode: 401 })
    const { default: list } = await import('../../../server/api/tenant/requests/index.get')
    const { default: detail } = await import('../../../server/api/tenant/requests/[id].get')
    await expect(list({} as never)).rejects.toMatchObject({ statusCode: 401 })
    await expect(detail({} as never)).rejects.toMatchObject({ statusCode: 401 })
    expect(mocks.parseQuery).not.toHaveBeenCalled()
    expect(mocks.detail).not.toHaveBeenCalled()
  })

  it('accepts JSON content when no attachment is provided', async () => {
    const { default: handler } = await import(
      '../../../server/api/tenant/requests/index.post'
    )

    await expect(handler({} as never)).resolves.toEqual({ data: created })
    expect(mocks.parseBody).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ safeParse: expect.any(Function) }),
    )
    expect(mocks.create).toHaveBeenCalledWith(expect.anything(), user, {
      title: 'Issue',
      description: 'Details',
    })
  })

  it('accepts multipart content with an optional attachment', async () => {
    mocks.getHeader.mockReturnValue('multipart/form-data; boundary=test')
    mocks.readMultipartFormData.mockResolvedValue([
      { name: 'title', data: Buffer.from('Issue') },
      { name: 'description', data: Buffer.from('Details') },
      {
        name: 'attachment',
        filename: 'photo.jpg',
        type: 'image/jpeg',
        data: Buffer.from('photo'),
      },
    ])
    const { default: handler } = await import(
      '../../../server/api/tenant/requests/index.post'
    )

    await handler({} as never)

    expect(mocks.create).toHaveBeenCalledWith(expect.anything(), user, {
      title: 'Issue',
      description: 'Details',
      attachment: {
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        data: Buffer.from('photo'),
      },
    })
  })

  it('rejects invalid multipart content before calling the service', async () => {
    mocks.getHeader.mockReturnValue('multipart/form-data; boundary=test')
    mocks.readMultipartFormData.mockResolvedValue([
      { name: 'description', data: Buffer.from('Details') },
    ])
    const { default: handler } = await import(
      '../../../server/api/tenant/requests/index.post'
    )

    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 422,
      data: { error: { code: 'VALIDATION_ERROR' } },
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('passes the stable invoice association through JSON without client routing fields', async () => {
    const invoiceId = '10000000-0000-4000-8000-000000000001'
    mocks.parseBody.mockResolvedValue({ title: 'Check payment', description: 'Details', invoiceId, buildingId: 'forged' })
    const { default: handler } = await import('../../../server/api/tenant/requests/index.post')
    await handler({} as never)
    expect(mocks.create).toHaveBeenCalledWith(expect.anything(), user, { title: 'Check payment', description: 'Details', invoiceId })
  })

  it('passes the invoice association with multipart evidence', async () => {
    const invoiceId = '10000000-0000-4000-8000-000000000001'
    mocks.getHeader.mockReturnValue('multipart/form-data; boundary=test')
    mocks.readMultipartFormData.mockResolvedValue([
      { name: 'title', data: Buffer.from('Check payment') },
      { name: 'description', data: Buffer.from('Details') },
      { name: 'invoiceId', data: Buffer.from(invoiceId) },
      { name: 'attachment', filename: 'proof.pdf', type: 'application/pdf', data: Buffer.from('proof') },
    ])
    const { default: handler } = await import('../../../server/api/tenant/requests/index.post')
    await handler({} as never)
    expect(mocks.create).toHaveBeenCalledWith(expect.anything(), user, expect.objectContaining({ invoiceId, attachment: expect.objectContaining({ name: 'proof.pdf' }) }))
  })

  it('rejects a malformed multipart invoice instead of silently sending a generic request', async () => {
    mocks.getHeader.mockReturnValue('multipart/form-data; boundary=test')
    mocks.readMultipartFormData.mockResolvedValue([
      { name: 'title', data: Buffer.from('Check payment') }, { name: 'description', data: Buffer.from('Details') },
      { name: 'invoiceId', data: Buffer.from('INV-A-001') },
    ])
    const { default: handler } = await import('../../../server/api/tenant/requests/index.post')
    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 422 })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('authenticates and validates an invoice preview before the scoped service call', async () => {
    const invoiceId = '10000000-0000-4000-8000-000000000001'
    mocks.parseQuery.mockReturnValue({ invoiceId })
    mocks.invoiceContext.mockResolvedValue({ invoiceId, invoiceCode: 'INV-A-001', buildingName: 'A', roomNumber: 'A101' })
    const { default: handler } = await import('../../../server/api/tenant/requests/invoice-context.get')
    await expect(handler({} as never)).resolves.toEqual({ data: { invoiceId, invoiceCode: 'INV-A-001', buildingName: 'A', roomNumber: 'A101' } })
    expect(mocks.invoiceContext).toHaveBeenCalledWith(expect.anything(), user, invoiceId)
    mocks.requireAuth.mockRejectedValue({ statusCode: 401 })
    mocks.invoiceContext.mockClear()
    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 401 })
    expect(mocks.invoiceContext).not.toHaveBeenCalled()
  })
})
