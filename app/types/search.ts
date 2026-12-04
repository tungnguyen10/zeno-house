import type { SearchEntityType } from '~/utils/constants/search'

export interface GlobalSearchItem {
  type: SearchEntityType
  id: string
  title: string
  subtitle: string | null
  href: string
}

export interface GlobalSearchGroup {
  type: SearchEntityType
  label: string
  items: GlobalSearchItem[]
  hasMore: boolean
  moreHref: string | null
}

export interface GlobalSearchResponse {
  query: string
  groups: GlobalSearchGroup[]
  partial: boolean
}
