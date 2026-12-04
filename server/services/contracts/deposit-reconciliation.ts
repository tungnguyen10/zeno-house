import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { DepositReconciliationRow, DepositReconciliationSubmitResult } from '~/types/deposit-reconciliation'
import type { DepositReconciliationSubmitInput } from '~/utils/validators/deposit-reconciliation'
import { DepositReconciliationRepository } from '../../repositories/contracts/deposit-reconciliation'
import { assertBuildingScope, getVisibleBuildingIds } from '../../utils/scope'

export const DepositReconciliationService = {
  async list(event: H3Event, user: AuthUser, buildingId?: string): Promise<DepositReconciliationRow[]> {
    if (!can(user, 'contracts.read')) throwForbidden('Không có quyền xem đối soát cọc')
    if (buildingId) await assertBuildingScope(event, user, buildingId, 'read')
    const buildingIds = await getVisibleBuildingIds(event, user)
    return DepositReconciliationRepository.listShortfalls(event, buildingIds, buildingId)
  },

  async submit(event: H3Event, user: AuthUser, input: DepositReconciliationSubmitInput): Promise<DepositReconciliationSubmitResult> {
    if (!can(user, 'contracts.update')) throwForbidden('Không có quyền đối soát cọc')

    // One batched lookup (instead of a sequential findById per item) for every contract in the
    // batch, then scope-check each distinct building for write before calling the RPC: a manager
    // without write scope on one contract's building must be rejected up front, not after the
    // RPC has already locked and partially processed the batch.
    const contractsById = await DepositReconciliationRepository.findContractsByIds(event, input.items.map(item => item.contract_id))

    const scopedBuildingIds = new Set<string>()
    for (const item of input.items) {
      const contract = contractsById.get(item.contract_id)
      if (!contract) throwNotFound('Không tìm thấy hợp đồng.')
      if (!scopedBuildingIds.has(contract.buildingId)) {
        await assertBuildingScope(event, user, contract.buildingId, 'write')
        scopedBuildingIds.add(contract.buildingId)
      }
    }

    return DepositReconciliationRepository.reconcile(event, user.id, input)
  },
}
