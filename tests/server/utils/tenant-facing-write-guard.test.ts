import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertTenantFacingWriteAllowed,
  isTenantFacingWriteAllowed,
} from '../../../server/utils/tenant-facing-write-guard'

const event = {} as never
const QA_BUILDING = '11111111-1111-4111-8111-111111111111'
const REAL_BUILDING = '22222222-2222-4222-8222-222222222222'

function stubConfig(config: Record<string, unknown>) {
  vi.stubGlobal('useRuntimeConfig', () => config)
}

describe('assertTenantFacingWriteAllowed', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('allows any building in production', () => {
    stubConfig({ deploymentEnv: 'production', nonprodWriteBuildingIds: '' })
    expect(() => assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).not.toThrow()
  })

  it.each([
    ['local value', 'development'],
    ['preview value', 'preview'],
    ['missing value', undefined],
    ['empty value', ''],
    ['wrong case', 'Production'],
    ['padded value', ' production '],
  ])('blocks a real building when deployment env is a %s', (_label, deploymentEnv) => {
    stubConfig({ deploymentEnv, nonprodWriteBuildingIds: '' })
    expect(() => assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).toThrow(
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

  it('blocks when runtime config omits both keys', () => {
    stubConfig({})
    expect(isTenantFacingWriteAllowed(event, REAL_BUILDING)).toBe(false)
  })

  it('allows an allowlisted QA building outside production', () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: ` ${QA_BUILDING.toUpperCase()} , ${'33333333-3333-4333-8333-333333333333'}` })
    expect(() => assertTenantFacingWriteAllowed(event, QA_BUILDING, 'invoice.issue')).not.toThrow()
    expect(() => assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice.issue')).toThrow()
  })

  it.each([
    ['empty allowlist', ''],
    ['only separators', ' , ,'],
    ['malformed id', 'not-a-uuid'],
    ['wildcard', '*'],
    ['partial id', QA_BUILDING.slice(0, 8)],
  ])('does not unlock writes with an %s', (_label, ids) => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: ids })
    expect(isTenantFacingWriteAllowed(event, QA_BUILDING)).toBe(false)
    expect(isTenantFacingWriteAllowed(event, 'not-a-uuid')).toBe(false)
    expect(isTenantFacingWriteAllowed(event, '*')).toBe(false)
  })

  it('blocks an empty building id even when the allowlist is set', () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: QA_BUILDING })
    expect(isTenantFacingWriteAllowed(event, '')).toBe(false)
  })

  it('uses an action-specific message for invoice email', () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    expect(() => assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'invoice_email.resend')).toThrow(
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

  it('logs the action and building without tenant data when blocked', () => {
    stubConfig({ deploymentEnv: 'development', nonprodWriteBuildingIds: '' })
    expect(() => assertTenantFacingWriteAllowed(event, REAL_BUILDING, 'checkout.confirm')).toThrow()
    expect(console.warn).toHaveBeenCalledWith('[NONPROD_WRITE_BLOCKED]', {
      action: 'checkout.confirm',
      buildingId: REAL_BUILDING,
    })
  })
})
