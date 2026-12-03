import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingInvoiceProfile } from '~/types/building-invoice-profile'
import type { BuildingInvoiceProfileFieldsInput } from '~/utils/validators/building-invoice-profile'
import { mapBuildingInvoiceProfile } from '~/utils/mappers/building-invoice-profile'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import { BuildingRepository } from '../../repositories/buildings'
import { BuildingInvoiceProfileRepository } from '../../repositories/building-invoice-profiles'
import { assertBuildingScope } from '../../utils/scope'
import { assertPhase01WriteAllowed } from '../../utils/phase01-write-guard'
import { AuditService } from '../audit'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface InvoiceProfileImage {
  filename?: string
  type?: string
  data: Buffer
}

export interface SaveBuildingInvoiceProfile {
  fields: BuildingInvoiceProfileFieldsInput
  qrImage?: InvoiceProfileImage
  logoImage?: InvoiceProfileImage
  removeLogo: boolean
}

function isMissingInvoiceProfileRpc(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as Record<string, unknown>
  const message = typeof record.message === 'string' ? record.message : ''
  const details = typeof record.details === 'string' ? record.details : ''
  const code = typeof record.code === 'string' ? record.code : ''

  return code === 'PGRST202'
    || code === '42883'
    || message.includes('upsert_building_invoice_profile')
    || details.includes('upsert_building_invoice_profile')
}

async function persistProfileWithFallback(
  event: H3Event,
  user: AuthUser,
  building: Awaited<ReturnType<typeof requireBuilding>>,
  existing: Awaited<ReturnType<typeof BuildingInvoiceProfileRepository.findByBuildingId>>,
  input: SaveBuildingInvoiceProfile,
  uploadedPaths: { qrImagePath: string | null; logoImagePath: string | null },
): Promise<{ profile: Awaited<ReturnType<typeof BuildingInvoiceProfileRepository.findByBuildingId>>; backfilledCount: number }> {
  // Resolve the QR path against the existing snapshot so an update that does not
  // re-upload the QR never sends null into the NOT NULL qr_image_path column.
  const resolvedQrImagePath = uploadedPaths.qrImagePath ?? existing?.qr_image_path ?? null
  const resolvedLogoImagePath = input.removeLogo
    ? null
    : uploadedPaths.logoImagePath ?? existing?.logo_image_path ?? null
  try {
    return await BuildingInvoiceProfileRepository.saveWithLegacyBackfill(event, {
      buildingId: building.id,
      actorId: user.id!,
      bankName: input.fields.bank_name,
      accountHolder: input.fields.account_holder,
      accountNumber: input.fields.account_number,
      transferContentTemplate: input.fields.transfer_content_template,
      qrImagePath: resolvedQrImagePath,
      logoImagePath: resolvedLogoImagePath,
      removeLogo: input.removeLogo,
    })
  }
  catch (error) {
    if (!isMissingInvoiceProfileRpc(error)) throwDbError(error, 'buildingInvoiceProfile.saveWithLegacyBackfill')

    const qrImagePath = uploadedPaths.qrImagePath ?? existing?.qr_image_path
    if (!qrImagePath) {
      throwValidationError('Vui lòng tải ảnh QR ngân hàng khi cấu hình lần đầu')
    }

    const logoImagePath = input.removeLogo
      ? null
      : uploadedPaths.logoImagePath ?? existing?.logo_image_path ?? null

    await BuildingInvoiceProfileRepository.saveDirect(event, {
      buildingId: building.id,
      actorId: user.id!,
      bankName: input.fields.bank_name,
      accountHolder: input.fields.account_holder,
      accountNumber: input.fields.account_number,
      transferContentTemplate: input.fields.transfer_content_template,
      qrImagePath,
      logoImagePath,
    })

    const backfilledCount = existing
      ? 0
      : await BuildingInvoiceProfileRepository.backfillLegacySnapshots(event, {
          buildingId: building.id,
          buildingCode: building.code,
          bankName: input.fields.bank_name,
          accountHolder: input.fields.account_holder,
          accountNumber: input.fields.account_number,
          transferContentTemplate: input.fields.transfer_content_template,
          qrImagePath,
          logoImagePath,
        })

    return {
      profile: await BuildingInvoiceProfileRepository.findByBuildingId(event, building.id),
      backfilledCount,
    }
  }
}

function validateImage(file: InvoiceProfileImage | undefined, label: string): void {
  if (!file) return
  if (!file.type || !IMAGE_TYPES.has(file.type)) {
    throwValidationError(`${label} phải có định dạng JPEG, PNG hoặc WebP`)
  }
  if (file.data.length > MAX_IMAGE_BYTES) {
    throwValidationError(`${label} không được vượt quá 5MB`)
  }
}

async function requireBuilding(event: H3Event, identifier: string) {
  const building = await BuildingRepository.findByIdentifier(event, identifier)
  if (!building) throwNotFound('Không tìm thấy tòa nhà')
  return building
}

