import { z } from 'zod'
import {
  EXPENSE_CATEGORIES,
  FIXED_COST_CATEGORIES,
  PREPAID_EXPENSE_STATUSES,
  RECURRING_EXPENSE_FREQUENCIES,
} from '~/utils/constants/operations-report'
import { dataScopeSchema } from '~/utils/validators/data-scope'

const periodYear = z.coerce.number().int().min(2000).max(2100)
const periodMonth = z.coerce.number().int().min(1).max(12)
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')

// ---------------------------------------------------------------------------
// Operations report query
// ---------------------------------------------------------------------------
export const operationsReportQuerySchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
  period_year: periodYear,
  period_month: periodMonth,
})

export type OperationsReportQuery = z.infer<typeof operationsReportQuerySchema>

/** Report read/export query. Close/reopen stay on `operationsReportQuerySchema` (no data scope). */
export const operationsReportViewQuerySchema = operationsReportQuerySchema.extend({
  data_scope: dataScopeSchema,
})
export type OperationsReportViewQuery = z.infer<typeof operationsReportViewQuerySchema>

export const operationsReportCloseSchema = operationsReportQuerySchema
export type OperationsReportCloseInput = z.infer<typeof operationsReportCloseSchema>

export const operationsReportReopenSchema = operationsReportQuerySchema.extend({
  reason: z.string().trim().min(1, 'Lý do mở lại là bắt buộc').max(500),
})

export type OperationsReportReopenInput = z.infer<typeof operationsReportReopenSchema>

// ---------------------------------------------------------------------------
// Building expenses
// ---------------------------------------------------------------------------
export const buildingExpenseListQuerySchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
  period_year: periodYear,
  period_month: periodMonth,
  category: z.enum(EXPENSE_CATEGORIES).optional(),
})

export type BuildingExpenseListQuery = z.infer<typeof buildingExpenseListQuerySchema>

export const buildingExpenseCreateSchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
  period_year: z.number().int().min(2000).max(2100),
  period_month: z.number().int().min(1).max(12),
  expense_date: z.string().min(1).nullable().optional(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.number().nonnegative('Số tiền không được âm'),
  payee: z.string().max(200).nullable().optional(),
  payment_method: z.string().max(100).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
  funded_by: z.enum(['direct', 'reserve_fund']).optional(),
})

export type BuildingExpenseCreateInput = z.infer<typeof buildingExpenseCreateSchema>

export const buildingExpenseUpdateSchema = buildingExpenseCreateSchema
  .omit({ building_id: true })
  .partial()

export type BuildingExpenseUpdateInput = z.infer<typeof buildingExpenseUpdateSchema>

export const buildingExpenseVoidSchema = z.object({
  void_reason: z.string().min(1, 'Lý do hủy là bắt buộc').max(500),
})

export type BuildingExpenseVoidInput = z.infer<typeof buildingExpenseVoidSchema>

// ---------------------------------------------------------------------------
// Reserve funds
// ---------------------------------------------------------------------------
export const reserveFundParamsSchema = z.object({
  buildingId: z.string().uuid('buildingId không hợp lệ'),
})

export const reserveFundRefreshAccrualSchema = z.object({
  period_year: periodYear,
  period_month: periodMonth,
})

export type ReserveFundRefreshAccrualInput = z.infer<typeof reserveFundRefreshAccrualSchema>

export const reserveFundMovementSchema = z.object({
  amount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  date: calendarDate,
  note: z.string().max(500).nullable().optional(),
})

export type ReserveFundMovementInput = z.infer<typeof reserveFundMovementSchema>

export const reserveFundRateListQuerySchema = z.object({
  building_id: z.string().min(1, 'building_id không được để trống'),
})

export type ReserveFundRateListQuery = z.infer<typeof reserveFundRateListQuerySchema>

export const reserveFundRateCreateSchema = z
  .object({
    building_id: z.string().min(1, 'building_id không được để trống'),
    reserve_rate_percent: z.coerce.number().min(0).max(100),
    effective_from_period_year: periodYear,
    effective_from_period_month: periodMonth,
    effective_to_period_year: periodYear.nullable().optional(),
    effective_to_period_month: periodMonth.nullable().optional(),
  })
  .refine(
    d =>
      (d.effective_to_period_year == null && d.effective_to_period_month == null) ||
      (d.effective_to_period_year != null && d.effective_to_period_month != null),
    { message: 'Kỳ kết thúc phải có cả năm và tháng', path: ['effective_to_period_month'] },
  )
  .refine(
    (d) => {
      if (d.effective_to_period_year == null || d.effective_to_period_month == null) return true
      const from = d.effective_from_period_year * 12 + d.effective_from_period_month
      const to = d.effective_to_period_year * 12 + d.effective_to_period_month
      return to >= from
    },
    { message: 'Kỳ kết thúc phải sau hoặc bằng kỳ bắt đầu', path: ['effective_to_period_month'] },
  )

