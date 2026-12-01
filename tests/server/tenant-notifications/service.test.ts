import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  resolveHousing: vi.fn(),
  findInvoiceSummary: vi.fn(),
  list: vi.fn(),
  summary: vi.fn(),
  findVisible: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

vi.mock('../../../server/utils/scope', () => ({ resolveTenantId: mocks.resolveTenantId }))
vi.mock('../../../server/repositories/tenant-portal/housing', () => ({
  TenantHousingRepository: { resolveActive: mocks.resolveHousing },
}))
vi.mock('../../../server/repositories/tenant-portal/invoices', () => ({
  TenantInvoiceRepository: { findSummary: mocks.findInvoiceSummary },
}))
vi.mock('../../../server/repositories/tenant-portal/notifications', () => ({
  TenantNotificationRepository: {
    list: mocks.list,
    summary: mocks.summary,
    findVisible: mocks.findVisible,
    markRead: mocks.markRead,
    markAllRead: mocks.markAllRead,
  },
}))

const tenantUser = { id: 'auth-tenant', app_metadata: { role: 'tenant' } } as never
const adminUser = { id: 'auth-admin', app_metadata: { role: 'admin' } } as never
const event = { context: {} } as never
const today = '2026-12-05'

function recipient(overrides: Record<string, unknown> = {}) {
  return {
    notification_id: '11111111-1111-4111-8111-111111111111',
    read_at: null,
    created_at: '2026-12-01T01:00:00Z',
    updated_at: '2026-12-01T01:00:00Z',
    tenant_notifications: {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'invoice.issued',
      invoice_id: 'invoice-1',
      created_at: '2026-12-01T01:00:00Z',
    },
    ...overrides,
  }
}

function announcementRecipient() {
  return {
    notification_id: '33333333-3333-4333-8333-333333333333',
    read_at: null,
    created_at: '2026-12-04T01:00:00Z',
    updated_at: '2026-12-04T01:00:00Z',
    tenant_notifications: {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'announcement.published',
      invoice_id: null,
      announcement_id: 'announcement-1',
      created_at: '2026-12-04T01:00:00Z',
      tenant_announcements: { title: 'Cúp nước sáng thứ Bảy', body: 'Tạm ngừng cấp nước từ 8:00 đến 11:00.' },
    },
  }
}

function invoiceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invoice-1',
    invoice_code: 'HD-2026-11-101',
    billing_period_id: 'period-1',
    period_year: 2026,
    period_month: 11,
    building_id: 'building-1',
    building_name: 'Tòa A',
    room_id: 'room-1',
    room_number: '101',
    contract_id: 'contract-1',
    contract_code: 'HD-1',
    tenant_id: 'tenant-1',
    tenant_name: 'Nguyễn Văn A',
    total_amount: 3_500_000,
    paid_amount: 0,
    balance_amount: 3_500_000,
    due_date: '2026-12-10',
    grace_period_days: 0,
    overdue_date: '2026-12-10',
    status: 'issued',
    issued_at: '2026-12-01T01:00:00Z',
    ...overrides,
  }
}

async function service() {
  return (await import('../../../server/services/tenant-portal/notifications')).TenantNotificationService
}

