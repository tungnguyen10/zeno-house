import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { TenantContractSummary, TenantRoomMember } from '~/types/tenant-portal'
import type { TenantContractAmendmentSummary } from '~/types/contract-amendments'
import { mapTenantRoomMember } from '~/utils/mappers/tenant-portal'
import { vietnamDateISO } from '../../utils/date'
import { TenantHousingRepository } from '../../repositories/tenant-portal/housing'
import { resolveTenantId } from '../../utils/scope'
import { can } from '../../utils/permissions'
import { throwForbidden } from '../../utils/errors'
import { ContractAmendmentRepository } from '../../repositories/contract-amendments'

function todayInHoChiMinh(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export const TenantContractService = {
  async get(
    event: H3Event,
    user: AuthUser,
    today = todayInHoChiMinh(),
  ): Promise<TenantContractSummary | null> {
    if (!can(user, 'tenant.contract.read')) throwForbidden('Không có quyền xem hợp đồng')
    const id = await resolveTenantId(event, user)
    const context = await TenantHousingRepository.resolveActive(event, id, today)
    if (!context) return null
    // The contact is display data for the portal; scope checks resolve housing without it.
    const managementContact = await TenantHousingRepository.loadManagementContact(event, context.buildingId)
    return { ...context.contract, managementContact }
  },

  async listAmendments(
    event: H3Event,
    user: AuthUser,
    today = todayInHoChiMinh(),
  ): Promise<TenantContractAmendmentSummary[]> {
    if (!can(user, 'tenant.contract.read')) throwForbidden('Không có quyền xem phụ lục hợp đồng')
    const id = await resolveTenantId(event, user)
    const context = await TenantHousingRepository.resolveActive(event, id, today)
    if (!context || context.assignmentRole !== 'primary') return []
    return ContractAmendmentRepository.listTenantVisible(event, context.contractId)
  },

  async listRoomMembers(event: H3Event, user: AuthUser): Promise<TenantRoomMember[]> {
    if (!can(user, 'tenant.contract.read')) throwForbidden('Không có quyền xem thành viên phòng')
    const tenantId = await resolveTenantId(event, user)
    const today = vietnamDateISO()
    const context = await TenantHousingRepository.resolveActive(event, tenantId, today)
    if (!context) return []
    const rows = await TenantHousingRepository.listRoomMembers(event, context.contractId, today)
    // The contract holder can lack an occupant row, so the roster always leads with the contract itself.
    const primary: TenantRoomMember = {
      id: `primary-${context.contractId}`,
      fullName: context.primaryTenantName?.trim() || 'Chưa cập nhật tên',
      role: 'primary',
      moveInDate: context.contract.startDate,
      isSelf: context.primaryTenantId === tenantId,
    }
    const others = rows
      .filter(row => row.tenant_id !== context.primaryTenantId)
      .map(row => mapTenantRoomMember(row, tenantId))
    return [primary, ...others.map(member => ({ ...member, role: 'roommate' as const }))]
  },
}
