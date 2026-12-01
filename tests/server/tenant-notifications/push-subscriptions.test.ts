import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AuthUser } from '~/types/auth'
import { throwDbError as realThrowDbError } from '../../../server/utils/errors'

const dbMock = vi.hoisted(() => vi.fn())
const resolveTenantId = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: dbMock }))
vi.mock('../../../server/utils/scope', () => ({ resolveTenantId }))

type Row = Record<string, unknown>
type Filter = (row: Row) => boolean
type DbError = { code: string; message: string; details?: string }

const TABLE = 'tenant_push_subscriptions'
const ENDPOINT_1 = 'https://fcm.googleapis.com/fcm/send/device-one-secret-token'
const ENDPOINT_2 = 'https://updates.push.services.mozilla.com/wpush/v2/device-two-secret-token'
const KEYS = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }

let rows: Row[] = []
let clock = 0
let idSeq = 0
let beforeInsert: (() => void) | null = null
let failNext: DbError | null = null

function tick(): string {
  clock += 1
  return new Date(Date.UTC(2026, 11, 2, 0, 0, clock)).toISOString()
}

/** PostgREST emulator for the subscription table, including the eligibility/updated_at triggers. */
function fakeClient() {
  return {
    from(table: string) {
      expect(table).toBe(TABLE)
      const filters: Filter[] = []
      const orders: Array<{ column: string; ascending: boolean }> = []
      let mode: 'select' | 'insert' | 'update' = 'select'
      let payload: Row = {}
      let head = false

      const matching = () => rows.filter(row => filters.every(filter => filter(row)))
      const sorted = (input: Row[]) => [...input].sort((left, right) => {
        for (const { column, ascending } of orders) {
          const a = String(left[column])
          const b = String(right[column])
          if (a !== b) return (a < b ? -1 : 1) * (ascending ? 1 : -1)
        }
        return 0
      })
      const run = (): { data: Row[] | null; error: DbError | null; count: number | null } => {
        if (failNext) {
          const error = failNext
          failNext = null
          return { data: null, error, count: null }
        }
        if (mode === 'insert') {
          beforeInsert?.()
          beforeInsert = null
          if (rows.some(row => row.endpoint === payload.endpoint)) {
            return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "tenant_push_subscriptions_endpoint_key"`, details: `Key (endpoint)=(${String(payload.endpoint)}) already exists.` }, count: null }
          }
          const at = tick()
          idSeq += 1
          const row: Row = {
            id: `sub-${idSeq}`,
            binding_version: 1,
            status: 'active',
            disabled_reason: null,
            user_agent: null,
            last_success_at: null,
            created_at: at,
            ...payload,
            eligible_from: at,
            updated_at: at,
          }
          rows.push(row)
          return { data: [{ ...row }], error: null, count: 1 }
        }
        const matched = matching()
        if (mode === 'update') {
          for (const row of matched) {
            const previousVersion = row.binding_version
            Object.assign(row, payload, { updated_at: tick() })
            if (row.binding_version !== previousVersion) row.eligible_from = row.updated_at
          }
          return { data: matched.map(row => ({ ...row })), error: null, count: matched.length }
        }
        return { data: head ? null : sorted(matched).map(row => ({ ...row })), error: null, count: matched.length }
      }

      const query = {
        select: (_columns?: string, options: { head?: boolean } = {}) => {
          head = options.head === true
          return query
        },
        insert: (values: Row) => (mode = 'insert', payload = values, query),
        update: (values: Row) => (mode = 'update', payload = values, query),
        eq: (column: string, value: unknown) => (filters.push(row => row[column] === value), query),
        in: (column: string, values: unknown[]) => (filters.push(row => values.includes(row[column])), query),
        order: (column: string, options: { ascending: boolean }) => (orders.push({ column, ascending: options.ascending }), query),
        maybeSingle: async () => {
          const result = run()
          return { data: result.data?.[0] ?? null, error: result.error }
        },
        single: async () => {
          const result = run()
          return { data: result.data?.[0] ?? null, error: result.error }
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      }
      return query
    },
  }
}

const accountA = { id: 'auth-a', app_metadata: { role: 'tenant' } } as AuthUser
const accountB = { id: 'auth-b', app_metadata: { role: 'tenant' } } as AuthUser
const accountC = { id: 'auth-c', app_metadata: { role: 'tenant' } } as AuthUser
const manager = { id: 'auth-m', app_metadata: { role: 'manager' } } as AuthUser
const tenantOf: Record<string, string> = { 'auth-a': 'tenant-a', 'auth-b': 'tenant-b', 'auth-c': 'tenant-c' }

const event = () => ({ context: {} }) as never

async function service() {
  return (await import('../../../server/services/tenant-portal/push-subscriptions')).TenantPushSubscriptionService
}

function subscribe(user: AuthUser, endpoint: string, keys = KEYS, userAgent?: string) {
  return service().then(svc => svc.upsert(event(), user, { endpoint, keys, userAgent }))
}

function row(endpoint: string): Row {
  const found = rows.find(candidate => candidate.endpoint === endpoint)
  if (!found) throw new Error('missing row')
  return found
}

beforeEach(() => {
  rows = []
  clock = 0
  idSeq = 0
  beforeInsert = null
  failNext = null
  dbMock.mockReset()
  dbMock.mockImplementation(() => fakeClient())
  resolveTenantId.mockReset()
  resolveTenantId.mockImplementation(async (_event: unknown, user: AuthUser) => {
    const tenantId = tenantOf[user.id]
    if (!tenantId) throw { statusCode: 404 }
    return tenantId
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TenantPushSubscriptionService.upsert', () => {
  it('subscribes a device bound to the server-resolved account and tenant', async () => {
    const result = await subscribe(accountA, ENDPOINT_1, KEYS, 'Mozilla/5.0 iPhone')

    expect(result).toEqual({ devices: 1 })
    expect(JSON.stringify(result)).not.toContain('https')
    expect(row(ENDPOINT_1)).toMatchObject({
      auth_user_id: 'auth-a',
      tenant_id: 'tenant-a',
      p256dh: KEYS.p256dh,
      auth_secret: KEYS.auth,
      user_agent: 'Mozilla/5.0 iPhone',
      binding_version: 1,
      status: 'active',
    })
  })

  it('refreshes keys for the same active owner without a new binding', async () => {
    await subscribe(accountA, ENDPOINT_1)
    const before = { ...row(ENDPOINT_1) }

    const newKeys = { p256dh: 'C'.repeat(87), auth: 'b'.repeat(22) }
    await subscribe(accountA, ENDPOINT_1, newKeys)

    expect(rows).toHaveLength(1)
    expect(row(ENDPOINT_1)).toMatchObject({
      p256dh: newKeys.p256dh,
      auth_secret: newKeys.auth,
      binding_version: before.binding_version,
      eligible_from: before.eligible_from,
      status: 'active',
    })
  })

  it('keeps multiple devices for one account', async () => {
    await subscribe(accountA, ENDPOINT_1)
    const result = await subscribe(accountA, ENDPOINT_2)

    expect(result).toEqual({ devices: 2 })
    expect(rows.map(candidate => candidate.binding_version)).toEqual([1, 1])
  })

  it('rebinds an endpoint re-subscribed by another account and the old account loses it', async () => {
    await subscribe(accountA, ENDPOINT_1)
    const first = { ...row(ENDPOINT_1) }

    await expect(subscribe(accountB, ENDPOINT_1)).resolves.toEqual({ devices: 1 })

    expect(rows).toHaveLength(1)
    expect(row(ENDPOINT_1)).toMatchObject({ auth_user_id: 'auth-b', tenant_id: 'tenant-b', binding_version: 2, status: 'active' })
    expect(String(row(ENDPOINT_1).eligible_from) > String(first.eligible_from)).toBe(true)
    await expect((await service()).summary(event(), accountA)).resolves.toEqual({ devices: 0 })
  })

  it('gives a new binding version for each owner change A→B→A', async () => {
    await subscribe(accountA, ENDPOINT_1)
    await subscribe(accountB, ENDPOINT_1)
    const middle = String(row(ENDPOINT_1).eligible_from)
    await subscribe(accountA, ENDPOINT_1)

    expect(row(ENDPOINT_1)).toMatchObject({ auth_user_id: 'auth-a', tenant_id: 'tenant-a', binding_version: 3 })
    expect(String(row(ENDPOINT_1).eligible_from) > middle).toBe(true)
    await expect((await service()).summary(event(), accountB)).resolves.toEqual({ devices: 0 })
  })

  it('re-enabling a disabled device creates a new binding with a fresh eligible_from', async () => {
    await subscribe(accountA, ENDPOINT_1)
    await (await service()).remove(event(), accountA, { endpoint: ENDPOINT_1 })
    const disabled = { ...row(ENDPOINT_1) }

    await subscribe(accountA, ENDPOINT_1)

    expect(row(ENDPOINT_1)).toMatchObject({ status: 'active', disabled_reason: null, binding_version: 2 })
    expect(String(row(ENDPOINT_1).eligible_from) > String(disabled.eligible_from)).toBe(true)
  })

  it('rebinds when another request inserted the same endpoint concurrently', async () => {
    beforeInsert = () => {
      rows.push({ id: 'sub-race', endpoint: ENDPOINT_1, auth_user_id: 'auth-b', tenant_id: 'tenant-b', p256dh: KEYS.p256dh, auth_secret: KEYS.auth, binding_version: 1, status: 'active', eligible_from: tick(), updated_at: tick(), disabled_reason: null })
    }

    await expect(subscribe(accountA, ENDPOINT_1)).resolves.toEqual({ devices: 1 })
    expect(rows).toHaveLength(1)
    expect(row(ENDPOINT_1)).toMatchObject({ id: 'sub-race', auth_user_id: 'auth-a', binding_version: 2 })
  })

  it('caps active devices per tenant by disabling the least recently refreshed ones', async () => {
    for (let index = 0; index < 11; index += 1) {
      await subscribe(accountA, `https://fcm.googleapis.com/fcm/send/device-${String(index).padStart(2, '0')}`)
    }

    const active = rows.filter(candidate => candidate.status === 'active')
    expect(active).toHaveLength(10)
    expect(row('https://fcm.googleapis.com/fcm/send/device-00')).toMatchObject({ status: 'disabled', disabled_reason: 'device_limit' })
    expect(row('https://fcm.googleapis.com/fcm/send/device-10')).toMatchObject({ status: 'active' })
    await expect((await service()).summary(event(), accountA)).resolves.toEqual({ devices: 10 })
  })

  it('never logs the endpoint or keys when the database fails', async () => {
    // Real helper: it logs the original error, which is exactly what must stay redacted.
    const stubbed = (globalThis as Record<string, unknown>).throwDbError
    vi.stubGlobal('throwDbError', realThrowDbError)
    onTestFinished(() => vi.stubGlobal('throwDbError', stubbed))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    failNext = { code: 'XX000', message: `boom near ${ENDPOINT_1}`, details: `Key (endpoint)=(${ENDPOINT_1}) p256dh ${KEYS.p256dh}` }

    await expect(subscribe(accountA, ENDPOINT_1)).rejects.toBeTruthy()

    const logged = JSON.stringify(consoleError.mock.calls)
    expect(consoleError).toHaveBeenCalled()
    expect(logged).not.toContain('device-one-secret-token')
    expect(logged).not.toContain(KEYS.p256dh)
  })

  it('forbids non-tenant roles before resolving a tenant', async () => {
    await expect(subscribe(manager, ENDPOINT_1)).rejects.toMatchObject({ statusCode: 403 })
    expect(resolveTenantId).not.toHaveBeenCalled()
    expect(rows).toHaveLength(0)
  })
})

describe('TenantPushSubscriptionService.remove and summary', () => {
  it('disables only a device owned by the caller', async () => {
    await subscribe(accountA, ENDPOINT_1)
    await subscribe(accountA, ENDPOINT_2)

    await expect((await service()).remove(event(), accountA, { endpoint: ENDPOINT_1 })).resolves.toEqual({ devices: 1 })
    expect(row(ENDPOINT_1)).toMatchObject({ status: 'disabled', disabled_reason: 'unsubscribed' })
    expect(row(ENDPOINT_2)).toMatchObject({ status: 'active' })
  })

  it('is a no-op for another tenant endpoint', async () => {
    await subscribe(accountA, ENDPOINT_1)
    const before = { ...row(ENDPOINT_1) }

    await expect((await service()).remove(event(), accountC, { endpoint: ENDPOINT_1 })).resolves.toEqual({ devices: 0 })
    expect(row(ENDPOINT_1)).toEqual(before)
  })

  it('counts only the caller devices and never returns endpoints', async () => {
    await subscribe(accountA, ENDPOINT_1)
    await subscribe(accountB, ENDPOINT_2)

    const summary = await (await service()).summary(event(), accountA)
    expect(summary).toEqual({ devices: 1 })
    expect(Object.keys(summary)).toEqual(['devices'])
  })
})

describe('TenantPushSubscriptionService.disableForTenant', () => {
  it('disables every active subscription of the tenant with the given reason', async () => {
    await subscribe(accountA, ENDPOINT_1)
    await subscribe(accountA, ENDPOINT_2)
    await subscribe(accountB, 'https://web.push.apple.com/device-b')

    await expect((await service()).disableForTenant(event(), 'tenant-a', 'account_revoked')).resolves.toBe(2)

    expect(row(ENDPOINT_1)).toMatchObject({ status: 'disabled', disabled_reason: 'account_revoked' })
    expect(row(ENDPOINT_2)).toMatchObject({ status: 'disabled', disabled_reason: 'account_revoked' })
    expect(row('https://web.push.apple.com/device-b')).toMatchObject({ status: 'active' })
  })
})
