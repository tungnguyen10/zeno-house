import type { H3Event } from 'h3'
import type { CheckoutDraftInput } from '~/types/checkout'
import type { CheckoutChargeInput, CheckoutChargeModesInput, CheckoutConfirmInput, CheckoutCorrectionInput, CheckoutCreditInput, CheckoutDepositShortfallAckInput, CheckoutRefundInput, CheckoutReturnInput } from '~/utils/validators/checkout'
import { mapCheckoutBundle, mapCheckoutPreview } from '~/utils/mappers/checkout'
import { db } from '../utils/db'

const emptyBundle = () => ({ checkout: null, statement: null, depositHeld: 0, creditHeld: 0, refunds: [], sources: [], schemaAvailable: false })

const ACK_DEPOSIT_SHORTFALL_RPC = 'contract_checkout_ack_deposit_shortfall'

function checkoutError(error: { message?: string; code?: string }, context: string): never {
  const message = error.message ?? ''
  // The RPC is only added by a later migration; a deployment gap must fail loudly (503), never
  // fall back to a stale/empty bundle the way the read-only `get` call does.
  if (context === ACK_DEPOSIT_SHORTFALL_RPC && (error.code === 'PGRST202' || error.code === '42883') && message.includes(context)) {
    throw createError({
      statusCode: 503,
      data: { error: { code: 'CHECKOUT_DEPOSIT_ACK_NOT_READY', message: 'Chức năng xác nhận thiếu cọc đang chờ cập nhật cơ sở dữ liệu. Vui lòng thử lại sau.' } },
    })
  }
  // The operation id is unique across contracts; reusing it elsewhere is a replay conflict, not a server error.
  if (context === ACK_DEPOSIT_SHORTFALL_RPC && error.code === '23505') {
    throwConflict('Thao tác xác nhận này đã được ghi với nội dung khác.', { reason: 'CHECKOUT_DEPOSIT_ACK_CONFLICT' })
  }
  if (context === ACK_DEPOSIT_SHORTFALL_RPC && message.includes('CHECKOUT_DRAFT_REQUIRED')) {
    throwValidationError('Cần lưu hồ sơ trả phòng trước khi xác nhận thiếu cọc.', { reason: 'CHECKOUT_DRAFT_REQUIRED' })
  }
  if (/CHECKOUT_|SETTLEMENT_|REFUND_|CREDIT_|BILLING_PERIOD_LOCKED|BILLING_INVOICE_LOCKED/.test(message)) {
    if (message.includes('CHECKOUT_READING_REQUIRED')) throwValidationError('Cần nhập chỉ số cuối cho mọi đồng hồ tính theo lượng dùng.', { reason: 'CHECKOUT_READING_REQUIRED' })
    if (message.includes('CHECKOUT_BASELINE_REQUIRED')) throwValidationError('Chưa có chỉ số đầu hoặc mốc đã tính tiền để đối chiếu.', { reason: 'CHECKOUT_BASELINE_REQUIRED' })
    if (message.includes('CHECKOUT_READING_BELOW_BASELINE')) throwValidationError('Chỉ số cuối thấp hơn mốc đã tính tiền. Cần đối soát đồng hồ trước khi trả phòng.', { reason: 'CHECKOUT_READING_BELOW_BASELINE' })
    // D-11: held deposit follows actually received deposit money — map each new shortfall-ack
    // code before the generic regex branches below, which would otherwise pick the wrong message.
    if (message.includes('CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED')) {
      throwValidationError('Tiền cọc thực nhận chưa đủ so với hợp đồng. Ghi nhận khoản cọc còn thiếu hoặc xác nhận số cọc thực nhận trước khi quyết toán.', { reason: 'CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED' })
    }
    if (message.includes('CHECKOUT_DEPOSIT_SHORTFALL_CHANGED')) {
      throwConflict('Số tiền cọc thực nhận vừa thay đổi. Tải lại và kiểm tra trước khi xác nhận.', { reason: 'CHECKOUT_DEPOSIT_SHORTFALL_CHANGED' })
    }
    if (message.includes('CHECKOUT_DEPOSIT_SHORTFALL_NONE')) {
      throwValidationError('Hợp đồng đã nhận đủ tiền cọc, không cần xác nhận thiếu cọc.', { reason: 'CHECKOUT_DEPOSIT_SHORTFALL_NONE' })
    }
    if (message.includes('CHECKOUT_DEPOSIT_ACK_CONFLICT')) {
      throwConflict('Thao tác xác nhận này đã được ghi với nội dung khác.', { reason: 'CHECKOUT_DEPOSIT_ACK_CONFLICT' })
    }
    if (message.includes('CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED')) {
      throwValidationError('Nhập lý do xác nhận thiếu cọc.', { reason: 'CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED' })
    }
    if (/NOT_FOUND/.test(message)) throwNotFound('Không tìm thấy hồ sơ trả phòng hoặc nguồn thanh toán')
    if (/INVALID|NEGATIVE|REQUIRED|MISSING|EXCEEDS|INSUFFICIENT/.test(message)) {
      throwValidationError('Dữ liệu tất toán chưa hợp lệ. Kiểm tra chỉ số, nguồn tiền và số dư.', { reason: message.match(/[A-Z][A-Z_]+/)?.[0] })
    }
    throwConflict('Dữ liệu tất toán đã thay đổi hoặc đang bị khoá. Tải lại và kiểm tra trước khi xác nhận.', { reason: message.match(/[A-Z][A-Z_]+/)?.[0] })
  }
  throwDbError(error, context)
}

