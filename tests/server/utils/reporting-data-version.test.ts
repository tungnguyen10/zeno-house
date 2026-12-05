import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bumpReportingDataVersion,
  getReportingDataVersion,
  isDataMutationResponse,
} from '../../../server/utils/reporting-data-version'

describe('reporting data version', () => {
  it('bumps monotonically', () => {
    const before = getReportingDataVersion()
    expect(bumpReportingDataVersion()).toBe(before + 1)
    expect(getReportingDataVersion()).toBe(before + 1)
  })

  it.each([
    ['POST', '/api/billing/payments', 200, true],
    ['PATCH', '/api/contracts/abc', 204, true],
    ['DELETE', '/api/building-expenses/abc', 200, true],
    ['PUT', '/api/buildings/abc/visibility', 201, true],
    ['GET', '/api/dashboard/summary', 200, false],
    ['HEAD', '/api/dashboard/summary', 200, false],
    ['OPTIONS', '/api/billing/payments', 204, false],
    ['POST', '/api/billing/payments', 409, false],
    ['POST', '/api/billing/payments', 500, false],
    ['POST', '/_nuxt/entry.js', 200, false],
    ['post', '/api/x', 200, true],
  ] as const)('%s %s %s → %s', (method, path, status, expected) => {
    expect(isDataMutationResponse(method, path, status)).toBe(expected)
  })
})

describe('reporting data version plugin', () => {
  let hook: ((event: unknown, response?: unknown) => void) | undefined

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (fn: (app: unknown) => void) => fn)
    const plugin = (await import('../../../server/plugins/reporting-data-version')).default as unknown as (app: unknown) => void
    plugin({ hooks: { hook: (name: string, fn: (event: unknown, response?: unknown) => void) => { if (name === 'beforeResponse') hook = fn } } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('does not bump when the response body is an h3 error', async () => {
    const { createError } = await import('h3')
    const { getReportingDataVersion: version } = await import('../../../server/utils/reporting-data-version')
    const start = version()
    hook!(
      { method: 'POST', path: '/api/billing/payments', node: { res: { statusCode: 200 } } },
      { body: createError({ statusCode: 422 }) },
    )
    expect(version()).toBe(start)
  })

  it('bumps after a successful mutation and not after a read or failure', async () => {
    const { getReportingDataVersion: version } = await import('../../../server/utils/reporting-data-version')
    const start = version()
    hook!({ method: 'GET', path: '/api/dashboard/summary', node: { res: { statusCode: 200 } } })
    hook!({ method: 'POST', path: '/api/billing/payments', node: { res: { statusCode: 422 } } })
    expect(version()).toBe(start)
    hook!({ method: 'POST', path: '/api/billing/payments', node: { res: { statusCode: 200 } } })
    expect(version()).toBe(start + 1)
  })
})
