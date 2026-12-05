export const SEARCH_ENTITY_TYPES = ['building', 'room', 'tenant', 'contract', 'invoice'] as const

export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number]

export const SEARCH_GROUP_LABELS: Record<SearchEntityType, string> = {
  building: 'Tòa nhà',
  room: 'Phòng',
  tenant: 'Khách thuê',
  contract: 'Hợp đồng',
  invoice: 'Hóa đơn',
}

export const SEARCH_CAPABILITY: Record<SearchEntityType, string> = {
  building: 'buildings.read',
  room: 'rooms.read',
  tenant: 'tenants.read',
  contract: 'contracts.read',
  invoice: 'billing.read',
}

export const SEARCH_MIN_LENGTH = 2
export const SEARCH_MAX_LENGTH = 100
