import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isQa: vi.fn(), pushBuilding: vi.fn() }))
vi.mock('../../../server/repositories/buildings/qa', () => ({ BuildingQaRepository: { isQaBuilding: mocks.isQa } }))
vi.mock('../../../server/repositories/qa-outbound', () => ({ QaOutboundRepository: { pushBuildingId: mocks.pushBuilding } }))
const tenantId = '11111111-1111-4111-8111-111111111111'
const event = { context: {} } as never
let runtime: Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  runtime = { deploymentEnv: 'production', qaOutboundRecipientEmails: '', qaOutboundTenantIds: '' }
  vi.stubGlobal('useRuntimeConfig', () => runtime)
  mocks.isQa.mockResolvedValue(true)
  mocks.pushBuilding.mockResolvedValue('qa-building')
})

describe('QA outbound recipient boundary', () => {
  it('preserves real-building production dispatch but denies QA recipients by default', async () => {
    const { QaOutboundService } = await import('../../../server/services/qa-outbound')
    mocks.isQa.mockResolvedValueOnce(false)
    expect(await QaOutboundService.emailAllowed(event, 'real', 'real@example.test')).toBe(true)
    expect(await QaOutboundService.emailAllowed(event, 'qa-building', 'real@example.test')).toBe(false)
  })

  it('requires an exact explicit QA email; wildcard and domain matching do not grant access', async () => {
    const { QaOutboundService } = await import('../../../server/services/qa-outbound')
    runtime.qaOutboundRecipientEmails = ' Test@Example.test ,*,@example.test'
    expect(await QaOutboundService.emailAllowed(event, 'qa-building', 'test@example.test')).toBe(true)
    expect(await QaOutboundService.emailAllowed(event, 'qa-building', 'someone@example.test')).toBe(false)
  })

  it('checks QA push tenant IDs and resolves the building from the notification', async () => {
    const { QaOutboundService } = await import('../../../server/services/qa-outbound')
    expect(await QaOutboundService.pushAllowed(event, 'notification', tenantId, 'test-device')).toBe(false)
    runtime.qaOutboundTenantIds = tenantId
    expect(await QaOutboundService.pushAllowed(event, 'notification', tenantId, 'test-device')).toBe(false)
    runtime.qaOutboundPushSubscriptionIds = 'test-device'
    expect(await QaOutboundService.pushAllowed(event, 'notification', tenantId, 'test-device')).toBe(true)
    expect(await QaOutboundService.pushAllowed(event, 'notification', tenantId, 'real-device')).toBe(false)
    expect(mocks.pushBuilding).toHaveBeenCalledWith(event, 'notification')
    mocks.pushBuilding.mockResolvedValueOnce(null)
    expect(await QaOutboundService.pushAllowed(event, 'missing', tenantId, 'test-device')).toBe(false)
  })

  it('never allows nonproduction dispatch or fails open on QA lookup errors', async () => {
    const { QaOutboundService } = await import('../../../server/services/qa-outbound')
    runtime.deploymentEnv = 'preview'
    expect(await QaOutboundService.emailAllowed(event, 'real', 'test@example.test')).toBe(false)
    expect(await QaOutboundService.pushAllowed(event, 'notification', tenantId, 'test-device')).toBe(false)
    expect(mocks.isQa).not.toHaveBeenCalled()
    runtime.deploymentEnv = 'production'
    mocks.isQa.mockRejectedValueOnce(new Error('lookup failed'))
    await expect(QaOutboundService.emailAllowed(event, 'qa-building', 'test@example.test')).rejects.toThrow('lookup failed')
  })
})
