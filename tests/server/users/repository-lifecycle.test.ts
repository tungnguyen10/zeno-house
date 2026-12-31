import { beforeEach, describe, expect, it, vi } from 'vitest'

const deleteUser = vi.hoisted(() => vi.fn())
const serverClient = vi.hoisted(() => ({
  auth: { admin: { deleteUser } },
}))
const db = vi.hoisted(() => vi.fn(() => serverClient))

vi.mock('../../../server/utils/db', () => ({ db }))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('UserRepository.remove', () => {
  it('reports a successful hard delete', async () => {
    deleteUser.mockResolvedValueOnce({ error: null })
    const { UserRepository } = await import('../../../server/repositories/users')

    await expect(UserRepository.remove({ context: {} } as never, 'auth-1')).resolves.toBe('deleted')
    expect(deleteUser).toHaveBeenCalledWith('auth-1')
  })

  it('falls back to an irreversible soft delete when a historical FK blocks deletion', async () => {
    deleteUser
      .mockResolvedValueOnce({
        error: {
          status: 500,
          code: 'unexpected_failure',
          message: 'Database error deleting user',
        },
      })
      .mockResolvedValueOnce({ error: null })
    const { UserRepository } = await import('../../../server/repositories/users')

    await expect(UserRepository.remove({ context: {} } as never, 'auth-1')).resolves.toBe('deactivated')
    expect(deleteUser).toHaveBeenNthCalledWith(1, 'auth-1')
    expect(deleteUser).toHaveBeenNthCalledWith(2, 'auth-1', true)
  })

  it.each([
    ['hard delete', [{ error: null }], false],
    ['soft delete', [{ error: { status: 500, code: 'unexpected_failure', message: 'Database error deleting user' } }, { error: null }], false],
    ['failed delete', [{ error: { status: 503, code: 'service_unavailable', message: 'Auth unavailable' } }], true],
  ] as const)('drops the remembered account check only when the user is really gone (%s)', async (_label, results, remembered) => {
    const accounts = await import('../../../server/utils/validated-accounts')
    const { UserRepository } = await import('../../../server/repositories/users')
    accounts.rememberValidatedAccount('auth-1', 'manager')
    for (const result of results) deleteUser.mockResolvedValueOnce(result)

    await UserRepository.remove({ context: {} } as never, 'auth-1').catch(() => undefined)
    expect(accounts.isRecentlyValidated('auth-1', 'manager')).toBe(remembered)
  })

  it('does not hide unrelated Auth failures behind soft deletion', async () => {
    deleteUser.mockResolvedValueOnce({
      error: { status: 503, code: 'service_unavailable', message: 'Auth unavailable' },
    })
    const { UserRepository } = await import('../../../server/repositories/users')

    await expect(UserRepository.remove({ context: {} } as never, 'auth-1')).rejects.toBeTruthy()
    expect(deleteUser).toHaveBeenCalledTimes(1)
  })
})
