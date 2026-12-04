import { z } from 'zod'
import { limitSchema, orderSchema, pageSchema, searchQuerySchema, toArray, trimmedOptionalString } from './_shared'
import { VALIDATION_MESSAGES } from './messages'
import { inventoryListSchema } from './inventory'
import { contractVehicleListSchema } from './contract-vehicles'

export const contractStatusSchema = z.enum(['active', 'expired', 'terminated', 'renewed'])
export const contractSortFieldSchema = z.enum(['location', 'start_date', 'end_date', 'created_at', 'monthly_rent'])
export const contractSortOrderSchema = orderSchema

export const contractListQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema(200),
  q: searchQuerySchema,
  building_id: trimmedOptionalString,
  room_id: trimmedOptionalString,
  tenant_id: trimmedOptionalString,
  status: z.preprocess(toArray, z.array(contractStatusSchema).min(1).optional()),
  sort: contractSortFieldSchema.optional().default('location'),
  order: contractSortOrderSchema.optional(),
}).transform(query => ({ ...query, order: query.order ?? (query.sort === 'location' ? 'asc' : 'desc') }))

export type ContractListQuery = z.infer<typeof contractListQuerySchema>

export const contractBulkActionSchema = z.object({
  action: z.enum(['terminate', 'delete']),
  ids: z.array(z.string().min(1)).min(1, 'Chọn ít nhất một hợp đồng'),
  reason: z.string().trim().max(500, 'Lý do quá dài').optional(),
}).refine(
  data => data.action !== 'delete' || Boolean(data.reason?.trim()),
  { message: VALIDATION_MESSAGES.deleteReasonRequired, path: ['reason'] },
)

export type ContractBulkActionInput = z.infer<typeof contractBulkActionSchema>

export const contractDeleteSchema = z.object({
  reason: z.string().trim().min(1, VALIDATION_MESSAGES.deleteReasonRequired).max(500, 'Lý do quá dài'),
})

export type ContractDeleteInput = z.infer<typeof contractDeleteSchema>

export const contractCreateSchema = z.object({
  room_id: z.string().uuid('ID phòng không hợp lệ'),
  tenant_id: z.string().uuid('ID khách thuê không hợp lệ'),
  building_id: z.string().uuid('ID tòa nhà không hợp lệ').nullable().optional(),
  start_date: z.string().min(1, 'Ngày bắt đầu là bắt buộc'),
  end_date: z.string().min(1, 'Ngày kết thúc là bắt buộc'),
  monthly_rent: z.number().min(0, 'Giá thuê không được âm'),
  deposit: z.number().min(0, 'Đặt cọc không được âm').optional().default(0),
  deposit_received: z.number().int('Số đã thu phải là số nguyên').min(0, 'Số đã thu không được âm').optional(),
  payment_due_day: z.number().int().min(1).max(31).nullable().optional(),
  occupant_count: z.number().int().min(1, 'Số người ở ít nhất là 1').optional().default(1),
  discount_amount: z.number().min(0, 'Giảm giá không được âm').optional().default(0),
  surcharge_amount: z.number().min(0, 'Phụ thu không được âm').optional().default(0),
  status: z.enum(['active', 'expired', 'terminated']).optional().default('active'),
  notes: z.string().max(500, 'Ghi chú quá dài').nullable().optional(),
  handover_electricity_reading: z.number({ error: 'Chỉ số điện bàn giao là bắt buộc' }).min(0, 'Số điện không được âm'),
  handover_water_reading: z.number({ error: 'Chỉ số nước bàn giao là bắt buộc' }).min(0, 'Số nước không được âm'),
  handover_reading_date: z.string().min(1).optional(),
  inventory: inventoryListSchema.optional(),
  request_id: z.string().uuid('Mã yêu cầu không hợp lệ'),
  tenant_link_token: z.string().max(1000).optional(),
  occupants: z.array(z.object({
    tenant_id: z.string().uuid('Khách không hợp lệ'),
    link_token: z.string().max(1000).optional(),
    move_in_date: z.string().min(1).optional(),
    billing_counted: z.boolean().default(true),
  })).max(10, 'Tối đa 10 người ở cùng').optional(),
  vehicles: contractVehicleListSchema.optional(),
  services: z.array(z.object({
    catalog_id: z.string().uuid(),
    amount: z.number().int().min(0, 'Đơn giá không được âm'),
    quantity: z.number().int().min(0, 'Số lượng không được âm'),
    is_enabled: z.boolean(),
    notes: z.string().max(200, 'Ghi chú quá dài').nullable(),
  })).optional(),
}).strict().refine(
  (data) => new Date(data.end_date) > new Date(data.start_date),
  { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['end_date'] },
).superRefine((data, ctx) => {
  if (data.deposit_received !== undefined && data.deposit_received > data.deposit) {
    ctx.addIssue({ code: 'custom', path: ['deposit_received'], message: 'Số đã thu không được lớn hơn tiền đặt cọc' })
  }
  const ids = new Set<string>()
  data.occupants?.forEach((o, i) => {
    if (o.tenant_id === data.tenant_id) ctx.addIssue({ code: 'custom', path: ['occupants', i, 'tenant_id'], message: 'Người ở cùng trùng với khách đứng tên' })
    if (ids.has(o.tenant_id)) ctx.addIssue({ code: 'custom', path: ['occupants', i, 'tenant_id'], message: 'Người ở cùng bị trùng' })
    ids.add(o.tenant_id)
  })
  const cat = new Set<string>()
  data.services?.forEach((s, i) => {
    if (cat.has(s.catalog_id)) ctx.addIssue({ code: 'custom', path: ['services', i, 'catalog_id'], message: 'Dịch vụ bị trùng' })
    cat.add(s.catalog_id)
  })
})

export const contractUpdateSchema = z.object({
  room_id: z.string().uuid('ID phòng không hợp lệ').optional(),
  tenant_id: z.string().uuid('ID khách thuê không hợp lệ').optional(),
  tenant_link_token: z.string().max(1000).optional(),
  building_id: z.string().uuid('ID tòa nhà không hợp lệ').nullable().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  monthly_rent: z.number().min(0, 'Giá thuê không được âm').optional(),
  deposit: z.number().min(0, 'Đặt cọc không được âm').optional(),
  payment_due_day: z.number().int().min(1).max(31).nullable().optional(),
  occupant_count: z.number().int().min(1).optional(),
  discount_amount: z.number().min(0).optional(),
  surcharge_amount: z.number().min(0).optional(),
  status: z.enum(['active', 'expired', 'terminated']).optional(),
  notes: z.string().max(500, 'Ghi chú quá dài').nullable().optional(),
}).refine(
  (data) => {
    if (data.start_date && data.end_date) {
      return new Date(data.end_date) > new Date(data.start_date)
    }
    return true
  },
  { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['end_date'] },
)

export type ContractCreateInput = z.infer<typeof contractCreateSchema>
export type ContractUpdateInput = z.infer<typeof contractUpdateSchema>
