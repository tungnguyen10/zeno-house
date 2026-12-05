import type { GlobalSearchItem } from '~/types/search'
import { buildingOptionLabel } from '~/utils/building-label'
import { buildingPath, contractPath, invoicePath, roomPath, tenantPath } from '~/utils/routes/operational'

export interface SearchBuildingRow { id: string, slug: string | null, name: string, address: string | null, is_qa: boolean }
export interface SearchRoomRow { id: string, code: string | null, room_number: string, floor: number | null, building_id: string, building_name: string }
export interface SearchTenantRow { id: string, code: string, full_name: string }
export interface SearchContractRow { id: string, contract_code: string, tenant_name: string | null, room_number: string | null, building_name: string | null }
export interface SearchInvoiceRow { id: string, invoice_code: string, period_year: number, period_month: number, room_number: string | null, tenant_name: string | null }

export interface SearchRpcResult {
  building: SearchBuildingRow[]
  room: SearchRoomRow[]
  tenant: SearchTenantRow[]
  contract: SearchContractRow[]
  invoice: SearchInvoiceRow[]
}

function join(parts: Array<string | null | undefined>): string | null {
  const text = parts.filter((part): part is string => Boolean(part)).join(' · ')
  return text || null
}

export function buildingSearchItem(row: SearchBuildingRow): GlobalSearchItem {
  return {
    type: 'building',
    id: row.id,
    title: buildingOptionLabel({ name: row.name, isQa: row.is_qa }),
    subtitle: row.address || null,
    href: buildingPath({ id: row.id, slug: row.slug }),
  }
}

export function roomSearchItem(row: SearchRoomRow): GlobalSearchItem {
  return {
    type: 'room',
    id: row.id,
    title: `Phòng ${row.room_number}`,
    subtitle: join([row.building_name, row.floor === null ? null : `Tầng ${row.floor}`]),
    href: roomPath({ id: row.id, code: row.code }),
  }
}

export function tenantSearchItem(row: SearchTenantRow): GlobalSearchItem {
  return {
    type: 'tenant',
    id: row.id,
    title: row.full_name,
    subtitle: row.code,
    href: tenantPath({ code: row.code }),
  }
}

export function contractSearchItem(row: SearchContractRow): GlobalSearchItem {
  return {
    type: 'contract',
    id: row.id,
    title: row.contract_code,
    subtitle: join([row.tenant_name, row.room_number ? `Phòng ${row.room_number}` : null, row.building_name]),
    href: contractPath({ id: row.id, contractCode: row.contract_code }),
  }
}

export function invoiceSearchItem(row: SearchInvoiceRow): GlobalSearchItem {
  return {
    type: 'invoice',
    id: row.id,
    title: row.invoice_code,
    subtitle: join([`Tháng ${row.period_month}/${row.period_year}`, row.room_number ? `Phòng ${row.room_number}` : null, row.tenant_name]),
    href: invoicePath({ id: row.id, invoiceCode: row.invoice_code }),
  }
}
