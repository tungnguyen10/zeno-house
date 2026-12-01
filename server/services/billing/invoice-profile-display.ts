import type { H3Event } from 'h3'
import type { InvoiceProfileDisplay } from '~/types/building-invoice-profile'
import { parseStoredInvoiceProfileSnapshot } from '~/utils/mappers/building-invoice-profile'
import { BuildingInvoiceProfileRepository } from '../../repositories/building-invoice-profiles'

export const InvoiceProfileDisplayService = {
  async resolveMany(
    event: H3Event,
    snapshotsByInvoiceId: Map<string, unknown>,
    options: { signAssets?: boolean } = {},
  ): Promise<Map<string, InvoiceProfileDisplay | null>> {
    const signAssets = options.signAssets ?? true
    const signedUrlByPath = new Map<string, Promise<string | null>>()
    const sign = (path: string) => {
      const existing = signedUrlByPath.get(path)
      if (existing) return existing
      // QR and logo are optional presentation assets. A storage/signing outage
      // must not hide immutable bank instructions, charges or payment history.
      // Only signing degrades here; callers still propagate auth and data errors.
      const pending = BuildingInvoiceProfileRepository.signAsset(event, path)
        .catch(() => null)
      signedUrlByPath.set(path, pending)
      return pending
    }

    const entries = await Promise.all([...snapshotsByInvoiceId.entries()].map(async ([invoiceId, raw]) => {
      const snapshot = parseStoredInvoiceProfileSnapshot(raw)
      if (!snapshot) return [invoiceId, null] as const
      const [qrImageUrl, logoImageUrl] = signAssets
        ? await Promise.all([
          sign(snapshot.qrImagePath),
          snapshot.logoImagePath ? sign(snapshot.logoImagePath) : Promise.resolve(null),
        ])
        : [null, null]
      return [invoiceId, {
        bankName: snapshot.bankName,
        accountHolder: snapshot.accountHolder,
        accountNumber: snapshot.accountNumber,
        transferContent: snapshot.transferContent,
        qrImageUrl,
        logoImageUrl,
        snapshottedAt: snapshot.snapshottedAt,
      } satisfies InvoiceProfileDisplay] as const
    }))

    return new Map(entries)
  },
}
