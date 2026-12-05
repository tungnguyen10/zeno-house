import type { H3Event } from 'h3'
import { db as serverSupabaseClient } from '../../utils/db'

/** Privacy-safe clone RPC result; the RPC is newer than the generated database types. */
export interface QaCloneRpcResult {
  building_id: string
  source_building_id: string
  replayed: boolean
  counts: Record<string, number>
}

interface QaFlagRow {
  is_qa?: boolean | null
}

const QA_CLONE_ERRORS: Record<string, () => never> = {
  QA_CLONE_NAME_INVALID: () => throwValidationError('Tên tòa QA phải có chữ "QA" và dài 2–100 ký tự.'),
  QA_CLONE_SOURCE_NOT_FOUND: () => throwNotFound('Không tìm thấy tòa nhà'),
  QA_CLONE_SOURCE_IS_QA: () => throwConflict('Không thể tạo bản sao QA từ một tòa QA.', { reason: 'QA_CLONE_SOURCE_IS_QA' }),
  QA_CLONE_LEGACY_RECONCILIATION_REQUIRED: () => throwConflict(
    'Yêu cầu này đã được xử lý bằng phiên bản sao chép cũ. Cần kiểm tra bản sao hiện có trước khi tạo lại.',
    { reason: 'QA_CLONE_LEGACY_RECONCILIATION_REQUIRED' },
  ),
  QA_CLONE_IDEMPOTENCY_CONFLICT: () => throwConflict(
    'Yêu cầu tạo bản sao QA bị trùng với một thao tác khác. Vui lòng tải lại trang và thử lại.',
    { reason: 'QA_CLONE_IDEMPOTENCY_CONFLICT' },
  ),
  QA_CLONE_SOURCE_CHANGED: () => throwConflict(
    'Dữ liệu tòa gốc vừa thay đổi trong lúc sao chép. Vui lòng thử lại.',
    { reason: 'QA_CLONE_SOURCE_CHANGED' },
  ),
}

/** Errors raised by triggers on copied tables when legacy source data violates a current invariant. */
const SOURCE_DATA_ERROR = /^(TENANT_BUSY|CHECKOUT_[A-Z_]+|ROOM_[A-Z_]+|PERIOD_CLOSED_LOCKED|CONTRACT_RENEWED_RECEIPT_LOCKED|CONTRACT_INVENTORY_LOCKED|QA_CLONE_PHONE_EXHAUSTED)$/

function throwQaCloneError(error: { message?: string }): void {
  const message = String(error.message ?? '')
  QA_CLONE_ERRORS[message]?.()
  if (SOURCE_DATA_ERROR.test(message)) {
    throwConflict(
      'Không thể sao chép vì dữ liệu tòa gốc chưa nhất quán. Không có dữ liệu nào được tạo.',
      { reason: 'QA_CLONE_SOURCE_DATA', code: message },
    )
  }
}

/**
 * QA building lookups and the atomic clone RPC. Split from the building repository because the
 * tenant-facing write guard calls `isQaBuilding` from many services.
 */
export const BuildingQaRepository = {
  async isQaBuilding(event: H3Event, buildingId: string): Promise<boolean> {
    const client = serverSupabaseClient(event)
    const { data, error } = await client
      .from('buildings')
      .select('is_qa' as never)
      .eq('id', buildingId)
      .maybeSingle()
    if (error) throwDbError(error, 'buildings.isQaBuilding')
    return (data as QaFlagRow | null)?.is_qa === true
  },

  async cloneForQa(
    event: H3Event,
    input: { actorId: string, sourceBuildingId: string, name: string, idempotencyKey: string },
  ): Promise<QaCloneRpcResult> {
    // Authorization is enforced in BuildingQaCloneService; the RPC is service_role only.
    const client = serverSupabaseClient(event)
    const args = {
      p_actor: input.actorId,
      p_source_building: input.sourceBuildingId,
      p_name: input.name,
      p_idempotency_key: input.idempotencyKey,
    } as never
    // Never fall back to the legacy clone: it copies real identity/payment data.
    const { data, error } = await client.rpc('clone_building_for_qa_sanitized' as never, args)
    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202') {
        throw createError({
          statusCode: 503,
          data: { error: { code: 'QA_CLONE_NOT_READY', message: 'Chức năng sao chép QA đang chờ xác minh bảo vệ dữ liệu. Vui lòng thử lại sau.' } },
        })
      }
      throwQaCloneError(error)
      throwDbError(error, 'buildings.cloneForQa')
    }
    const result = data as QaCloneRpcResult | null
    if (!result?.building_id) {
      throwInternal(new Error('Privacy-safe clone returned an unexpected shape'), 'buildings.cloneForQa.result')
    }
    return result
  },
}
