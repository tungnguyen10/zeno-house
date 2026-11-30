import type { TenantAnnouncementAudienceMode } from '~/types/tenant-announcements'

export function formatAnnouncementAudience(mode: TenantAnnouncementAudienceMode, size: number): string {
  if (mode === 'rooms') return `${size} phòng`
  if (mode === 'tenants') return `${size} người được chọn`
  return 'Toàn tòa nhà'
}