async function call(event: H3Event, name: string, args: Record<string, unknown>, allowMissing = false): Promise<unknown> {
  const { data, error } = await db(event).rpc(name as never, args as never)
  // Read-only compatibility while the application is deployed before its opt-in migration.
  if (allowMissing && error?.code === 'PGRST202' && error.message.includes(name)) return emptyBundle()
  if (error) checkoutError(error, name)
  return data
}

async function bundle(event: H3Event, name: string, args: Record<string, unknown>, allowMissing = false) {
  const result = await call(event, name, args, allowMissing)
  try { return mapCheckoutBundle(result) }
  catch (error) { throwInternal(error, name) }
}

export const CheckoutRepository = {
  saveChargeModes(event: H3Event, contractId: string, actorId: string, input: CheckoutChargeModesInput) {
    return bundle(event, 'contract_checkout_save_charge_modes', {
      p_contract_id: contractId, p_actor_id: actorId, p_expected_updated_at: input.expected_updated_at, p_modes: input.modes,
    })
  },
  issueFinal(event: H3Event, contractId: string, actorId: string, input: CheckoutConfirmInput) {
    return bundle(event, 'contract_checkout_issue_final', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id, p_snapshot_hash: input.snapshot_hash,
    })
  },
  correct(event: H3Event, contractId: string, actorId: string, input: CheckoutCorrectionInput) {
    return bundle(event, 'contract_checkout_correct', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id,
      p_invoice_id: input.invoice_id, p_amount: input.amount, p_label: input.label,
      p_reason: input.reason, p_expected_updated_at: input.expected_updated_at,
    })
  },
  get(event: H3Event, contractId: string) {
    return bundle(event, 'contract_checkout_get', { p_contract_id: contractId }, true)
  },
  save(event: H3Event, contractId: string, actorId: string, input: CheckoutDraftInput) {
    return bundle(event, 'contract_checkout_save', { p_contract_id: contractId, p_actor_id: actorId, p_input: input })
  },
  returnRoom(event: H3Event, contractId: string, actorId: string, input: CheckoutReturnInput, financialMode: 'standard' | 'settlement') {
    return bundle(event, 'contract_checkout_return', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id, p_expected_updated_at: input.expected_updated_at, p_financial_mode: financialMode,
    })
  },
  async preview(event: H3Event, contractId: string) {
    const result = await call(event, 'contract_checkout_preview', { p_contract_id: contractId })
    try { return mapCheckoutPreview(result) }
    catch (error) { throwInternal(error, 'contract_checkout_preview') }
  },
  confirm(event: H3Event, contractId: string, actorId: string, input: CheckoutConfirmInput) {
    return bundle(event, 'contract_checkout_confirm', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id, p_snapshot_hash: input.snapshot_hash,
    })
  },
  refund(event: H3Event, contractId: string, actorId: string, input: CheckoutRefundInput) {
    return bundle(event, 'contract_checkout_refund', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id,
      p_amount: input.amount, p_paid_at: input.paid_at, p_payment_method: input.payment_method, p_note: input.note ?? null,
    })
  },
  ackDepositShortfall(event: H3Event, contractId: string, actorId: string, input: CheckoutDepositShortfallAckInput) {
    return bundle(event, ACK_DEPOSIT_SHORTFALL_RPC, {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id,
      p_amount: input.amount, p_reason: input.reason,
    })
  },
  credit(event: H3Event, contractId: string, actorId: string, input: CheckoutCreditInput) {
    return bundle(event, 'contract_checkout_credit', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id,
      p_payment_id: input.payment_id, p_amount: input.amount, p_reason: input.reason,
    })
  },
  charge(event: H3Event, contractId: string, actorId: string, input: CheckoutChargeInput) {
    return bundle(event, 'contract_checkout_charge', {
      p_contract_id: contractId, p_actor_id: actorId, p_operation_id: input.operation_id,
      p_label: input.label, p_amount: input.amount, p_note: input.note ?? null,
    })
  },
  undoCash(event: H3Event, contractId: string, actorId: string, invoiceId: string, paymentId: string, reason: string | null) {
    return bundle(event, 'contract_checkout_undo_cash', {
      p_contract_id: contractId, p_actor_id: actorId, p_invoice_id: invoiceId, p_payment_id: paymentId, p_reason: reason,
    })
  },
}
