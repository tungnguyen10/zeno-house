import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertTenantFacingWriteAllowed,
  isTenantFacingWriteAllowed,
  type TenantFacingWriteAction,
} from '../../../server/utils/tenant-facing-write-guard'

const isQaBuilding = vi.hoisted(() => vi.fn())
vi.mock('../../../server/repositories/buildings/qa', () => ({ BuildingQaRepository: { isQaBuilding } }))

const event = {} as never
const QA_BUILDING = '11111111-1111-4111-8111-111111111111'
const REAL_BUILDING = '22222222-2222-4222-8222-222222222222'

function stubConfig(config: Record<string, unknown>) {
  vi.stubGlobal('useRuntimeConfig', () => config)
}

describe('assertTenantFacingWriteAllowed', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    isQaBuilding.mockReset()
    isQaBuilding.mockResolvedValue(false)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('allows any building in production', async () => {
    stubConfig({ deploymentEnv: 'production', nonprodWriteBuildingIds: '' })
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).resolves.toBeUndefined()
  })

  it.each([
    ['local value', 'development'],
    ['preview value', 'preview'],
    ['missing value', undefined],
    ['empty value', ''],
    ['wrong case', 'Production'],
    ['padded value', ' production '],
  ])('blocks a real building when deployment env is a %s', async (_label, deploymentEnv) => {
    stubConfig({ deploymentEnv, nonprodWriteBuildingIds: '' })
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).rejects.toEqual(
      expect.objectContaining({
        statusCode: 403,
        data: {
          error: {
            code: 'NONPROD_WRITE_BLOCKED',
            message: 'Môi trường phát triển không được phát hành hóa đơn cho tòa nhà thật.',
          },
        },
      }),
    )
  })

  it('blocks when runtime config omits both keys', async () => {
    stubConfig({})
    expect(await isTenantFacingWriteAllowed(event, REAL_BUILDING)).toBe(false)
  })

  it('allows a general write to an allowlisted building outside production', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: ` ${QA_BUILDING.toUpperCase()} , ${'33333333-3333-4333-8333-333333333333'}` })
    await expect(isTenantFacingWriteAllowed(event, QA_BUILDING)).resolves.toBe(true)
    await expect(isTenantFacingWriteAllowed(event, REAL_BUILDING)).resolves.toBe(false)
  })

  it.each([
    'invoice.issue', 'invoice.issue_and_pay', 'invoice.reissue', 'checkout.issue_final',
    'checkout.confirm', 'invoice_email.enqueue', 'invoice_email.resend', 'announcement.publish',
  ] satisfies TenantFacingWriteAction[])('requires an actual QA flag for %s on an allowlisted building', async (action) => {
    stubConfig({ deploymentEnv: 'preview', nonprodWriteBuildingIds: REAL_BUILDING })
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, action))
      .rejects.toMatchObject({ statusCode: 403, data: { error: { code: 'NONPROD_WRITE_BLOCKED' } } })
    expect(isQaBuilding).toHaveBeenCalledWith(event, REAL_BUILDING)
  })

  it.each([
    ['empty allowlist', ''],
    ['only separators', ' , ,'],
    ['malformed id', 'not-a-uuid'],
    ['wildcard', '*'],
    ['partial id', QA_BUILDING.slice(0, 8)],
  ])('does not unlock writes with an %s', async (_label, ids) => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: ids })
    expect(await isTenantFacingWriteAllowed(event, QA_BUILDING)).toBe(false)
    expect(await isTenantFacingWriteAllowed(event, 'not-a-uuid')).toBe(false)
    expect(await isTenantFacingWriteAllowed(event, '*')).toBe(false)
  })

  it('blocks an empty building id even when the allowlist is set', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: QA_BUILDING })
    expect(await isTenantFacingWriteAllowed(event, '')).toBe(false)
  })

  it('uses an action-specific message for invoice email', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice_email.resend')).rejects.toEqual(
      expect.objectContaining({
        data: {
          error: {
            code: 'NONPROD_WRITE_BLOCKED',
            message: 'Môi trường phát triển không được gửi email hóa đơn cho tòa nhà thật.',
          },
        },
      }),
    )
  })

  it('logs the action and building without tenant data when blocked', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'checkout.confirm')).rejects.toThrow()
    expect(console.warn).toHaveBeenCalledWith('[NONPROD_WRITE_BLOCKED]', {
      action: 'checkout.confirm',
      buildingId: REAL_BUILDING,
    })
  })

  it('allows a building flagged is_qa outside production without an allowlist entry', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    isQaBuilding.mockImplementation(async (_event: unknown, id: string) => id === QA_BUILDING)
    await expect(assertTenantFacingWriteAllowed(event, QA_BUILDING, 'invoice.issue')).resolves.toBeUndefined()
    await expect(assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).rejects.toEqual(
      expect.objectContaining({ statusCode: 403 }),
    )
    expect(isQaBuilding).toHaveBeenCalledWith(event, QA_BUILDING)
  })

  it('does not look up the database in production, for allowlisted ids or malformed ids', async () => {
    stubConfig({ deploymentEnv: 'production', nonprodWriteBuildingIds: '' })
    expect(await isTenantFacingWriteAllowed(event, REAL_BUILDING)).toBe(true)
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: QA_BUILDING })
    expect(await isTenantFacingWriteAllowed(event, QA_BUILDING)).toBe(true)
    expect(await isTenantFacingWriteAllowed(event, 'not-a-uuid')).toBe(false)
    expect(isQaBuilding).not.toHaveBeenCalled()
  })

  it('fails closed when the QA lookup errors', async () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    isQaBuilding.mockRejectedValue(new Error('db down'))
    await expect(assertTenantFacingWriteAllowed(event, QA_BUILDING, 'invoice.issue')).rejects.toThrow('db down')
  })
})
