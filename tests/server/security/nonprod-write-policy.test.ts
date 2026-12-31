import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NONPROD_WRITE_POLICIES } from '../../../server/utils/nonprod-write-policy'
import type { NonprodWritePolicy } from '../../../server/utils/nonprod-write-policy'

// Number of residual-real-write routes when the registry was written. It may only go down.
const RESIDUAL_ROUTE_BASELINE = 110

// Exact qa-guard routes. A new route under a broad qa-guard prefix must be added here on purpose,
// after confirming its service calls the guard.
const QA_GUARD_ROUTES = [
  'billing/invoices/[id]/email-deliveries/resend.post.ts',
  'billing/invoices/[id]/reissue.post.ts',
  'billing/invoices/email-deliveries.post.ts',
  'billing/periods/[id]/issue-and-pay.post.ts',
  'billing/periods/[id]/issue.post.ts',
  'building-fixed-costs/[id].patch.ts',
  'building-fixed-costs/index.post.ts',
  'building-services/[id].delete.ts',
  'building-services/[id].patch.ts',
  'building-services/index.post.ts',
  'buildings/[id].delete.ts',
  'buildings/[id].patch.ts',
  'buildings/[id]/announcements/index.post.ts',
  'buildings/[id]/announcements/preview.post.ts',
  'buildings/[id]/contract-profile/index.patch.ts',
  'buildings/[id]/contract-profile/index.put.ts',
  'buildings/[id]/inventory-template/apply.post.ts',
  'buildings/[id]/inventory-template/index.put.ts',
  'buildings/[id]/invoice-email-settings/index.put.ts',
  'buildings/[id]/invoice-profile/index.put.ts',
  'buildings/[id]/management-contact.put.ts',
  'buildings/[id]/rooms/batch.post.ts',
  'buildings/[id]/visibility.patch.ts',
  'buildings/bulk.post.ts',
  'contract-services/[id].delete.ts',
  'contract-services/[id].patch.ts',
  'contract-services/sync.post.ts',
  'contracts/[id]/checkout/confirm.post.ts',
  'contracts/[id]/checkout/issue-final.post.ts',
  'prepaid-expenses/[id].delete.ts',
  'prepaid-expenses/[id].patch.ts',
  'prepaid-expenses/index.post.ts',
  'recurring-expenses/[id].delete.ts',
  'recurring-expenses/[id].patch.ts',
  'recurring-expenses/[id]/dismiss.post.ts',
  'recurring-expenses/[id]/record.post.ts',
  'recurring-expenses/index.post.ts',
  'reserve-fund-rates/[id].patch.ts',
  'reserve-fund-rates/index.post.ts',
  'rooms/[id].delete.ts',
  'rooms/[id].patch.ts',
  'rooms/[id]/inventory.put.ts',
  'rooms/bulk.post.ts',
  'rooms/index.post.ts',
  'service-catalog/index.post.ts',
]

const root = process.cwd()
const apiRoot = join(root, 'server/api')

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? files(join(dir, entry.name))
    : [join(dir, entry.name)])
}

const mutations = files(apiRoot)
  .map(path => relative(apiRoot, path))
  .filter(path => /\.(post|put|patch|delete)\.ts$/.test(path))

function policyFor(route: string): NonprodWritePolicy | undefined {
  return NONPROD_WRITE_POLICIES
    .filter(policy => route.startsWith(policy.routePrefix))
    .sort((a, b) => b.routePrefix.length - a.routePrefix.length)[0]
}

describe('nonprod write policy registry', () => {
  it('only contains handler files whose method the registry enumerates', () => {
    const odd = files(apiRoot).map(path => relative(apiRoot, path)).filter(path => !/\.(get|post|put|patch|delete)\.ts$/.test(path))
    expect(odd).toEqual([])
  })

  it('matches every route to exactly one best policy', () => {
    for (const route of mutations) {
      const matches = NONPROD_WRITE_POLICIES.filter(policy => route.startsWith(policy.routePrefix))
      const longest = Math.max(...matches.map(policy => policy.routePrefix.length))
      expect(matches.filter(policy => policy.routePrefix.length === longest), route).toHaveLength(1)
    }
  })

  it('keeps the qa-guard route list explicit', () => {
    const routes = mutations.filter(route => policyFor(route)?.kind === 'qa-guard').sort()
    expect(routes).toEqual([...QA_GUARD_ROUTES].sort())
  })

  it('classifies every mutating API route', () => {
    expect(mutations.filter(route => !policyFor(route))).toEqual([])
  })

  it('qa-guard entries point at a service that calls the guard', () => {
    const guards = ['assertPhase01WriteAllowed(', 'assertTenantFacingWriteAllowed(', 'isTenantFacingWriteAllowed(']
    const qa = NONPROD_WRITE_POLICIES.filter(policy => policy.kind === 'qa-guard')
    expect(qa.length).toBeGreaterThan(0)
    for (const policy of qa) {
      expect(policy.guardFiles?.length, policy.routePrefix).toBeGreaterThan(0)
      for (const file of policy.guardFiles!) {
        const path = join(root, file)
        expect(existsSync(path), `${policy.routePrefix} -> ${file}`).toBe(true)
        const source = readFileSync(path, 'utf8')
        expect(guards.some(guard => source.includes(guard)), `${policy.routePrefix} -> ${file}`).toBe(true)
      }
    }
  })

  it('worker-secret routes check the secret', () => {
    const routes = mutations.filter(route => policyFor(route)?.kind === 'worker-secret')
    expect(routes.length).toBeGreaterThan(0)
    for (const route of routes) {
      const source = readFileSync(join(apiRoot, route), 'utf8')
      // Either internalSecretMatches(...) or a header compared with the secret, followed by a throw.
      const inline = /get(?:Request)?Header\([^)]*\)\s*!==\s*secret[\s\S]{0,200}?throw/
      const ok = source.includes('internalSecretMatches(') || inline.test(source) || (route.startsWith('webhooks/') && /webhooks\.verify\(/.test(source))
      expect(ok, route).toBe(true)
    }
  })

  it('blocked-outside-production entries name the blocking helper', () => {
    for (const policy of NONPROD_WRITE_POLICIES.filter(p => p.kind === 'blocked-outside-production')) {
      const source = (policy.guardFiles ?? []).map(file => readFileSync(join(root, file), 'utf8')).join('\n')
      expect(source, policy.routePrefix).toContain('assertPhase01BuildingCreationAllowed(')
    }
  })

  it('residual entries carry a reason and a removal milestone', () => {
    const residual = NONPROD_WRITE_POLICIES.filter(policy => policy.kind === 'residual-real-write')
    expect(residual.length).toBeGreaterThan(0)
    for (const policy of residual) {
      expect(policy.reason.trim().length, policy.routePrefix).toBeGreaterThan(0)
      expect(policy.removeBy, policy.routePrefix).toMatch(/^(MM-\d|DEC-08)/)
    }
  })

  it('residual routes never grow', () => {
    const count = mutations.filter(route => policyFor(route)?.kind === 'residual-real-write').length
    expect(count, 'lower or raise RESIDUAL_ROUTE_BASELINE to match').toBe(RESIDUAL_ROUTE_BASELINE)
  })
})