export type ReserveFundRateCreateInput = z.infer<typeof reserveFundRateCreateSchema>

export const reserveFundRateUpdateSchema = z
  .object({
    reserve_rate_percent: z.coerce.number().min(0).max(100).optional(),
    effective_to_period_year: periodYear.nullable().optional(),
    effective_to_period_month: periodMonth.nullable().optional(),
  })
  .refine(
    d =>
      d.effective_to_period_year === undefined ||
      d.effective_to_period_month === undefined ||
      (d.effective_to_period_year == null && d.effective_to_period_month == null) ||
      (d.effective_to_period_year != null && d.effective_to_period_month != null),
    { message: 'Kỳ kết thúc phải có cả năm và tháng', path: ['effective_to_period_month'] },
  )

export type ReserveFundRateUpdateInput = z.infer<typeof reserveFundRateUpdateSchema>

// ---------------------------------------------------------------------------
// Building fixed costs
// ---------------------------------------------------------------------------
export const buildingFixedCostListQuerySchema = z.object({
  building_id: z.string().min(1, 'building_id không được để trống'),
})

export type BuildingFixedCostListQuery = z.infer<typeof buildingFixedCostListQuerySchema>

export const buildingFixedCostCreateSchema = z
  .object({
    building_id: z.string().min(1, 'building_id không được để trống'),
    category: z.enum(FIXED_COST_CATEGORIES).default('rent'),
    amount: z.number().nonnegative('Số tiền không được âm'),
    effective_from_period_year: z.number().int().min(2000).max(2100),
    effective_from_period_month: z.number().int().min(1).max(12),
    effective_to_period_year: z.number().int().min(2000).max(2100).nullable().optional(),
    effective_to_period_month: z.number().int().min(1).max(12).nullable().optional(),
    note: z.string().max(500).nullable().optional(),
  })
  .refine(
    d =>
      (d.effective_to_period_year == null && d.effective_to_period_month == null) ||
      (d.effective_to_period_year != null && d.effective_to_period_month != null),
    { message: 'Kỳ kết thúc phải có cả năm và tháng', path: ['effective_to_period_month'] },
  )
  .refine(
    (d) => {
      if (d.effective_to_period_year == null || d.effective_to_period_month == null) return true
      const from = d.effective_from_period_year * 12 + d.effective_from_period_month
      const to = d.effective_to_period_year * 12 + d.effective_to_period_month
      return to >= from
    },
    { message: 'Kỳ kết thúc phải sau hoặc bằng kỳ bắt đầu', path: ['effective_to_period_month'] },
  )

export type BuildingFixedCostCreateInput = z.infer<typeof buildingFixedCostCreateSchema>

export const buildingFixedCostUpdateSchema = z
  .object({
    amount: z.number().nonnegative('Số tiền không được âm').optional(),
    note: z.string().max(500).nullable().optional(),
    effective_to_period_year: z.number().int().min(2000).max(2100).nullable().optional(),
    effective_to_period_month: z.number().int().min(1).max(12).nullable().optional(),
  })
  .refine(
    d =>
      d.effective_to_period_year === undefined ||
      d.effective_to_period_month === undefined ||
      (d.effective_to_period_year == null && d.effective_to_period_month == null) ||
      (d.effective_to_period_year != null && d.effective_to_period_month != null),
    { message: 'Kỳ kết thúc phải có cả năm và tháng', path: ['effective_to_period_month'] },
  )

export type BuildingFixedCostUpdateInput = z.infer<typeof buildingFixedCostUpdateSchema>

// ---------------------------------------------------------------------------
// Recurring expenses
// ---------------------------------------------------------------------------
export const recurringExpenseListQuerySchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
})

export type RecurringExpenseListQuery = z.infer<typeof recurringExpenseListQuerySchema>

export const recurringExpenseCreateSchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
  name: z.string().trim().min(1, 'Tên chi phí là bắt buộc').max(200),
  category: z.enum(EXPENSE_CATEGORIES),
  frequency: z.enum(RECURRING_EXPENSE_FREQUENCIES),
  anchor_day: z.coerce.number().int().min(1).max(28),
  estimated_amount: z.coerce.number().nonnegative('Số tiền không được âm'),
  is_active: z.boolean().optional(),
})

