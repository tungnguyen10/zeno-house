import { z } from 'zod'
import { tenantPhoneSchema } from '../tenant-identity'
import { tenantIdImageSideSchema } from './tenants'
import { passwordSchema } from './password'

export const TENANT_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024
export const TENANT_DOCUMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const

export const tenantDocumentIdSchema = z.uuid()

export const tenantDocumentUploadSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mimeType: z.enum(TENANT_DOCUMENT_MIME_TYPES),
  size: z.number().int().positive().max(TENANT_DOCUMENT_MAX_BYTES),
})

export const tenantSupportRequestCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000),
  invoiceId: z.uuid().optional(),
  attachment: tenantDocumentUploadSchema.optional(),
})

export const tenantIdentityImageSideSchema = tenantIdImageSideSchema
export const TENANT_IDENTITY_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export const tenantIdentityImageUploadSchema = z.object({
  mimeType: z.enum(TENANT_IDENTITY_IMAGE_MIME_TYPES),
  size: z.number().int().positive().max(TENANT_DOCUMENT_MAX_BYTES),
})

export const tenantProfileUpdateSchema = z.object({
  phone: tenantPhoneSchema.optional(),
  occupation: z.string().trim().max(100, 'Nghề nghiệp quá dài').nullable().optional(),
  emergency_contact_name: z.string().trim().max(100, 'Tên liên hệ khẩn cấp quá dài').nullable().optional(),
  emergency_contact_phone: z.string().trim().max(20, 'SĐT khẩn cấp quá dài').nullable().optional(),
}).strict().refine(input => Object.keys(input).length > 0, {
  message: 'Cần ít nhất một trường liên hệ hợp lệ',
})

const tenantPasswordSchema = passwordSchema

export const tenantPasswordChangeSchema = z.object({
  current_password: tenantPasswordSchema,
  password: tenantPasswordSchema,
  password_confirmation: tenantPasswordSchema,
}).superRefine((input, context) => {
  if (input.password !== input.password_confirmation) {
    context.addIssue({
      code: 'custom',
      path: ['password_confirmation'],
      message: 'Mật khẩu xác nhận không khớp',
    })
  }
  if (input.password === input.current_password) {
    context.addIssue({
      code: 'custom',
      path: ['password'],
      message: 'Mật khẩu mới phải khác mật khẩu hiện tại',
    })
  }
})

export const tenantInvoiceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  scope: z.enum(['outstanding', 'history']).optional(),
})

export type TenantProfileUpdateInput = z.infer<typeof tenantProfileUpdateSchema>
export type TenantPasswordChangeInput = z.infer<typeof tenantPasswordChangeSchema>
export type TenantInvoiceListQuery = z.infer<typeof tenantInvoiceListQuerySchema>
export type TenantDocumentUploadMetadata = z.infer<typeof tenantDocumentUploadSchema>
export type TenantSupportRequestCreateInput = z.infer<typeof tenantSupportRequestCreateSchema>
export type TenantIdentityImageSide = z.infer<typeof tenantIdentityImageSideSchema>
