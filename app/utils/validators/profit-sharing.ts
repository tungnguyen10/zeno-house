import { z } from 'zod'
import { RATIO_TOTAL_BP } from '~/utils/profit-sharing/split'

const uuid = z.string().uuid('Mã không hợp lệ')
const periodYear = z.coerce.number().int().min(2000).max(2100)
const periodMonth = z.coerce.number().int().min(1).max(12)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const optionalText = (max: number) => z.string().trim().max(max).optional().transform(value => value || undefined)

export const profitShareQuerySchema = z.object({ building_id: uuid, period_year: periodYear, period_month: periodMonth })
export type ProfitShareQuery = z.infer<typeof profitShareQuerySchema>

const planLineSchema = z.object({
  shareholder_id: uuid.optional(),
  display_name: z.string().trim().min(1).max(120).optional(),
  ratio_bp: z.number().int().min(1).max(RATIO_TOTAL_BP),
  is_remainder_recipient: z.boolean(),
}).refine(line => Boolean(line.shareholder_id) !== Boolean(line.display_name), { message: 'Chọn người nhận hoặc nhập tên mới' })

export const profitSharePlanSaveSchema = z.object({
  building_id: uuid,
  effective_year: periodYear,
  effective_month: periodMonth,
  operation_id: uuid,
  note: optionalText(500),
  lines: z.array(planLineSchema).min(1, 'Cần ít nhất một người nhận').max(50),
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
  amount: z.number().int('Số tiền phải là số nguyên').min(1, 'Số tiền phải lớn hơn 0').max(999_999_999_999),
  paid_date: isoDate,
  method: optionalText(100), reference: optionalText(100), note: optionalText(500),
})
export type ProfitDistributionCreateInput = z.infer<typeof profitDistributionCreateSchema>

export const profitDistributionVoidSchema = z.object({ void_reason: z.string().trim().min(1, 'Nhập lý do hủy').max(500) })
export type ProfitDistributionVoidInput = z.infer<typeof profitDistributionVoidSchema>
