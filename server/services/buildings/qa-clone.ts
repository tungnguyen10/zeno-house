import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingQaCloneResult } from '~/types/buildings'
import type { BuildingQaCloneInput } from '~/utils/validators/buildings'
import { BuildingRepository } from '../../repositories/buildings'
import { BuildingQaRepository } from '../../repositories/buildings/qa'
import { assertBuildingScope } from '../../utils/scope'

export const BuildingQaCloneService = {
  /**
   * Copies a building in the caller's write scope into a new QA building with fake tenants.
   * The copy, the `building.qa_cloned` audit row and the idempotency marker are one RPC
   * transaction; replaying the same key returns the same QA building.
   */
  async clone(
    event: H3Event,
    user: AuthUser,
    sourceIdentifier: string,
    input: BuildingQaCloneInput,
  ): Promise<BuildingQaCloneResult> {
    requireCapability(user, 'buildings.qa_clone', 'Chỉ admin hoặc chủ tòa nhà được tạo bản sao QA')
    const source = await BuildingRepository.findByIdentifier(event, sourceIdentifier)
    if (!source) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, source.id, 'write')
    if (source.isQa) {
      throwConflict('Không thể tạo bản sao QA từ một tòa QA.', { reason: 'QA_CLONE_SOURCE_IS_QA' })
    }

    const result = await BuildingQaRepository.cloneForQa(event, {
      actorId: user.id,
      sourceBuildingId: source.id,
      name: input.name,
      idempotencyKey: input.idempotency_key,
    })
    // The copied assignments add the new building to the caller's scope.
    event.context.__buildingScope = undefined
    event.context.__visibleBuildingScope = undefined
    event.context.__qaBuildingIds = undefined

    const building = await BuildingRepository.findByIdentifier(event, result.building_id)
    if (!building) {
      throwInternal(new Error('QA building was created but cannot be re-read'), 'buildings.qaClone.reread')
    }
    return {
      building,
      sourceBuildingId: source.id,
      replayed: result.replayed,
      counts: result.counts ?? {},
    }
  },
}
