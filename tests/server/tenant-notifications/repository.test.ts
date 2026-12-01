import { beforeEach, describe, expect, it, vi } from 'vitest'

const dbMock = vi.hoisted(() => vi.fn())
const resolveTenantId = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: dbMock }))
vi.mock('../../../server/utils/scope', () => ({ resolveTenantId }))

type Row = Record<string, unknown>
type Filter = (row: Row) => boolean

const NOTIFICATION_A = '11111111-1111-4111-8111-111111111111'
const NOTIFICATION_B = '22222222-2222-4222-8222-222222222222'
const NOTIFICATION_C = '33333333-3333-4333-8333-333333333333'
const NOTIFICATION_SKIPPED = '44444444-4444-4444-8444-444444444444'

let rows: Row[] = []
let clock = 0
const tables: string[] = []

function tick(): string {
  clock += 1
  return new Date(Date.UTC(2026, 11, 1, 0, 0, clock)).toISOString()
}

function recipient(notificationId: string, tenantId: string, overrides: Row = {}): Row {
  const at = tick()
  return {
    notification_id: notificationId,
    tenant_id: tenantId,
    skip_reason: null,
    read_at: null,
    created_at: at,
    updated_at: at,
    tenant_notifications: { id: notificationId, kind: 'invoice.issued', invoice_id: `invoice-${notificationId}`, created_at: at },
    ...overrides,
  }
}

