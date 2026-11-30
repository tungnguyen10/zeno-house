import type { H3Event } from 'h3'
import { randomUUID } from 'node:crypto'
import type { AuthUser } from '~/types/auth'
import type { TenantSupportRequest } from '~/types/tenant-portal'
import type { TenantSupportRequestInvoiceContext, TenantSupportRequestPage } from '~/types/tenant-support-requests'
import { tenantSupportRequestInvoiceQuerySchema, tenantSupportRequestListQuerySchema } from '~/utils/validators/tenant-support-requests'
import { mapTenantSupportRequestInvoiceContext } from '~/utils/mappers/tenant-support-requests'
import { AUDIT_ACTIONS } from '~/utils/constants/audit'
import { mapTenantSupportRequest, type TenantSupportRequestRow } from '~/utils/mappers/tenant-portal'
import type { TENANT_DOCUMENT_MIME_TYPES } from '~/utils/validators/tenant-portal'
import { tenantSupportRequestCreateSchema } from '~/utils/validators/tenant-portal'
import { TenantDocumentRepository } from '../../repositories/tenant-portal/documents'
import { TenantSupportRequestRepository } from '../../repositories/tenant-portal/requests'
import { TenantHousingRepository } from '../../repositories/tenant-portal/housing'
import { throwConflict, throwForbidden, throwNotFound, throwValidationError } from '../../utils/errors'
import { can } from '../../utils/permissions'
import { resolveTenantId } from '../../utils/scope'
import { AuditService } from '../audit'
import { resolveTenantInvoiceScope } from './invoice-scope'

type TenantRequestAttachment = {
  name: string
  mimeType: string
  data: Buffer
}

export interface TenantSupportRequestSubmission {
  title: string
  description: string
  invoiceId?: string
  attachment?: TenantRequestAttachment
}

const EXTENSIONS: Record<(typeof TENANT_DOCUMENT_MIME_TYPES)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