describe('TenantNotificationService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveTenantId.mockResolvedValue('tenant-1')
    mocks.resolveHousing.mockResolvedValue(null)
    mocks.findInvoiceSummary.mockResolvedValue(null)
    mocks.list.mockResolvedValue({ items: [], total: 0 })
    mocks.summary.mockResolvedValue({ unreadCount: 0, visibleCount: 0, maxUpdatedAt: null })
    mocks.findVisible.mockResolvedValue(null)
    mocks.markRead.mockResolvedValue('2026-12-05T02:00:00.000Z')
    mocks.markAllRead.mockResolvedValue(0)
  })

  it('lists only the caller tenant inbox with neutral invoice titles and pagination meta', async () => {
    mocks.list.mockResolvedValue({ items: [recipient(), recipient({ read_at: '2026-12-02T00:00:00Z' })], total: 41 })
    const result = await (await service()).list(event, tenantUser, { filter: 'unread', page: 2, limit: 20 })

    expect(mocks.list).toHaveBeenCalledWith(event, 'tenant-1', { filter: 'unread', page: 2, limit: 20 })
    expect(result.meta).toEqual({ total: 41, page: 2, limit: 20, totalPages: 3 })
    expect(result.data[0]).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'invoice.issued',
      title: 'Hóa đơn mới',
      createdAt: '2026-12-01T01:00:00Z',
      readAt: null,
      isRead: false,
    })
    expect(result.data[1]).toMatchObject({ isRead: true, readAt: '2026-12-02T00:00:00Z' })
    expect(JSON.stringify(result.data)).not.toContain('invoice-1')
  })

  it('builds a revision that changes when one item is read while another arrives', async () => {
    const svc = await service()
    mocks.summary.mockResolvedValueOnce({ unreadCount: 1, visibleCount: 1, maxUpdatedAt: '2026-12-01T01:00:00Z' })
    const before = await svc.getSummary(event, tenantUser)
    mocks.summary.mockResolvedValueOnce({ unreadCount: 1, visibleCount: 2, maxUpdatedAt: '2026-12-02T01:00:00Z' })
    const after = await svc.getSummary(event, tenantUser)

    expect(mocks.summary).toHaveBeenCalledWith(event, 'tenant-1')
    expect(before.unreadCount).toBe(1)
    expect(after.unreadCount).toBe(1)
    expect(after.revision).not.toBe(before.revision)
  })

  it('returns invoice details only when the live invoice scope still allows reading it', async () => {
    mocks.findVisible.mockResolvedValue(recipient())
    mocks.findInvoiceSummary.mockResolvedValue(invoiceRow({ status: 'issued', overdue_date: '2026-12-01' }))
    const detail = await (await service()).getDetail(event, tenantUser, '11111111-1111-4111-8111-111111111111', today)

    expect(mocks.findVisible).toHaveBeenCalledWith(event, 'tenant-1', '11111111-1111-4111-8111-111111111111')
    expect(mocks.findInvoiceSummary).toHaveBeenCalledWith(event, { tenantId: 'tenant-1' }, 'invoice-1')
    expect(detail).toMatchObject({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Hóa đơn mới',
      isRead: false,
      invoiceAvailable: true,
      invoice: {
        invoiceId: 'invoice-1',
        invoiceCode: 'HD-2026-11-101',
        periodLabel: '11/2026',
        periodMonth: 11,
        periodYear: 2026,
        totalAmount: 3_500_000,
        status: 'overdue',
      },
    })
    expect(JSON.stringify(detail)).not.toContain('Nguyễn Văn A')
    expect(mocks.markRead).not.toHaveBeenCalled()
  })

  it('shows the current paid status instead of asking to pay', async () => {
    mocks.findVisible.mockResolvedValue(recipient())
    mocks.findInvoiceSummary.mockResolvedValue(invoiceRow({ status: 'paid', paid_amount: 3_500_000, balance_amount: 0 }))
    const detail = await (await service()).getDetail(event, tenantUser, '11111111-1111-4111-8111-111111111111', today)
    expect(detail.invoice?.status).toBe('paid')
  })

  it('hides invoice data from a roommate who has moved out', async () => {
    // Roommate no longer resolves to active housing: scope falls back to the tenant itself,
    // and the shared contract invoice is not theirs.
    mocks.resolveHousing.mockResolvedValue(null)
    mocks.findVisible.mockResolvedValue(recipient())
    mocks.findInvoiceSummary.mockResolvedValue(null)
    const detail = await (await service()).getDetail(event, tenantUser, '11111111-1111-4111-8111-111111111111', today)

    expect(mocks.findInvoiceSummary).toHaveBeenCalledWith(event, { tenantId: 'tenant-1' }, 'invoice-1')
    expect(detail).toMatchObject({ invoiceAvailable: false, invoice: null })
  })

  it('does not expand a former primary now living as roommate elsewhere to the old invoice', async () => {
    mocks.resolveHousing.mockResolvedValue({ assignmentRole: 'roommate', contractId: 'contract-elsewhere' })
    mocks.findVisible.mockResolvedValue(recipient())
    mocks.findInvoiceSummary.mockResolvedValue(null)
    const detail = await (await service()).getDetail(event, tenantUser, '11111111-1111-4111-8111-111111111111', today)

    expect(mocks.resolveHousing).toHaveBeenCalledWith(event, 'tenant-1', today)
    expect(mocks.findInvoiceSummary).toHaveBeenCalledWith(event, { contractId: 'contract-elsewhere' }, 'invoice-1')
    expect(detail).toMatchObject({ invoiceAvailable: false, invoice: null })
  })

  it('returns not found for another tenant notification and never updates it', async () => {
    const svc = await service()
    mocks.findVisible.mockResolvedValue(null)

    await expect(svc.getDetail(event, tenantUser, '22222222-2222-4222-8222-222222222222', today))
      .rejects.toMatchObject({ statusCode: 404 })
    await expect(svc.markRead(event, tenantUser, '22222222-2222-4222-8222-222222222222'))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.findVisible).toHaveBeenCalledWith(event, 'tenant-1', '22222222-2222-4222-8222-222222222222')
    expect(mocks.markRead).not.toHaveBeenCalled()
  })

  it('titles announcement inbox rows with the announcement title and no body', async () => {
    mocks.list.mockResolvedValue({ items: [announcementRecipient()], total: 1 })
    const result = await (await service()).list(event, tenantUser, { filter: 'all', page: 1, limit: 20 })
    expect(result.data[0]).toEqual({
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'announcement.published',
      title: 'Cúp nước sáng thứ Bảy',
      createdAt: '2026-12-04T01:00:00Z',
      readAt: null,
      isRead: false,
    })
    expect(JSON.stringify(result.data)).not.toContain('8:00')
  })

  it('shows announcement title and body to a recipient without any invoice lookup', async () => {
    mocks.findVisible.mockResolvedValue(announcementRecipient())
    const detail = await (await service()).getDetail(event, tenantUser, '33333333-3333-4333-8333-333333333333', today)
    expect(detail).toMatchObject({
      kind: 'announcement.published',
      title: 'Cúp nước sáng thứ Bảy',
      announcement: { title: 'Cúp nước sáng thứ Bảy', body: 'Tạm ngừng cấp nước từ 8:00 đến 11:00.' },
      invoiceAvailable: false,
      invoice: null,
    })
    expect(mocks.findInvoiceSummary).not.toHaveBeenCalled()
    expect(mocks.resolveHousing).not.toHaveBeenCalled()
  })

  it('hides announcement content from a tenant who is not a recipient', async () => {
    mocks.findVisible.mockResolvedValue(null)
    await expect((await service()).getDetail(event, tenantUser, '33333333-3333-4333-8333-333333333333', today))
      .rejects.toMatchObject({ statusCode: 404 })
  })

  it('returns not found for malformed ids without querying', async () => {
    const svc = await service()
    await expect(svc.getDetail(event, tenantUser, 'not-a-uuid', today)).rejects.toMatchObject({ statusCode: 404 })
    await expect(svc.markRead(event, tenantUser, 'not-a-uuid')).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.findVisible).not.toHaveBeenCalled()
  })

  it('marks the caller recipient read and is idempotent', async () => {
    const svc = await service()
    const id = '8b0b1d9e-3d2f-4c1a-9a55-2c4c4a1f0d11'
    mocks.findVisible.mockResolvedValueOnce(recipient({ notification_id: id }))
    const first = await svc.markRead(event, tenantUser, id)
    expect(mocks.markRead).toHaveBeenCalledWith(event, 'tenant-1', id, expect.any(String))
    expect(first).toMatchObject({ isRead: true, readAt: '2026-12-05T02:00:00.000Z' })

    mocks.findVisible.mockResolvedValueOnce(recipient({ notification_id: id, read_at: '2026-12-04T00:00:00Z' }))
    const second = await svc.markRead(event, tenantUser, id)
    expect(mocks.markRead).toHaveBeenCalledTimes(1)
    expect(second).toMatchObject({ isRead: true, readAt: '2026-12-04T00:00:00Z' })
  })

  it('marks every visible unread notification of the caller read', async () => {
    mocks.markAllRead.mockResolvedValue(3)
    const result = await (await service()).markAllRead(event, tenantUser)
    expect(mocks.markAllRead).toHaveBeenCalledWith(event, 'tenant-1', expect.any(String))
    expect(result).toEqual({ updatedCount: 3 })
  })

  it('rejects a non-tenant role before resolving any tenant scope', async () => {
    const svc = await service()
    await expect(svc.getSummary(event, adminUser)).rejects.toMatchObject({ statusCode: 403 })
    await expect(svc.list(event, adminUser, { filter: 'all', page: 1, limit: 20 })).rejects.toMatchObject({ statusCode: 403 })
    await expect(svc.markAllRead(event, adminUser)).rejects.toMatchObject({ statusCode: 403 })
    expect(mocks.resolveTenantId).not.toHaveBeenCalled()
    expect(mocks.summary).not.toHaveBeenCalled()
    expect(mocks.markAllRead).not.toHaveBeenCalled()
  })

  it('rejects a disabled or banned portal link the same way as other tenant reads', async () => {
    const svc = await service()
    mocks.resolveTenantId.mockRejectedValue({ statusCode: 404, data: { error: { code: 'NOT_FOUND' } } })
    await expect(svc.list(event, tenantUser, { filter: 'all', page: 1, limit: 20 })).rejects.toMatchObject({ statusCode: 404 })
    await expect(svc.getSummary(event, tenantUser)).rejects.toMatchObject({ statusCode: 404 })
    await expect(svc.markAllRead(event, tenantUser)).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.summary).not.toHaveBeenCalled()
    expect(mocks.markAllRead).not.toHaveBeenCalled()
  })
})
