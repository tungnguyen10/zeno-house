import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
const maybeSingle = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc, from }) }))

const SOURCE_ID = '0b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f70'
const QA_ID = '1b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f71'
const KEY = '3b5f0d3e-1c55-4a77-9d0f-2c3b4d5e6f73'
const input = { actorId: 'admin-1', sourceBuildingId: SOURCE_ID, name: 'QA - Tòa A', idempotencyKey: KEY }

async function repository() {
  return (await import('../../../server/repositories/buildings/qa')).BuildingQaRepository
}

beforeEach(() => {
  vi.clearAllMocks()
  const chain = { select: () => chain, eq: () => chain, maybeSingle }
  from.mockReturnValue(chain)
})

describe('BuildingQaRepository.cloneForQa', () => {
  it('calls the RPC with the actor, source, name and idempotency key', async () => {
    const result = { building_id: QA_ID, source_building_id: SOURCE_ID, replayed: false, counts: { room: 1 } }
    rpc.mockResolvedValue({ data: result, error: null })

    await expect((await repository()).cloneForQa({ context: {} } as never, input)).resolves.toEqual(result)
    expect(rpc).toHaveBeenCalledWith('clone_building_for_qa_sanitized', {
      p_actor: 'admin-1',
      p_source_building: SOURCE_ID,
      p_name: 'QA - Tòa A',
      p_idempotency_key: KEY,
    })
  })

  it.each([
    ['QA_CLONE_NAME_INVALID', 422],
    ['QA_CLONE_SOURCE_NOT_FOUND', 404],
    ['QA_CLONE_SOURCE_IS_QA', 409],
    ['QA_CLONE_IDEMPOTENCY_CONFLICT', 409],
    ['QA_CLONE_LEGACY_RECONCILIATION_REQUIRED', 409],
    ['ROOM_ACTIVE_CONTRACT_REQUIRED', 409],
    ['ROOM_UNAVAILABLE_FOR_CONTRACT', 409],
    ['QA_CLONE_SOURCE_CHANGED', 409],
    ['TENANT_BUSY', 409],
    ['CHECKOUT_METER_SCOPE_INVALID', 409],
  ])('maps %s to HTTP %i without leaking database text', async (message, statusCode) => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message } })
    const error = await (await repository()).cloneForQa({ context: {} } as never, input).catch(e => e)
    expect(error).toMatchObject({ statusCode })
    expect(JSON.stringify(error.data)).not.toContain('P0001')
  })

  it('refuses cloning until the privacy RPC is deployed without calling the legacy RPC', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42883', message: 'function does not exist' } })
    await expect((await repository()).cloneForQa({ context: {} } as never, input)).rejects.toMatchObject({ statusCode: 503 })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc.mock.calls[0]?.[0]).toBe('clone_building_for_qa_sanitized')
  })

  it('treats other database errors as internal', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'private database detail' } })
    const error = await (await repository()).cloneForQa({ context: {} } as never, input).catch(e => e)
    expect(error).toMatchObject({ statusCode: 500 })
    expect(JSON.stringify(error.data)).not.toContain('private database detail')
  })
})

describe('BuildingQaRepository.isQaBuilding', () => {
  it('reads the is_qa flag', async () => {
    maybeSingle.mockResolvedValueOnce({ data: { is_qa: true }, error: null })
    expect(await (await repository()).isQaBuilding({ context: {} } as never, QA_ID)).toBe(true)
    maybeSingle.mockResolvedValueOnce({ data: { is_qa: false }, error: null })
    expect(await (await repository()).isQaBuilding({ context: {} } as never, SOURCE_ID)).toBe(false)
    maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await (await repository()).isQaBuilding({ context: {} } as never, SOURCE_ID)).toBe(false)
  })

  it('throws on a lookup error so the write guard fails closed', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    await expect((await repository()).isQaBuilding({ context: {} } as never, QA_ID)).rejects.toMatchObject({ statusCode: 500 })
  })
})