function todayInHoChiMinh(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function withSignedAttachment(
  event: H3Event,
  row: TenantSupportRequestRow,
): Promise<TenantSupportRequest> {
  let signedUrl: string | null = null
  let unavailable = false
  if (row.attachment_path) {
    const [tenantId, scope, ...segments] = row.attachment_path.split('/')
    const isOwnedRequestPath = tenantId === row.tenant_id
      && scope === 'requests'
      && segments.length > 0
      && segments.every(segment => segment !== '' && segment !== '.' && segment !== '..')
    if (isOwnedRequestPath) {
      try { signedUrl = await TenantDocumentRepository.createSignedUrl(event, row.attachment_path) }
      catch { unavailable = true }
    }
    if (!signedUrl) unavailable = true
  }
  // One expired/missing object must never hide the request or turn a successful
  // creation into an apparent failure that encourages duplicate submissions.
  return mapTenantSupportRequest(row, signedUrl, unavailable)
}

function parseSubmission(input: TenantSupportRequestSubmission) {
  const attachment = input.attachment
    ? {
        name: input.attachment.name,
        mimeType: input.attachment.mimeType,
        size: input.attachment.data.length,
      }
    : undefined
  const parsed = tenantSupportRequestCreateSchema.safeParse({ ...input, attachment })
  if (!parsed.success) {
    throwValidationError('Yêu cầu hỗ trợ không hợp lệ', parsed.error.flatten())
  }
  return parsed.data
}

async function authorizeInvoiceContext(event: H3Event, user: AuthUser, tenantId: string, invoiceId: string, today: string) {
  if (!can(user, 'tenant.invoices.read')) throwForbidden('Không có quyền xem hóa đơn')
  const scope = await resolveTenantInvoiceScope(event, tenantId, today)
  const invoice = await TenantSupportRequestRepository.findInvoiceContext(event, scope, invoiceId)
  if (!invoice || invoice.id !== invoiceId
    || ('contractId' in scope ? invoice.contract_id !== scope.contractId : invoice.tenant_id !== scope.tenantId)) {
    throwNotFound('Không tìm thấy hóa đơn')
  }
  return invoice
}

export const TenantSupportRequestService = {
  async invoiceContext(event: H3Event, user: AuthUser, invoiceId: string, today = todayInHoChiMinh()): Promise<TenantSupportRequestInvoiceContext> {
    if (!can(user, 'tenant.requests.write')) throwForbidden('Không có quyền tạo yêu cầu hỗ trợ')
    if (!tenantSupportRequestInvoiceQuerySchema.safeParse({ invoiceId }).success) throwNotFound('Không tìm thấy hóa đơn')
    const tenantId = await resolveTenantId(event, user)
    return mapTenantSupportRequestInvoiceContext(await authorizeInvoiceContext(event, user, tenantId, invoiceId, today))
  },

  async list(event: H3Event, user: AuthUser, input: unknown = {}): Promise<TenantSupportRequestPage> {
    if (!can(user, 'tenant.requests.read')) {
      throwForbidden('Không có quyền xem yêu cầu hỗ trợ')
    }
    const parsed = tenantSupportRequestListQuerySchema.safeParse(input)
    if (!parsed.success) throwValidationError('Trang yêu cầu không hợp lệ')
    const query = parsed.data
    const tenantId = await resolveTenantId(event, user)
    const { rows, total } = await TenantSupportRequestRepository.listByTenantId(event, tenantId, query)
    return {
      data: await Promise.all(rows.map(row => withSignedAttachment(event, row))),
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    }
  },

  async detail(event: H3Event, user: AuthUser, id: string): Promise<TenantSupportRequest> {
    if (!can(user, 'tenant.requests.read')) throwForbidden('Không có quyền xem yêu cầu hỗ trợ')
    const tenantId = await resolveTenantId(event, user)
    const row = await TenantSupportRequestRepository.findByTenantId(event, tenantId, id)
    if (!row || row.tenant_id !== tenantId) throwNotFound('Không tìm thấy yêu cầu')
    return withSignedAttachment(event, row)
  },

  async create(
    event: H3Event,
    user: AuthUser,
    input: TenantSupportRequestSubmission,
    today = todayInHoChiMinh(),
  ): Promise<TenantSupportRequest> {
    if (!can(user, 'tenant.requests.write')) {
      throwForbidden('Không có quyền tạo yêu cầu hỗ trợ')
    }
    const parsed = parseSubmission(input)
    const tenantId = await resolveTenantId(event, user)
    const invoice = parsed.invoiceId ? await authorizeInvoiceContext(event, user, tenantId, parsed.invoiceId, today) : null
    const context = invoice
      ? { buildingId: invoice.building_id, contractId: invoice.contract_id }
      : await TenantHousingRepository.resolveActive(event, tenantId, today)
    if (!context) throwConflict('Người thuê không có hợp đồng đang hoạt động')

    let attachmentPath: string | null = null
    if (input.attachment && parsed.attachment) {
      const extension = EXTENSIONS[parsed.attachment.mimeType]
      const requestedPath = `${tenantId}/requests/${randomUUID()}.${extension}`
      const uploaded = await TenantDocumentRepository.upload(event, requestedPath, {
        name: parsed.attachment.name,
        mimeType: parsed.attachment.mimeType,
        data: input.attachment.data,
      })
      attachmentPath = uploaded.path
    }

    let stored: TenantSupportRequestRow
    try {
      stored = await TenantSupportRequestRepository.create(event, {
        tenant_id: tenantId,
        building_id: context.buildingId,
        contract_id: context.contractId,
        invoice_id: invoice?.id ?? null,
        title: parsed.title,
        description: parsed.description,
        attachment_path: attachmentPath,
      })
    }
    catch (error) {
      if (attachmentPath) await TenantDocumentRepository.remove(event, attachmentPath)
      throw error
    }

    const result = await withSignedAttachment(event, stored)
    await AuditService.append(event, user, {
      building_id: context.buildingId,
      action: AUDIT_ACTIONS.SUPPORT_REQUEST_CREATED,
      entity_type: 'support_request',
      entity_id: stored.id,
      after_data: {
        id: stored.id,
        tenant_id: stored.tenant_id,
        building_id: stored.building_id,
        contract_id: stored.contract_id,
        invoice_id: stored.invoice_id ?? null,
        status: stored.status,
        created_at: stored.created_at,
        has_attachment: Boolean(stored.attachment_path),
      },
    })
    return result
  },

  async listForOperator(event: H3Event, user: AuthUser): Promise<TenantSupportRequest[]> {
    if (!can(user, 'tenants.read')) {
      throwForbidden('Không có quyền xem yêu cầu hỗ trợ')
    }
    const { TenantSupportRequestOperatorService } = await import('./operator-requests')
    return (await TenantSupportRequestOperatorService.list(event, user, {})).data
  },
}
