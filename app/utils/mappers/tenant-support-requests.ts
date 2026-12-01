import type { OperatorTenantSupportRequest, TenantSupportRequestInvoiceContext } from '~/types/tenant-support-requests'
import type { InvoiceListItem } from '~/utils/validators/invoices'
import { mapTenantSupportRequest, type TenantSupportRequestRow } from './tenant-portal'

export type TenantSupportRequestInvoiceRow = Pick<InvoiceListItem,
  'id' | 'invoice_code' | 'tenant_id' | 'contract_id' | 'building_id' | 'building_name' | 'room_number'>

export function mapTenantSupportRequestInvoiceContext(row: TenantSupportRequestInvoiceRow): TenantSupportRequestInvoiceContext {
  return { invoiceId: row.id, invoiceCode: row.invoice_code, buildingName: row.building_name, roomNumber: row.room_number }
}

export function mapOperatorTenantSupportRequest(
  row: TenantSupportRequestRow,
  tenantLabel: string,
  tenantCode: string,
  attachmentSignedUrl: string | null,
  attachmentUnavailable: boolean,
  tenantAccessLevel: OperatorTenantSupportRequest['tenantAccessLevel'],
): OperatorTenantSupportRequest {
  return { ...mapTenantSupportRequest(row, attachmentSignedUrl), tenantId: row.tenant_id, buildingId: row.building_id, contractId: row.contract_id, tenantLabel, tenantCode, attachmentUnavailable, tenantAccessLevel }
}
