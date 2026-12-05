export type TenantIdentityField = 'phone' | 'id_number'

export class TenantIdentityUniqueViolation extends Error {
  constructor(readonly field: TenantIdentityField) {
    super('TENANT_IDENTITY_UNIQUE_VIOLATION')
    this.name = 'TenantIdentityUniqueViolation'
  }
}

export function throwIfTenantIdentityViolation(error: unknown): void {
  if (!error || typeof error !== 'object') return
  const record = error as { code?: unknown; message?: unknown; details?: unknown }
  if (record.code !== '23505') return
  const text = `${String(record.message ?? '')} ${String(record.details ?? '')}`
  if (text.includes('tenants_phone_uq')) throw new TenantIdentityUniqueViolation('phone')
  if (text.includes('tenants_id_number_uq')) throw new TenantIdentityUniqueViolation('id_number')
}

export function isTenantCodeViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown; details?: unknown }
  return record.code === '23505' && `${String(record.message ?? '')} ${String(record.details ?? '')}`.includes('tenants_code_uq')
}

export function throwTenantCodeConflict(): never {
  throw createError({
    statusCode: 409,
    data: { error: { code: 'TENANT_CODE_CONFLICT', message: 'Hệ thống đang tạo nhiều hồ sơ cùng lúc. Vui lòng thử lại.', details: { retryable: true } } },
  })
}
