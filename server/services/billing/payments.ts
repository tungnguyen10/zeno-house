import { getHeader, type H3Event } from 'h3'
import { db as serverSupabaseClient } from '../../utils/db'
import type { AuthUser } from '~/types/auth'
import type { Invoice, InvoicePayment } from '~/types/billing'
import type {
  BulkPaymentsBodyInput,
  InvoicePaymentCreateInput,
} from '~/utils/validators/billing'
import { mapInvoicePayment } from '~/utils/mappers/billing'
import { newCorrelationId } from '../../utils/billing/correlation'
import { InvoiceRepository } from '../../repositories/billing/invoices'
import { InvoicePaymentRepository } from '../../repositories/billing/payments'
import { BillingPeriodRepository } from '../../repositories/billing/periods'
import { BillingDisplayResolver } from './display'
import { assertBuildingScope } from '../../utils/scope'
import { invalidateOperationsReport } from '../operations-report/cache'

interface BulkPaymentRpcErrorDetails {
  failed_index?: number
  failed_reason?: string
}

function parseBulkPaymentRpcDetails(raw: unknown): BulkPaymentRpcErrorDetails {
  if (typeof raw !== 'string' || raw.length === 0) return {}
  try {
    const parsed = JSON.parse(raw) as BulkPaymentRpcErrorDetails
    return parsed ?? {}
  }
  catch {
    return {}
  }
}

export interface BulkPaymentsResult {
  count: number
  totalAmount: number
  invoiceIds: string[]
  payments: InvoicePayment[]
}

export interface AiInvoicePaymentsInput {
  periodId: string
  payments: Array<{
    invoiceId: string
    roomId: string
    expectedUpdatedAt: string
    expectedBalanceAmount: number
  }>
  paymentDate: string
  paymentMethod: string
  note: string | null
  correlationId: string
}

