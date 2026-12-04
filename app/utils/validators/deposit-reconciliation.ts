import { z } from 'zod'

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export const depositReconciliationListQuerySchema = z.object({
  building_id: z.string().uuid('Mã tòa nhà không hợp lệ').optional(),
})

export type DepositReconciliationListQuery = z.infer<typeof depositReconciliationListQuerySchema>

const depositReconciliationItemSchema = z.object({
  contract_id: z.string().uuid('Mã hợp đồng không hợp lệ'),
  amount: z.number().int('Số tiền phải là số nguyên').positive('Số tiền phải lớn hơn 0'),
  paid_at: z.string().regex(DATE_REGEX, 'Ngày thanh toán phải có định dạng YYYY-MM-DD'),
})

export const depositReconciliationSubmitSchema = z.object({
  operation_id: z.string().uuid('Mã thao tác không hợp lệ'),
  items: z
    .array(depositReconciliationItemSchema)
    .min(1, 'Cần chọn ít nhất một hợp đồng để đối soát')
    .max(200, 'Chỉ đối soát tối đa 200 hợp đồng mỗi lần')
    .refine(
      items => new Set(items.map(item => item.contract_id)).size === items.length,
      { message: 'Mỗi hợp đồng chỉ được xuất hiện một lần trong danh sách đối soát' },
    ),
  note: z.string().max(200, 'Ghi chú tối đa 200 ký tự').optional(),
})

export type DepositReconciliationSubmitInput = z.infer<typeof depositReconciliationSubmitSchema>
