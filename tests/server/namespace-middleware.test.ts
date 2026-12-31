import { beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyApiNamespace } from '../../server/utils/api-namespace'

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
const userRepo = vi.hoisted(() => ({ getAuthAccount: vi.fn() }))
vi.mock('../../server/repositories/users', () => ({ UserRepository: userRepo }))

let namespaceMiddleware: (event: {
  path: string
  context: Record<string, unknown>
}) => void

beforeEach(async () => {
  // The middleware keeps a short-lived validated-account cache; start each test cold.
  vi.resetModules()
  namespaceMiddleware = (await import('../../server/middleware/02.namespace')).default as typeof namespaceMiddleware
  userRepo.getAuthAccount.mockResolvedValue({
    role: 'tenant',
    deletedAt: null,
    tenantOnboardingStage: null,
  })
})

describe('API namespace classification', () => {
  it.each([
    ['/api/buildings', 'internal'],
    ['/api/billing/periods', 'internal'],
    ['/api/tenant', 'tenant'],
    ['/api/tenant?view=summary', 'tenant'],
    ['/api/tenant/profile', 'tenant'],
    ['/api/tenant/profile?locale=vi', 'tenant'],
    ['/api/auth/access-request/me', 'auth'],
    ['/login', null],
  ])('classifies %s as %s', (path, expected) => {
    expect(classifyApiNamespace(path)).toBe(expected)
  })

  it.each([
    ['/api/buildings', 'tenant'],
    ['/api/tenant/profile', 'admin'],
    ['/api/tenant?view=summary', 'admin'],
    ['/api/tenant/profile', 'owner'],
    ['/api/tenant/profile', 'manager'],
  ])('rejects %s for a %s user with the shared not-found response', (path, role) => {
    const event = {
      path,
      context: { user: { app_metadata: { role } } },
    }

    expect(() => namespaceMiddleware(event)).toThrow(expect.objectContaining({
      statusCode: 404,
      data: expect.objectContaining({
        error: expect.objectContaining({ code: 'NOT_FOUND' }),
      }),
    }))
  })

  it.each(['/api/buildings', '/api/tenant/profile']) (
    'rejects an authenticated unknown role consistently on %s',
    (path) => {
      const event = {
        path,
        context: { user: { app_metadata: { role: 'unknown' } } },
      }

      expect(() => namespaceMiddleware(event)).toThrow(expect.objectContaining({
        statusCode: 404,
        data: expect.objectContaining({
          error: expect.objectContaining({ code: 'NOT_FOUND' }),
        }),
      }))
    },
  )

  it.each([
    ['/api/buildings', 'admin', 'internal'],
    ['/api/buildings', 'owner', 'internal'],
    ['/api/buildings', 'manager', 'internal'],
    ['/api/tenant/profile', 'tenant', 'tenant'],
  ])('allows %s for a %s user', async (path, role, expected) => {
    userRepo.getAuthAccount.mockResolvedValue({ role, deletedAt: null, bannedUntil: null, tenantOnboardingStage: null })
    const event = {
      path,
      context: { user: { app_metadata: { role } } },
    }

    await expect(Promise.resolve(namespaceMiddleware(event))).resolves.toBeUndefined()
    expect(event.context.apiNamespace).toBe(expected)
  })

  it.each(['admin', 'owner', 'manager'] as const)('rejects a revoked %s account even when its JWT role remains valid', async (role) => {
    const event = { path: '/api/rooms', context: { user: { id: 'revoked', app_metadata: { role } } } }
    for (const account of [null,
      { role, deletedAt: '2026-01-01', bannedUntil: null },
      { role, deletedAt: null, bannedUntil: '2999-01-01T00:00:00Z' },
      { role: 'tenant', deletedAt: null, bannedUntil: null },
    ]) {
      userRepo.getAuthAccount.mockResolvedValueOnce(account)
      await expect(Promise.resolve(namespaceMiddleware(event))).rejects.toMatchObject({ statusCode: 404 })
    }
  })

  it('reuses a valid account briefly across requests, then re-reads it', async () => {
    vi.useFakeTimers()
    try {
      userRepo.getAuthAccount.mockClear()
      userRepo.getAuthAccount.mockResolvedValue({ role: 'owner', deletedAt: null, bannedUntil: null, tenantOnboardingStage: null })
      const request = () => ({ path: '/api/rooms', context: { user: { id: 'cached-owner', app_metadata: { role: 'owner' } } } })

      await namespaceMiddleware(request())
      await namespaceMiddleware(request())
      expect(userRepo.getAuthAccount).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(31_000)
      await namespaceMiddleware(request())
      expect(userRepo.getAuthAccount).toHaveBeenCalledTimes(2)
    }
    finally { vi.useRealTimers() }
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('re-reads the account on every %s, so a deleted user cannot write from a warm instance', async (method) => {
    userRepo.getAuthAccount.mockClear()
    const request = (verb: string) => ({ path: '/api/rooms', method: verb, context: { user: { id: 'deleted-owner', app_metadata: { role: 'owner' } } } })
    userRepo.getAuthAccount.mockResolvedValueOnce({ role: 'owner', deletedAt: null, bannedUntil: null, tenantOnboardingStage: null })
    await namespaceMiddleware(request('GET'))

    userRepo.getAuthAccount.mockResolvedValueOnce(null)
    await expect(Promise.resolve(namespaceMiddleware(request(method)))).rejects.toMatchObject({ statusCode: 404 })
    // The rejection also ends the remembered read access.
    userRepo.getAuthAccount.mockResolvedValueOnce(null)
    await expect(Promise.resolve(namespaceMiddleware(request('GET')))).rejects.toMatchObject({ statusCode: 404 })
    expect(userRepo.getAuthAccount).toHaveBeenCalledTimes(3)
  })

  it('stops trusting a remembered account as soon as this instance removes it', async () => {
    const { forgetValidatedAccount } = await import('../../server/utils/validated-accounts')
    const request = (id: string) => ({ path: '/api/rooms', method: 'GET', context: { user: { id, app_metadata: { role: 'owner' } } } })
    userRepo.getAuthAccount.mockResolvedValue({ role: 'owner', deletedAt: null, bannedUntil: null, tenantOnboardingStage: null })
    await namespaceMiddleware(request('removed'))
    await namespaceMiddleware(request('kept'))

    forgetValidatedAccount('removed')
    userRepo.getAuthAccount.mockClear()
    userRepo.getAuthAccount.mockResolvedValue(null)
    await expect(Promise.resolve(namespaceMiddleware(request('removed')))).rejects.toMatchObject({ statusCode: 404 })
    await expect(Promise.resolve(namespaceMiddleware(request('kept')))).resolves.toBeUndefined()
    expect(userRepo.getAuthAccount).toHaveBeenCalledTimes(1)
  })

  it('never caches a lookup failure or a rejected account', async () => {
    userRepo.getAuthAccount.mockClear()
    const event = () => ({ path: '/api/rooms', context: { user: { id: 'flaky-owner', app_metadata: { role: 'owner' } } } })
    userRepo.getAuthAccount.mockRejectedValueOnce(new Error('auth down'))
    await expect(Promise.resolve(namespaceMiddleware(event()))).rejects.toThrow('auth down')
    userRepo.getAuthAccount.mockResolvedValueOnce({ role: 'owner', deletedAt: '2026-01-01', bannedUntil: null })
    await expect(Promise.resolve(namespaceMiddleware(event()))).rejects.toMatchObject({ statusCode: 404 })
    userRepo.getAuthAccount.mockResolvedValueOnce({ role: 'owner', deletedAt: null, bannedUntil: null, tenantOnboardingStage: null })
    await expect(Promise.resolve(namespaceMiddleware(event()))).resolves.toBeUndefined()
    expect(userRepo.getAuthAccount).toHaveBeenCalledTimes(3)
  })

  it('allows a missing-role session only into the auth API namespace', () => {
    const authEvent = { path: '/api/auth/access-request/me', context: { user: { app_metadata: {} } } }
    expect(namespaceMiddleware(authEvent)).toBeUndefined()
    expect(authEvent.context.apiNamespace).toBe('auth')

    const internalEvent = { path: '/api/buildings', context: { user: { app_metadata: {} } } }
    expect(() => namespaceMiddleware(internalEvent)).toThrow(expect.objectContaining({ statusCode: 404 }))
  })

  it('leaves unauthenticated requests to endpoint authentication', () => {
    const event = { path: '/api/tenant/profile', context: { user: null } }

    expect(namespaceMiddleware(event)).toBeUndefined()
    expect(event.context.apiNamespace).toBe('tenant')
  })

  it('rejects a tenant API request while onboarding is incomplete', () => {
    const event = {
      path: '/api/tenant/me',
      context: { user: { app_metadata: { role: 'tenant', tenant_onboarding: 'password_required' } } },
    }

    expect(() => namespaceMiddleware(event)).toThrow(expect.objectContaining({ statusCode: 403 }))
  })

  it.each(['email_required', 'google_required'])('ignores the legacy %s stage in tenant APIs', async (stage) => {
    userRepo.getAuthAccount.mockResolvedValue({
      role: 'tenant',
      deletedAt: null,
      tenantOnboardingStage: stage,
    })
    const event = {
      path: '/api/tenant/me',
      context: { user: { id: 'auth-1', app_metadata: { role: 'tenant', tenant_onboarding: stage } } },
    }

    await expect(Promise.resolve(namespaceMiddleware(event))).resolves.toBeUndefined()
  })

  it('rejects a stale tenant token when the authoritative Auth metadata requires onboarding', async () => {
    userRepo.getAuthAccount.mockResolvedValue({
      role: 'tenant',
      deletedAt: null,
      tenantOnboardingStage: 'password_required',
    })
    const event = {
      path: '/api/tenant/me',
      context: { user: { id: 'auth-1', app_metadata: { role: 'tenant' } } },
    }

    await expect(Promise.resolve(namespaceMiddleware(event))).rejects.toMatchObject({ statusCode: 403 })
  })

  it.each([
    [null, null],
    [{ role: 'owner', deletedAt: null, tenantOnboardingStage: null }, 'role changed'],
    [{ role: 'tenant', deletedAt: '2026-07-29T00:00:00.000Z', tenantOnboardingStage: null }, 'deleted'],
  ])('rejects tenant APIs when the live Auth identity is unavailable (%s)', async (account) => {
    userRepo.getAuthAccount.mockResolvedValue(account)
    const event = {
      path: '/api/tenant/me',
      context: { user: { id: 'auth-1', app_metadata: { role: 'tenant' } } },
    }

    await expect(Promise.resolve(namespaceMiddleware(event))).rejects.toMatchObject({ statusCode: 404 })
  })
})
