import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getHeader: vi.fn(),
  run: vi.fn(),
  secret: 'tenant-dispatch-secret' as string,
}))

vi.mock('../../../server/services/tenant-notifications/dispatcher', () => ({
  TenantPushDispatcher: { run: mocks.run },
}))

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('getHeader', mocks.getHeader)
vi.stubGlobal('useRuntimeConfig', () => ({ tenantNotificationsDispatchSecret: mocks.secret }))

const handlerPath = '../../../server/api/internal/tenant-notifications/dispatch.post'

describe('tenant notifications internal dispatch API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.secret = 'tenant-dispatch-secret'
    mocks.run.mockResolvedValue({ skipped: true, reason: 'dispatch_disabled' })
  })

  it('hides the endpoint when no secret is configured', async () => {
    mocks.secret = ''
    mocks.getHeader.mockReturnValue('')
    const { default: handler } = await import(handlerPath)

    await expect(handler({ context: {} } as never)).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it.each([undefined, '', 'wrong', 'tenant-dispatch-secret-longer'])('rejects header %s with 401', async (header) => {
    mocks.getHeader.mockReturnValue(header)
    const { default: handler } = await import(handlerPath)

    await expect(handler({ context: {} } as never)).rejects.toMatchObject({ statusCode: 401 })
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('reads the dedicated header and runs the dispatcher for the matching secret', async () => {
    mocks.getHeader.mockReturnValue('tenant-dispatch-secret')
    const event = { context: {} } as never
    const { default: handler } = await import(handlerPath)

    await expect(handler(event)).resolves.toEqual({ data: { skipped: true, reason: 'dispatch_disabled' } })
    expect(mocks.getHeader).toHaveBeenCalledWith(event, 'x-tenant-notifications-dispatch-secret')
    expect(mocks.run).toHaveBeenCalledWith(event)
  })
})

describe('internal secret comparison', () => {
  it('matches equal secrets only, including different lengths', async () => {
    const { internalSecretMatches } = await import('../../../server/utils/internal-secret')
    expect(internalSecretMatches('abc', 'abc')).toBe(true)
    expect(internalSecretMatches('abd', 'abc')).toBe(false)
    expect(internalSecretMatches('abcd', 'abc')).toBe(false)
    expect(internalSecretMatches(undefined, 'abc')).toBe(false)
    expect(internalSecretMatches('', '')).toBe(false)
  })
})
