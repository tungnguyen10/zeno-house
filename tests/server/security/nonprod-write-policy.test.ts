import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NONPROD_WRITE_POLICIES } from '../../../server/utils/nonprod-write-policy'
import type { NonprodWritePolicy } from '../../../server/utils/nonprod-write-policy'

// Number of residual-real-write routes when the registry was written. It may only go down.
const RESIDUAL_ROUTE_BASELINE = 110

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
      const policy = policyFor(route)!
      const source = readFileSync(join(apiRoot, route), 'utf8')
      // A route either calls internalSecretMatches or names its own check in backticks in the reason.
      const declared = [...policy.reason.matchAll(/`([^`]+)`/g)].map(match => match[1]!)
      const ok = source.includes('internalSecretMatches') || declared.some(token => source.includes(token))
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
    expect(count).toBeLessThanOrEqual(RESIDUAL_ROUTE_BASELINE)
  })
})
