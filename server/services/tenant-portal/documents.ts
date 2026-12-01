import type { H3Event } from 'h3'
import { randomUUID } from 'node:crypto'
import type { AuthUser } from '~/types/auth'
import type { TenantDocument, TenantDocumentAccess } from '~/types/tenant-portal'
import { mapTenantDocument } from '~/utils/mappers/tenant-portal'
import {
  TENANT_DOCUMENT_MAX_BYTES,
  TENANT_DOCUMENT_MIME_TYPES,
  tenantDocumentUploadSchema,
} from '~/utils/validators/tenant-portal'
import {
  TenantDocumentRepository,
  TENANT_DOCUMENT_SIGNED_URL_TTL_SECONDS,
  type TenantDocumentObject,
} from '../../repositories/tenant-portal/documents'
import { throwForbidden, throwNotFound, throwValidationError } from '../../utils/errors'
import { can } from '../../utils/permissions'
import { resolveTenantId } from '../../utils/scope'
import { ContractRepository } from '../../repositories/contracts'
import { AuditService } from '../audit'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'

const EXTENSIONS: Record<(typeof TENANT_DOCUMENT_MIME_TYPES)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

async function withSignedUrl(
  event: H3Event,
  document: TenantDocumentObject,
): Promise<TenantDocument> {
  let signedUrl: string | null = null
  try {
    signedUrl = await TenantDocumentRepository.createSignedUrl(event, document.path)
  }
  catch {
    // Signing is optional metadata. The repository logs the storage failure;
    // the owned file remains saved and can request access again independently.
  }
  return mapTenantDocument(document, signedUrl)
}

function validateUpload(file: { name: string; mimeType: string; data: Buffer }) {
  if (!TENANT_DOCUMENT_MIME_TYPES.includes(
    file.mimeType as (typeof TENANT_DOCUMENT_MIME_TYPES)[number],
  )) {
    throwValidationError('Tài liệu phải là tệp jpeg, png, webp hoặc pdf')
  }
  if (file.data.length > TENANT_DOCUMENT_MAX_BYTES) {
    throwValidationError('Tài liệu không được vượt quá 5MB')
  }

  const result = tenantDocumentUploadSchema.safeParse({
    name: file.name,
    mimeType: file.mimeType,
    size: file.data.length,
  })
  if (!result.success) {
    throwValidationError('Tệp tài liệu không hợp lệ', result.error.flatten())
  }
  return result.data
}

export const TenantDocumentService = {
  async list(event: H3Event, user: AuthUser): Promise<TenantDocument[]> {
    if (!can(user, 'tenant.documents.read')) throwForbidden('Không có quyền xem tài liệu')
    const tenantId = await resolveTenantId(event, user)
    const documents = await TenantDocumentRepository.list(event, tenantId)
    return Promise.all(documents.map(document => withSignedUrl(event, document)))
  },

  async download(event: H3Event, user: AuthUser, id: string): Promise<TenantDocumentAccess> {
    if (!can(user, 'tenant.documents.read')) throwForbidden('Không có quyền xem tài liệu')
    const tenantId = await resolveTenantId(event, user)
    const documents = await TenantDocumentRepository.list(event, tenantId)
    const document = documents.find(item => item.id === id)
    if (!document) throwNotFound('Không tìm thấy tài liệu')
    // Never accept a storage path from the browser. Resolve the object inside
    // the current tenant's folder before creating a fresh short-lived link.
    return {
      url: await TenantDocumentRepository.createSignedUrl(event, document.path),
      expiresIn: TENANT_DOCUMENT_SIGNED_URL_TTL_SECONDS,
    }
  },

  async upload(
    event: H3Event,
    user: AuthUser,
    file: { name: string; mimeType: string; data: Buffer },
  ): Promise<TenantDocument> {
    if (!can(user, 'tenant.documents.write')) throwForbidden('Không có quyền tải tài liệu')
    const metadata = validateUpload(file)
    const tenantId = await resolveTenantId(event, user)
    const contract = await ContractRepository.findActiveByTenantId(event, tenantId)
    const extension = EXTENSIONS[metadata.mimeType]
    const path = `${tenantId}/${randomUUID()}.${extension}`
    const uploaded = await TenantDocumentRepository.upload(event, path, {
      name: metadata.name,
      mimeType: metadata.mimeType,
      data: file.data,
    })

    const document: TenantDocumentObject = {
      id: uploaded.id,
      path: uploaded.path,
      name: metadata.name,
      mimeType: metadata.mimeType,
      size: metadata.size,
      createdAt: new Date().toISOString(),
    }
    await AuditService.append(event, user, {
      building_id: contract?.buildingId ?? null,
      action: AUDIT_ACTIONS.TENANT_DOCUMENT_UPLOADED,
      entity_type: 'tenant_document',
      entity_id: uploaded.id,
      after_data: {
        id: uploaded.id,
        name: metadata.name,
        mime_type: metadata.mimeType,
        size: metadata.size,
      },
      metadata: { tenant_id: tenantId },
    })
    return withSignedUrl(event, document)
  },

  async remove(event: H3Event, user: AuthUser, id: string): Promise<void> {
    if (!can(user, 'tenant.documents.write')) throwForbidden('Không có quyền xóa tài liệu')
    const tenantId = await resolveTenantId(event, user)
    const contract = await ContractRepository.findActiveByTenantId(event, tenantId)
    const documents = await TenantDocumentRepository.list(event, tenantId)
    const document = documents.find(item => item.id === id)
    if (!document) throwNotFound('Không tìm thấy tài liệu')
    await TenantDocumentRepository.remove(event, document.path)
    await AuditService.append(event, user, {
      building_id: contract?.buildingId ?? null,
      action: AUDIT_ACTIONS.TENANT_DOCUMENT_REMOVED,
      entity_type: 'tenant_document',
      entity_id: document.id,
      before_data: {
        id: document.id,
        name: document.name,
        mime_type: document.mimeType,
        size: document.size,
        created_at: document.createdAt,
      },
      metadata: { tenant_id: tenantId },
    })
  },
}
