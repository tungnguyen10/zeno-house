import { z } from 'zod'
import { RATIO_TOTAL_BP } from '~/utils/profit-sharing/split'

const uuid = z.string().uuid('Mã không hợp lệ')
const periodYear = z.coerce.number().int('Năm không hợp lệ').min(2000, 'Năm không hợp lệ').max(2100, 'Năm không hợp lệ')
const periodMonth = z.coerce.number().int('Tháng không hợp lệ').min(1, 'Tháng không hợp lệ').max(12, 'Tháng không hợp lệ')
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const optionalText = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự`).optional().transform(value => value || undefined)

export const profitShareQuerySchema = z.object({ building_id: uuid, period_year: periodYear, period_month: periodMonth })
export type ProfitShareQuery = z.infer<typeof profitShareQuerySchema>

const planLineSchema = z.object({
  shareholder_id: uuid.optional(),
  display_name: z.string().trim().min(1, 'Nhập tên người nhận').max(120, 'Tên người nhận tối đa 120 ký tự').optional(),
  ratio_bp: z.number('Nhập tỷ lệ').int('Tỷ lệ không hợp lệ').min(1, 'Tỷ lệ phải lớn hơn 0').max(RATIO_TOTAL_BP, 'Tỷ lệ tối đa 100 %'),
  is_remainder_recipient: z.boolean(),
}).refine(line => Boolean(line.shareholder_id) !== Boolean(line.display_name), { message: 'Chọn người nhận hoặc nhập tên mới' })

export const profitSharePlanSaveSchema = z.object({
  building_id: uuid,
  effective_year: periodYear,
  effective_month: periodMonth,
  operation_id: uuid,
  note: optionalText(500),
  lines: z.array(planLineSchema).min(1, 'Cần ít nhất một người nhận').max(50, 'Tối đa 50 người nhận'),
}).superRefine((plan, ctx) => {
  if (plan.lines.reduce((sum, line) => sum + line.ratio_bp, 0) !== RATIO_TOTAL_BP) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Tổng tỷ lệ phải bằng 100%' })
  }
  if (plan.lines.filter(line => line.is_remainder_recipient).length !== 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Chọn đúng một người nhận phần lẻ' })
  }
  const keys = plan.lines.map(line => line.shareholder_id ?? `name:${line.display_name?.toLocaleLowerCase('vi')}`)
  if (new Set(keys).size !== keys.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines'], message: 'Mỗi người chỉ xuất hiện một lần' })
  }
})
export type ProfitSharePlanSaveInput = z.infer<typeof profitSharePlanSaveSchema>

export const profitAllocationLockSchema = z.object({
  building_id: uuid, period_year: periodYear, period_month: periodMonth, operation_id: uuid,
  supersede_reason: optionalText(500),
})
export type ProfitAllocationLockInput = z.infer<typeof profitAllocationLockSchema>

export const profitDistributionCreateSchema = z.object({
  building_id: uuid, period_year: periodYear, period_month: periodMonth, shareholder_id: uuid, operation_id: uuid,
  amount: z.number().int('Số tiền phải là số nguyên').min(1, 'Số tiền phải lớn hơn 0').max(999_999_999_999, 'Số tiền quá lớn'),
  paid_date: isoDate,
  method: optionalText(100), reference: optionalText(100), note: optionalText(500),
})
export type ProfitDistributionCreateInput = z.infer<typeof profitDistributionCreateSchema>

export const profitDistributionVoidSchema = z.object({ void_reason: z.string().trim().min(1, 'Nhập lý do hủy').max(500, 'Lý do tối đa 500 ký tự') })
export type ProfitDistributionVoidInput = z.infer<typeof profitDistributionVoidSchema>
