import type { H3Event } from 'h3'
import { isNonprodDbAcknowledged } from './runtime-identity'
import { isTenantFacingWriteAllowed, NONPROD_WRITE_BLOCKED } from './tenant-facing-write-guard'

/** The caller must resolve the target and enforce capability and scope before using this guard. */
export async function assertPhase01WriteAllowed(event: H3Event, buildingId: string): Promise<void> {
  if (await isTenantFacingWriteAllowed(event, buildingId)) return
  const dbKnown = isNonprodDbAcknowledged(useRuntimeConfig(event))
  throw createError({
    statusCode: 403,
    data: {
      error: {
        code: NONPROD_WRITE_BLOCKED,
        message: dbKnown
          ? 'Môi trường ngoài production chỉ cho phép thay đổi tòa nhà QA hoặc tòa nhà được cho phép.'
          : 'Chưa xác nhận DB đích của môi trường thử (NUXT_NONPROD_DB_REF), nên thao tác ghi bị chặn.',
      },
    },
  })
}

/** A new building has no existing target to authorize under the QA policy. */
export function assertPhase01BuildingCreationAllowed(event: H3Event): void {
  if (useRuntimeConfig(event).deploymentEnv === 'production') return
  throw createError({
    statusCode: 403,
    data: {
      error: {
        code: NONPROD_WRITE_BLOCKED,
        message: 'Chỉ có thể tạo tòa nhà mới trên môi trường production.',
      },
    },
  })
}