/** Minimal PostgREST emulator for the recipient queries the repository issues. */
function fakeClient() {
  return {
    from(table: string) {
      tables.push(table)
      const filters: Filter[] = []
      const orders: Array<{ column: string; ascending: boolean }> = []
      let range: [number, number] | null = null
      let limit = Number.POSITIVE_INFINITY
      let head = false
      let update: Row | null = null
      let selected = false

      const matching = () => rows.filter(row => filters.every(filter => filter(row)))
      const sorted = (input: Row[]) => [...input].sort((left, right) => {
        for (const { column, ascending } of orders) {
          const a = String(left[column])
          const b = String(right[column])
          if (a !== b) return (a < b ? -1 : 1) * (ascending ? 1 : -1)
        }
        return 0
      })
      const run = () => {
        const matched = matching()
        if (update) {
          const values = update
          for (const row of matched) Object.assign(row, values, { updated_at: tick() })
          return { data: selected ? matched.map(row => ({ ...row })) : null, error: null, count: matched.length }
        }
        let data = sorted(matched)
        if (range) data = data.slice(range[0], range[1] + 1)
        data = data.slice(0, limit)
        return { data: head ? null : data.map(row => ({ ...row })), error: null, count: matched.length }
      }

      const query = {
        select: (_columns: string, options: { head?: boolean } = {}) => {
          selected = true
          head = options.head === true
          return query
        },
        update: (values: Row) => (update = values, query),
        eq: (column: string, value: unknown) => (filters.push(row => row[column] === value), query),
        is: (column: string, value: null) => (filters.push(row => row[column] === value), query),
        order: (column: string, options: { ascending: boolean }) => (orders.push({ column, ascending: options.ascending }), query),
        range: (from: number, to: number) => (range = [from, to], query),
        limit: (value: number) => (limit = value, query),
        maybeSingle: async () => {
          const result = run()
          return { ...result, data: result.data?.[0] ?? null }
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      }
      return query
    },
  }
}

const event = { context: {} } as never
const tenantUser = { id: 'auth-tenant', app_metadata: { role: 'tenant' } } as never

async function repository() {
  return (await import('../../../server/repositories/tenant-portal/notifications')).TenantNotificationRepository
}

async function service() {
  return (await import('../../../server/services/tenant-portal/notifications')).TenantNotificationService
}

describe('TenantNotificationRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clock = 0
    tables.length = 0
    rows = [
      recipient(NOTIFICATION_A, 'tenant-1'),
      recipient(NOTIFICATION_A, 'tenant-2'),
      recipient(NOTIFICATION_SKIPPED, 'tenant-1', { skip_reason: 'not_authorized' }),
      recipient(NOTIFICATION_B, 'tenant-1'),
    ]
    dbMock.mockReturnValue(fakeClient())
    resolveTenantId.mockResolvedValue('tenant-1')
  })

  it('lists only the tenant visible recipients newest first and never skip_reason rows', async () => {
    const result = await (await repository()).list(event, 'tenant-1', { filter: 'all', page: 1, limit: 20 })

    expect(tables).toEqual(['tenant_notification_recipients'])
    expect(result.total).toBe(2)
    expect(result.items.map(item => item.notification_id)).toEqual([NOTIFICATION_B, NOTIFICATION_A])
    expect(result.items.every(item => item.tenant_id === undefined || item.tenant_id === 'tenant-1')).toBe(true)
  })

  it('filters unread and paginates with the requested range', async () => {
    rows[3]!.read_at = '2026-12-02T00:00:00.000Z'
    const repo = await repository()
    const unread = await repo.list(event, 'tenant-1', { filter: 'unread', page: 1, limit: 20 })
    expect(unread.items.map(item => item.notification_id)).toEqual([NOTIFICATION_A])

    const secondPage = await repo.list(event, 'tenant-1', { filter: 'all', page: 2, limit: 1 })
    expect(secondPage.total).toBe(2)
    expect(secondPage.items.map(item => item.notification_id)).toEqual([NOTIFICATION_A])
  })

  it('marks only the caller recipient read and leaves other tenants untouched', async () => {
    const repo = await repository()
    const readAt = await repo.markRead(event, 'tenant-1', NOTIFICATION_A, '2026-12-05T00:00:00.000Z')

    expect(readAt).toBe('2026-12-05T00:00:00.000Z')
    expect(rows[0]!.read_at).toBe('2026-12-05T00:00:00.000Z')
    expect(rows[1]!.read_at).toBeNull()
    expect(await repo.markRead(event, 'tenant-1', NOTIFICATION_A, '2026-12-06T00:00:00.000Z')).toBeNull()
    expect(rows[0]!.read_at).toBe('2026-12-05T00:00:00.000Z')
  })

  it('finds no row for another tenant notification or a skipped recipient', async () => {
    const repo = await repository()
    expect(await repo.findVisible(event, 'tenant-2', NOTIFICATION_B)).toBeNull()
    expect(await repo.findVisible(event, 'tenant-1', NOTIFICATION_SKIPPED)).toBeNull()
    expect(await repo.findVisible(event, 'tenant-1', NOTIFICATION_A)).toMatchObject({ notification_id: NOTIFICATION_A })
  })

  it('marks all visible unread of the caller only', async () => {
    const updated = await (await repository()).markAllRead(event, 'tenant-1', '2026-12-05T00:00:00.000Z')

    expect(updated).toBe(2)
    expect(rows[0]!.read_at).not.toBeNull()
    expect(rows[3]!.read_at).not.toBeNull()
    expect(rows[1]!.read_at).toBeNull()
    expect(rows[2]!.read_at).toBeNull()
  })

  it('changes summary revision when one is read while another arrives, with unread count unchanged', async () => {
    const svc = await service()
    const before = await svc.getSummary(event, tenantUser)
    expect(before.unreadCount).toBe(2)

    await svc.markRead(event, tenantUser, NOTIFICATION_A)
    rows.push(recipient(NOTIFICATION_C, 'tenant-1'))
    const afterArrival = await svc.getSummary(event, tenantUser)
    expect(afterArrival.unreadCount).toBe(2)
    expect(afterArrival.revision).not.toBe(before.revision)

    const unchanged = await svc.getSummary(event, tenantUser)
    expect(unchanged.revision).toBe(afterArrival.revision)
  })

  it('changes summary revision when a read happens with no other change in count of visible items', async () => {
    const svc = await service()
    const before = await svc.getSummary(event, tenantUser)
    await svc.markAllRead(event, tenantUser)
    const after = await svc.getSummary(event, tenantUser)
    expect(after.unreadCount).toBe(0)
    expect(after.revision).not.toBe(before.revision)
  })
})