export type RecurringExpenseCreateInput = z.infer<typeof recurringExpenseCreateSchema>

export const recurringExpenseUpdateSchema = recurringExpenseCreateSchema
  .omit({ building_id: true })
  .partial()

export type RecurringExpenseUpdateInput = z.infer<typeof recurringExpenseUpdateSchema>

export const recurringExpenseActionSchema = z.object({
  period_year: periodYear.optional(),
  period_month: periodMonth.optional(),
})

export type RecurringExpenseActionInput = z.infer<typeof recurringExpenseActionSchema>

// ---------------------------------------------------------------------------
// Prepaid expenses
// ---------------------------------------------------------------------------
export const prepaidExpenseListQuerySchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
})

export type PrepaidExpenseListQuery = z.infer<typeof prepaidExpenseListQuerySchema>

export const prepaidExpenseCreateSchema = z.object({
  building_id: z.string().uuid('building_id không hợp lệ'),
  name: z.string().trim().min(1, 'Tên chi phí là bắt buộc').max(200),
  category: z.enum(EXPENSE_CATEGORIES),
  total_amount: z.coerce.number().nonnegative('Số tiền không được âm'),
  total_months: z.coerce.number().int().min(1),
  start_date: calendarDate,
  receipt_url: z.string().max(500).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
})

export type PrepaidExpenseCreateInput = z.infer<typeof prepaidExpenseCreateSchema>

export const prepaidExpenseUpdateSchema = prepaidExpenseCreateSchema
  .omit({ building_id: true })
  .partial()
  .extend({
    status: z.enum(PREPAID_EXPENSE_STATUSES).optional(),
  })

export type PrepaidExpenseUpdateInput = z.infer<typeof prepaidExpenseUpdateSchema>

const otherIncomeFields = z.object({
  name: z.string().trim().min(1, 'Nhập tên khoản thu').max(200),
  amount: z.number().int('Nhập số tiền nguyên').positive('Số tiền phải lớn hơn 0').max(999_999_999_999),
  received_date: z.iso.date('Ngày thu không hợp lệ'),
  allocation_target: z.enum(['reserve_fund', 'profit']),
  payer: z.string().trim().max(200).nullable().optional(),
  payment_method: z.string().trim().max(100).nullable().optional(),
  transaction_reference: z.string().trim().toUpperCase().max(100).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
})
const otherIncomeVersion = z.string().datetime({ offset: true, message: 'Phiên bản khoản thu không hợp lệ' })
const duplicateConfirmation = z.boolean().optional()

export function otherIncomeDateInPeriod(date: string, year: number, month: number): boolean {
  return date.startsWith(`${year}-${String(month).padStart(2, '0')}-`)
}

export const buildingOtherIncomeCreateSchema = otherIncomeFields.extend({
  building_id: z.string().uuid('Tòa nhà không hợp lệ'),
  period_year: z.number().int().min(2000).max(2100),
  period_month: z.number().int().min(1).max(12),
  operation_id: z.string().uuid('Mã thao tác không hợp lệ'),
  allocation_target: otherIncomeFields.shape.allocation_target.default('reserve_fund'),
  confirm_duplicate: duplicateConfirmation,
}).strict().refine(d => otherIncomeDateInPeriod(d.received_date, d.period_year, d.period_month), {
  path: ['received_date'], message: 'Ngày thu phải thuộc tháng báo cáo',
})

export const buildingOtherIncomeUpdateSchema = otherIncomeFields.partial().extend({
  expected_updated_at: otherIncomeVersion,
  confirm_duplicate: duplicateConfirmation,
}).strict().refine(d => Object.keys(d).some(key => key in otherIncomeFields.shape), {
  message: 'Cần nhập thay đổi cho khoản thu',
})

export const buildingOtherIncomeVoidSchema = z.object({
  expected_updated_at: otherIncomeVersion,
  void_reason: z.string().trim().min(1, 'Nhập lý do hủy khoản thu').max(500),
}).strict()

export type BuildingOtherIncomeCreateInput = z.infer<typeof buildingOtherIncomeCreateSchema>
export type BuildingOtherIncomeUpdateInput = z.infer<typeof buildingOtherIncomeUpdateSchema>
export type BuildingOtherIncomeVoidInput = z.infer<typeof buildingOtherIncomeVoidSchema>
