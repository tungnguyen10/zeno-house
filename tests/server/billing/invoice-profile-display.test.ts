import { beforeEach, describe, expect, it, vi } from 'vitest'

const signAsset = vi.fn()
vi.mock('../../../server/repositories/building-invoice-profiles', () => ({
  BuildingInvoiceProfileRepository: { signAsset },
}))

const snapshot = {
  schema_version: 1,
  bank_name: 'VIB',
  account_holder: 'NGUYỄN TUẤN ANH',
  account_number: '375675817',
  transfer_content: 'zeno-P04-inv-2026-07-0009-07/2026',
  qr_image_path: 'building-1/qr/shared.webp',
  logo_image_path: 'building-1/logo/shared.webp',
  snapshotted_at: '2026-07-20T00:00:00.000Z',
}

describe('InvoiceProfileDisplayService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signAsset.mockImplementation(async (_event, path) => `signed:${path}`)
  })

  it('maps immutable snapshots and signs each unique path once per batch', async () => {
    const { InvoiceProfileDisplayService } = await import(
      '../../../server/services/billing/invoice-profile-display'
    )

    const result = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, new Map([
      ['invoice-1', snapshot],
      ['invoice-2', snapshot],
    ]))

    expect(result.get('invoice-1')).toMatchObject({
      bankName: 'VIB',
      qrImageUrl: 'signed:building-1/qr/shared.webp',
      logoImageUrl: 'signed:building-1/logo/shared.webp',
    })
    expect(result.get('invoice-2')).toEqual(result.get('invoice-1'))
    expect(signAsset).toHaveBeenCalledTimes(2)
  })

  it('returns null for missing or unsupported snapshots without using current profile data', async () => {
    const { InvoiceProfileDisplayService } = await import(
      '../../../server/services/billing/invoice-profile-display'
    )

    const result = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, new Map([
      ['invoice-1', null],
      ['invoice-2', { ...snapshot, schema_version: 2 }],
    ]))

    expect(result.get('invoice-1')).toBeNull()
    expect(result.get('invoice-2')).toBeNull()
    expect(signAsset).not.toHaveBeenCalled()
  })

  it('keeps payment instructions available when a snapshotted QR object is missing', async () => {
    signAsset.mockImplementation(async (_event, path) => {
      if (path === snapshot.qr_image_path) throw new Error('Object not found')
      return `signed:${path}`
    })
    const { InvoiceProfileDisplayService } = await import(
      '../../../server/services/billing/invoice-profile-display'
    )

    const result = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, new Map([
      ['invoice-1', snapshot],
    ]))

    expect(result.get('invoice-1')).toMatchObject({
      bankName: 'VIB',
      accountHolder: 'NGUYỄN TUẤN ANH',
      accountNumber: '375675817',
      transferContent: 'zeno-P04-inv-2026-07-0009-07/2026',
      qrImageUrl: null,
      logoImageUrl: 'signed:building-1/logo/shared.webp',
    })
  })

  it('returns text fields with null asset URLs and never signs when signAssets is false', async () => {
    const { InvoiceProfileDisplayService } = await import('../../../server/services/billing/invoice-profile-display')

    const result = await InvoiceProfileDisplayService.resolveMany(
      { context: {} } as never,
      new Map([['invoice-1', snapshot]]),
      { signAssets: false },
    )

    expect(result.get('invoice-1')).toEqual({
      bankName: 'VIB',
      accountHolder: 'NGUYỄN TUẤN ANH',
      accountNumber: '375675817',
      transferContent: 'zeno-P04-inv-2026-07-0009-07/2026',
      qrImageUrl: null,
      logoImageUrl: null,
      snapshottedAt: '2026-07-20T00:00:00.000Z',
    })
    expect(signAsset).not.toHaveBeenCalled()
  })

  it('still signs assets by default and when signAssets is true', async () => {
    const { InvoiceProfileDisplayService } = await import('../../../server/services/billing/invoice-profile-display')
    const snapshots = new Map([['invoice-1', snapshot]])

    const byDefault = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, snapshots)
    const explicit = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, snapshots, { signAssets: true })

    expect(byDefault.get('invoice-1')?.qrImageUrl).toBe(`signed:${snapshot.qr_image_path}`)
    expect(explicit.get('invoice-1')).toEqual(byDefault.get('invoice-1'))
    expect(signAsset).toHaveBeenCalledTimes(4)
  })

  it.each([
    { failed: 'qr', qrImageUrl: null, logoImageUrl: `signed:${snapshot.logo_image_path}` },
    { failed: 'logo', qrImageUrl: `signed:${snapshot.qr_image_path}`, logoImageUrl: null },
    { failed: 'both', qrImageUrl: null, logoImageUrl: null },
  ])('preserves historical payment text when $failed signing fails for a batch', async ({ failed, qrImageUrl, logoImageUrl }) => {
    signAsset.mockImplementation(async (_event, path: string) => {
      if (failed === 'both' || (failed === 'qr' && path === snapshot.qr_image_path)
        || (failed === 'logo' && path === snapshot.logo_image_path)) {
        throw new Error('Storage service temporarily unavailable')
      }
      return `signed:${path}`
    })
    const { InvoiceProfileDisplayService } = await import('../../../server/services/billing/invoice-profile-display')

    const result = await InvoiceProfileDisplayService.resolveMany({ context: {} } as never, new Map([
      ['invoice-1', snapshot], ['invoice-2', snapshot],
    ]))

    expect(result.get('invoice-1')).toEqual({
      bankName: snapshot.bank_name,
      accountHolder: snapshot.account_holder,
      accountNumber: snapshot.account_number,
      transferContent: snapshot.transfer_content,
      snapshottedAt: snapshot.snapshotted_at,
      qrImageUrl,
      logoImageUrl,
    })
    expect(result.get('invoice-2')).toEqual(result.get('invoice-1'))
    expect(signAsset).toHaveBeenCalledTimes(2)
  })
})