export const InvoicePaymentService = {
  async recordAiBatch(event: H3Event, user: AuthUser, input: AiInvoicePaymentsInput) {
    if (!can(user, 'billing.write')) throwForbidden('Không có quyền ghi nhận thanh toán')
    const period = await BillingPeriodRepository.findById(event, input.periodId)
    if (!period) throwNotFound('Không tìm thấy kỳ vận hành')
    await assertBuildingScope(event, user, period.buildingId, 'write')
    if (period.status === 'closed') throwConflict('Kỳ đã chốt — không thể ghi nhận thanh toán mới')

    const result = await InvoicePaymentRepository.recordAiBatchWithAudit(event, {
      ...input,
      actorId: user.id,
    })
    const resolver = new BillingDisplayResolver(event)
    const [payments, enrichedInvoices] = await Promise.all([
      resolver.enrichPayments(result.payments),
      resolver.enrichInvoices(result.invoices),
    ])
    invalidateOperationsReport(period.buildingId)
    return { ...result, payments, invoices: enrichedInvoices }
  },

  async list(event: H3Event, user: AuthUser, invoiceId: string): Promise<InvoicePayment[]> {
    if (!can(user, 'billing.read')) throwForbidden('Không có quyền xem khoản thu')
    const invoice = await InvoiceRepository.findByIdentifier(event, invoiceId)
    if (!invoice) throwNotFound('Không tìm thấy hoá đơn')
    const period = await BillingPeriodRepository.findById(event, invoice.billingPeriodId)
    if (!period) throwNotFound('Không tìm thấy kỳ vận hành')
    await assertBuildingScope(event, user, period.buildingId, 'read')
    const payments = await InvoicePaymentRepository.listByInvoice(event, invoice.id)
    return new BillingDisplayResolver(event).enrichPayments(payments)
  },

  /**
   * Record a payment against an invoice. Updates the invoice's
   * paid/balance/status in the same transaction as the payment and audit.
   * This shares the invoice lock with deposit settlement allocations.
   */
  async record(
    event: H3Event,
    user: AuthUser,
    invoiceId: string,
    input: InvoicePaymentCreateInput,
  ): Promise<{ payment: InvoicePayment; invoice: Invoice }> {
    if (!can(user, 'billing.write')) throwForbidden('Không có quyền ghi nhận thanh toán')

    const invoice = await InvoiceRepository.findByIdentifier(event, invoiceId)
    if (!invoice) throwNotFound('Không tìm thấy hoá đơn')

    // When operation_id is present this may be a retry of a request whose
    // response was lost after the RPC already committed (invoice is now fully
    // paid / its period closed). These three business pre-checks read
    // post-commit state, so they would reject a legitimate replay with a
    // 400/409 before the idempotent RPC ever runs. The UI always sends an
    // operation_id, so for UI calls these friendly pre-checks never run and the
    // RPC is the single validator; a stale UI then sees the RPC's per-line
    // error. Calls without operation_id still get the friendly messages.
    const hasOperationId = Boolean(input.operation_id)
    if (!hasOperationId && invoice.status === 'void') throwConflict('Hoá đơn đã huỷ — không thể ghi nhận thanh toán')
    if (!hasOperationId && input.amount > invoice.balanceAmount) {
      throwValidationError('Số tiền vượt quá công nợ còn lại của hoá đơn', {
        balance: invoice.balanceAmount,
        amount: input.amount,
      })
    }
    const strictFull = getHeader(event, 'x-billing-strict-full') === 'true'
    if (strictFull && input.amount < invoice.balanceAmount) {
      throw createError({
        statusCode: 400,
        data: {
          error: {
            code: 'PARTIAL_PAYMENT_DISABLED',
            message: 'Luồng thu tiền mới yêu cầu thu đủ số còn lại của hoá đơn',
          },
        },
      })
    }

    const period = await BillingPeriodRepository.findById(event, invoice.billingPeriodId)
    if (!period) throwNotFound('Không tìm thấy kỳ vận hành')
    await assertBuildingScope(event, user, period.buildingId, 'write')
    if (!hasOperationId && period?.status === 'closed') throwConflict('Kỳ đã chốt — không thể ghi nhận thanh toán mới')

    const result = await this.recordBatch(event, user, {
      operation_id: input.operation_id,
      payments: [{
        invoice_id: invoice.id,
        amount: input.amount,
        payment_date: input.paid_at,
        payment_method: input.payment_method,
        note: input.note,
      }],
    })
    const payment = result.payments[0]
    const updated = await InvoiceRepository.findByIdentifier(event, invoice.id)
    if (!payment || !updated) throwInternal(new Error('Committed payment could not be read'), 'billing.payments.record')
    const [enriched] = await new BillingDisplayResolver(event).enrichInvoices([updated])
    return { payment, invoice: enriched ?? updated }
  },

  /**
   * Record a batch of payments transactionally.
   *
   * Delegates the whole write — payment inserts, invoice total recompute,
   * affected-period transitions (`issued -> collecting`), and the single
   * `payments.bulk_recorded` audit event — to the
   * `public.record_bulk_payments_idempotent` PL/pgSQL function. The caller
   * may supply `operation_id` so a retried request (e.g. after a dropped
   * response) replays the same write instead of recording it twice. When
   * omitted we mint one for the RPC, but nothing retries with that id, so it
   * protects nothing; only a caller-supplied id gives replay safety. The
   * function raises `PAYMENT_OPERATION_CONFLICT` when the same operation id is replayed with different payment data,
   * which we map to 409. A missing function (not yet migrated) returns 503
   * rather than silently falling back to the old, non-atomic `record_bulk_payments`.
   */
  async recordBatch(
    event: H3Event,
    user: AuthUser,
    body: BulkPaymentsBodyInput,
  ): Promise<BulkPaymentsResult> {
    if (!can(user, 'billing.write')) throwForbidden('Không có quyền ghi nhận thanh toán')

    const items = body.payments
    if (items.length === 0) throwValidationError('Cần ít nhất 1 dòng thanh toán')

    const invoices = await InvoiceRepository.findManyByIdentifiers(
      event,
      items.map(item => item.invoice_id),
    )
    const invoiceByIdentifier = new Map<string, Invoice>()
    for (const invoice of invoices) {
      invoiceByIdentifier.set(invoice.id, invoice)
      if (invoice.invoiceCode) invoiceByIdentifier.set(invoice.invoiceCode, invoice)
    }
    for (const item of items) {
      if (!invoiceByIdentifier.has(item.invoice_id)) throwNotFound('Không tìm thấy hoá đơn')
    }

    const periods = await BillingPeriodRepository.findManyByIds(
      event,
      invoices.map(invoice => invoice.billingPeriodId),
    )
    const periodById = new Map(periods.map(period => [period.id, period]))
    for (const invoice of invoices) {
      if (!periodById.has(invoice.billingPeriodId)) throwNotFound('Không tìm thấy kỳ vận hành')
    }
    await Promise.all(
      [...new Set(periods.map(period => period.buildingId))].map(buildingId =>
        assertBuildingScope(event, user, buildingId, 'write'),
      ),
    )

    const payload = items.map(item => ({
      invoice_id: invoiceByIdentifier.get(item.invoice_id)!.id,
      amount: item.amount,
      payment_date: item.payment_date,
      payment_method: item.payment_method ?? null,
      note: item.note ?? null,
      reference: item.reference ?? null,
    }))

    const client = await serverSupabaseClient(event)
    const { data, error } = await client.rpc('record_bulk_payments_idempotent' as never, {
      p_actor_id: user.id ?? null,
      p_payments: payload,
      p_operation_id: body.operation_id ?? newCorrelationId(),
    } as never)

    if (error) {
      const code = (error as { code?: string }).code
      if (code === '42883' || code === 'PGRST202') {
        throw createError({
          statusCode: 503,
          data: { error: { code: 'BILLING_PAYMENT_NOT_READY', message: 'Chức năng ghi nhận thanh toán đang chờ cập nhật cơ sở dữ liệu. Vui lòng thử lại sau.' } },
        })
      }
      if (error.message?.includes('PAYMENT_OPERATION_CONFLICT')) {
        throwConflict('Mã thao tác thanh toán đã được dùng cho dữ liệu khác. Vui lòng tải lại và thử lại.')
      }
      const details = parseBulkPaymentRpcDetails((error as { details?: unknown }).details)
      const failedIndex = typeof details.failed_index === 'number' ? details.failed_index : 0
      const failedReason = details.failed_reason ?? error.message ?? 'Lỗi ghi thanh toán'
      throw createError({
        statusCode: 409,
        data: {
          error: {
            code: 'CONFLICT',
            message: `Lỗi tại dòng ${failedIndex + 1}: ${failedReason}`,
            details: { failed_index: failedIndex, failed_reason: failedReason },
          },
        },
      })
    }

    const inserted: InvoicePayment[] = ((data as Array<Record<string, unknown>> | null) ?? []).map(
      row => mapInvoicePayment(row as never),
    )
    const invoiceIds = [...new Set(inserted.map(p => p.invoiceId))]
    const totalAmount = inserted.reduce((sum, p) => sum + p.amount, 0)

    const resolver = new BillingDisplayResolver(event)
    const enriched = await resolver.enrichPayments(inserted)
    for (const buildingId of new Set(periods.map(period => period.buildingId))) {
      invalidateOperationsReport(buildingId)
    }

    return {
      count: inserted.length,
      totalAmount,
      invoiceIds,
      payments: enriched,
    }
  },
}
