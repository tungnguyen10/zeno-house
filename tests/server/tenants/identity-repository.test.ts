import { describe, expect, it, vi } from 'vitest'
import { TenantIdentityUniqueViolation, throwIfTenantIdentityViolation } from '../../../server/repositories/tenants/identity-errors'

vi.mock('../../../server/utils/db', () => ({ db: vi.fn() }))

describe('throwIfTenantIdentityViolation', () => {
  it('maps the phone index to a typed violation', () => {
    expect(() => throwIfTenantIdentityViolation({ code: '23505', message: 'duplicate key value violates unique constraint "tenants_phone_uq"' }))
      .toThrowError(expect.objectContaining({ field: 'phone' }))
  })

  it('maps the id number index from details too', () => {
    try {
      throwIfTenantIdentityViolation({ code: '23505', message: 'duplicate key', details: 'Key (id_number)=(X) already exists. tenants_id_number_uq' })
      throw new Error('expected throw')
    }
    catch (error) {
      expect(error).toBeInstanceOf(TenantIdentityUniqueViolation)
      expect((error as TenantIdentityUniqueViolation).field).toBe('id_number')
    }
  })

  it('ignores other unique violations and other errors', () => {
    expect(() => throwIfTenantIdentityViolation({ code: '23505', message: 'tenants_code_uq' })).not.toThrow()
    expect(() => throwIfTenantIdentityViolation({ code: '42501', message: 'tenants_phone_uq' })).not.toThrow()
    expect(() => throwIfTenantIdentityViolation(null)).not.toThrow()
  })
})

// Mutation errors are injected at the persistence boundary so these assertions
// exercise each repository's translation, rather than just the helper above.
describe('repository identity error boundaries', () => {
  it.each(['insert', 'insertMany', 'update', 'portal'] as const)('translates %s identity unique violations', async (operation) => {
    const { vi } = await import('vitest')
    const { db } = await import('../../../server/utils/db')
    const error = { code: '23505', message: 'duplicate key violates unique constraint "tenants_phone_uq"' }
    const result = { data: null, error }
    let writing = false
    const query: Record<string, unknown> = {}
    for (const method of ['select', 'eq', 'like', 'ilike']) query[method] = () => query
    query.insert = query.update = () => { writing = true; return query }
    query.single = () => Promise.resolve(result)
    query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(writing ? result : { data: [], error: null }).then(resolve)
    vi.mocked(db).mockReturnValue({ from: () => query } as never)
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const { TenantProfileRepository } = await import('../../../server/repositories/tenant-portal/profile')
    const event = {} as never
    const input = { full_name: 'Fictional Tenant', phone: '0900000000' }
    const action = operation === 'insert' ? TenantRepository.insert(event, input)
      : operation === 'insertMany' ? TenantRepository.insertMany(event, [input])
        : operation === 'update' ? TenantRepository.update(event, 't-self', input)
          : TenantProfileRepository.updateByTenantId(event, 't-self', input)
    await expect(action).rejects.toBeInstanceOf(TenantIdentityUniqueViolation)
    await expect(action).rejects.toMatchObject({ field: 'phone', message: 'TENANT_IDENTITY_UNIQUE_VIOLATION' })
  })
})

describe('tenant code race', () => {
  const codeError = { code: '23505', message: 'duplicate key value violates unique constraint "tenants_code_uq"' }
  const phoneError = { code: '23505', message: 'duplicate key value violates unique constraint "tenants_phone_uq"' }
  const year = new Date().getUTCFullYear()
  const row = (code: string) => ({
    id: 't-new', code, full_name: 'Fictional Tenant', phone: '0900000000', email: null, id_number: null,
    status: 'active', created_at: '2026-12-04T00:00:00Z', updated_at: '2026-12-04T00:00:00Z',
  })

  // One fake `tenants` table: code lookups read `existing[n]`, writes consume `results` in order.
  async function fakeTenants(results: Array<{ data: unknown; error: unknown }>, existing: string[][]) {
    const { db } = await import('../../../server/utils/db')
    const inserted: Array<Record<string, unknown>> = []
    let reads = 0
    vi.mocked(db).mockReturnValue({
      from: () => {
        let payload: unknown = null
        const query: Record<string, unknown> = {}
        for (const method of ['select', 'eq', 'like', 'ilike']) query[method] = () => query
        query.insert = (value: unknown) => { payload = value; return query }
        query.single = () => {
          inserted.push(payload as Record<string, unknown>)
          return Promise.resolve(results.shift())
        }
        query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (payload) {
            inserted.push(...(payload as Array<Record<string, unknown>>))
            return Promise.resolve(results.shift()).then(resolve, reject)
          }
          const codes = existing[Math.min(reads++, existing.length - 1)] ?? []
          return Promise.resolve({ data: codes.map(code => ({ code })), error: null }).then(resolve, reject)
        }
        return query
      },
    } as never)
    return inserted
  }

  const input = { full_name: 'Fictional Tenant', phone: '0900000000' }

  it('retries a code collision with a fresh code and returns the tenant', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: row(`ft-${year}-0002`), error: null }],
      [[], [`ft-${year}-0001`]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const tenant = await TenantRepository.insert({} as never, input)
    expect(tenant.code).toBe(`ft-${year}-0002`)
    expect(inserted.map(payload => payload.code)).toEqual([`ft-${year}-0001`, `ft-${year}-0002`])
  })

  it('surfaces the identity conflict that the code collision was hiding', async () => {
    await fakeTenants([{ data: null, error: codeError }, { data: null, error: phoneError }], [[], [`ft-${year}-0001`]])
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toBeInstanceOf(TenantIdentityUniqueViolation)
  })

  it('stops after three code collisions with a retryable 409', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: null, error: codeError }, { data: null, error: codeError }],
      [[]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toMatchObject({
      statusCode: 409,
      data: { error: { code: 'TENANT_CODE_CONFLICT', details: { retryable: true } } },
    })
    expect(inserted).toHaveLength(3)
  })

  it('retries a bulk insert whose codes collided', async () => {
    const inserted = await fakeTenants(
      [{ data: null, error: codeError }, { data: [row(`ft-${year}-0002`)], error: null }],
      [[], [`ft-${year}-0001`]],
    )
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const created = await TenantRepository.insertMany({} as never, [input])
    expect(created).toHaveLength(1)
    expect(inserted.map(payload => payload.code)).toEqual([`ft-${year}-0001`, `ft-${year}-0002`])
  })

  it('does not retry other database errors', async () => {
    const inserted = await fakeTenants([{ data: null, error: { code: '42501', message: 'permission denied' } }], [[]])
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.insert({} as never, input)).rejects.toMatchObject({ statusCode: 500 })
    expect(inserted).toHaveLength(1)
  })
})