async function toDto(
  event: H3Event,
  row: Awaited<ReturnType<typeof BuildingInvoiceProfileRepository.findByBuildingId>>,
): Promise<BuildingInvoiceProfile | null> {
  if (!row) return null
  const [qrImageUrl, logoImageUrl] = await Promise.all([
    BuildingInvoiceProfileRepository.signAsset(event, row.qr_image_path),
    row.logo_image_path
      ? BuildingInvoiceProfileRepository.signAsset(event, row.logo_image_path)
      : Promise.resolve(null),
  ])
  return mapBuildingInvoiceProfile(row, { qrImageUrl, logoImageUrl })
}

export const BuildingInvoiceProfileService = {
  async get(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
  ): Promise<BuildingInvoiceProfile | null> {
    if (!can(user, 'building-invoice-profile.read')) {
      throwForbidden('Không có quyền xem thông tin thanh toán của tòa nhà')
    }
    const building = await requireBuilding(event, buildingIdentifier)
    await assertBuildingScope(event, user, building.id, 'read')
    return toDto(event, await BuildingInvoiceProfileRepository.findByBuildingId(event, building.id))
  },

  async save(
    event: H3Event,
    user: AuthUser,
    buildingIdentifier: string,
    input: SaveBuildingInvoiceProfile,
  ): Promise<BuildingInvoiceProfile> {
    if (!can(user, 'building-invoice-profile.write')) {
      throwForbidden('Không có quyền cập nhật thông tin thanh toán của tòa nhà')
    }
    const building = await requireBuilding(event, buildingIdentifier)
    await assertBuildingScope(event, user, building.id, 'write')
    await assertPhase01WriteAllowed(event, building.id)
    const existing = await BuildingInvoiceProfileRepository.findByBuildingId(event, building.id)
    if (!existing && !input.qrImage) {
      throwValidationError('Vui lòng tải ảnh QR ngân hàng khi cấu hình lần đầu')
    }
    validateImage(input.qrImage, 'Ảnh QR')
    validateImage(input.logoImage, 'Logo tòa nhà')

    const uploadedPaths: string[] = []
    let qrImagePath: string | null = null
    let logoImagePath: string | null = null
    let saved: { profile: Awaited<ReturnType<typeof BuildingInvoiceProfileRepository.findByBuildingId>>; backfilledCount: number }
    try {
      qrImagePath = input.qrImage
        ? await BuildingInvoiceProfileRepository.uploadAsset(event, building.id, 'qr', {
            type: input.qrImage.type!,
            data: input.qrImage.data,
          })
        : null
      if (qrImagePath) uploadedPaths.push(qrImagePath)

      logoImagePath = input.logoImage
        ? await BuildingInvoiceProfileRepository.uploadAsset(event, building.id, 'logo', {
            type: input.logoImage.type!,
            data: input.logoImage.data,
          })
        : null
      if (logoImagePath) uploadedPaths.push(logoImagePath)

      saved = await persistProfileWithFallback(event, user, building, existing, input, {
        qrImagePath,
        logoImagePath,
      })

    }
    catch (error) {
      if (uploadedPaths.length > 0) {
        try {
          await BuildingInvoiceProfileRepository.removeAssets(event, uploadedPaths)
        }
        catch {
          // Preserve the original persistence error; cleanup is best-effort.
        }
      }
      throw error
    }

    // Best-effort removal of superseded Storage files after successful persistence.
    const staleAssets: string[] = []
    if (qrImagePath && existing?.qr_image_path && existing.qr_image_path !== qrImagePath) {
      staleAssets.push(existing.qr_image_path)
    }
    if (existing?.logo_image_path) {
      const logoReplaced = logoImagePath && existing.logo_image_path !== logoImagePath
      if (logoReplaced || input.removeLogo) staleAssets.push(existing.logo_image_path)
    }
    // A QA clone reuses the source building's files; only this building's own prefix is ever removed.
    const ownAssets = staleAssets.filter(path => path.startsWith(`${building.id}/`))
    if (ownAssets.length > 0) {
      void Promise.resolve(BuildingInvoiceProfileRepository.removeAssets(event, ownAssets)).catch(() => {})
    }

    await AuditService.append(event, user, {
      building_id: building.id,
      action: AUDIT_ACTIONS.BUILDING_INVOICE_PROFILE_UPDATED,
      entity_type: 'building',
      entity_id: building.id,
      metadata: {
        configured_first_time: !existing,
        backfilled_count: saved.backfilledCount,
        qr_replaced: Boolean(input.qrImage),
        logo_replaced: Boolean(input.logoImage),
        logo_removed: input.removeLogo,
      },
    })

    const dto = await toDto(event, saved.profile)
    if (!dto) throwInternal(new Error('Saved profile is missing'), 'buildingInvoiceProfile.save')
    return dto
  },
}
