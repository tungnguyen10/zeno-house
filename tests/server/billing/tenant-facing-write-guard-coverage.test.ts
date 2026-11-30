import { readFileSync, readdirSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every server path that issues invoices or queues tenant-facing email must pass through
 * `assertTenantFacingWriteAllowed` because local development writes to the production DB.
 * This test fails when a new call site reaches a guarded RPC without the guard.
 */
const GUARDED_RPCS = [
  'issue_period_invoices',
  'issue_and_pay',
  'reissue_invoice_with_audit',
  'contract_checkout_issue_final',
  'contract_checkout_confirm',
  'enqueue_invoice_email_delivery',
  'resend_invoice_email_delivery',
  'publish_tenant_announcement',
] as const

const GUARD_CALL = 'assertTenantFacingWriteAllowed('
const root = process.cwd()

function listTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) return listTs(path)
    return entry.name.endsWith('.ts') ? [path] : []
  })
}

const serverFiles = listTs(resolve(root, 'server')).map(path => ({
  path: relative(root, path),
  source: readFileSync(path, 'utf8'),
}))
const repositoryFiles = serverFiles.filter(file => file.path.startsWith('server/repositories/'))
const callerFiles = serverFiles.filter(file =>
  !file.path.startsWith('server/repositories/') && file.path !== 'server/utils/tenant-facing-write-guard.ts')

const METHOD_START = /^ {2}(?:async\s+)?([A-Za-z_]\w*)\s*\(/gm

/** Body slices of object-literal methods (two-space indented) keyed by method name. */
function methodSlices(source: string): Array<{ name: string, start: number, body: string }> {
  const starts = [...source.matchAll(METHOD_START)].map(match => ({ name: match[1]!, start: match.index! }))
  return starts.map((method, index) => ({
    ...method,
    body: source.slice(method.start, starts[index + 1]?.start ?? source.length),
  }))
}

function writesTenantFacingData(body: string): boolean {
  return GUARDED_RPCS.some(name => body.includes(`'${name}'`))
    || /from\('invoices'\)\s*\.insert\(/.test(body)
}

/** Repository methods (e.g. `InvoiceRepository.issuePeriodWithAudit`) that reach a guarded write. */
const guardedRepositoryMethods = repositoryFiles.flatMap((file) => {
  const repository = file.source.match(/export const (\w+Repository)\b/)?.[1]
  if (!repository) return []
  return methodSlices(file.source)
    .filter(method => writesTenantFacingData(method.body))
    .map(method => `${repository}.${method.name}`)
})

function callSites(source: string, needle: string): number[] {
  const sites: number[] = []
  for (let index = source.indexOf(needle); index !== -1; index = source.indexOf(needle, index + 1)) sites.push(index)
  return sites
}

/** Guard must appear in the same enclosing method before the call. */
function guardedBeforeCall(source: string, callIndex: number): boolean {
  const enclosing = methodSlices(source).filter(method => method.start <= callIndex).at(-1)
  const from = enclosing?.start ?? 0
  return source.slice(from, callIndex).includes(GUARD_CALL)
}

describe('tenant-facing write guard coverage', () => {
  it('derives the repository wrappers for every guarded write', () => {
    expect(guardedRepositoryMethods).toEqual(expect.arrayContaining([
      'InvoiceRepository.issuePeriodWithAudit',
      'InvoiceRepository.reissueWithAudit',
      'InvoiceRepository.issueOne',
      'CheckoutRepository.issueFinal',
      'CheckoutRepository.confirm',
      'InvoiceEmailDeliveryRepository.enqueue',
      'InvoiceEmailDeliveryRepository.resend',
      'TenantAnnouncementRepository.publish',
    ]))
  })

  it('guards every service call to a repository method that issues invoices or queues email', () => {
    const unguarded: string[] = []
    let checked = 0
    for (const file of callerFiles) {
      for (const method of guardedRepositoryMethods) {
        for (const index of callSites(file.source, `${method}(`)) {
          checked++
          if (!guardedBeforeCall(file.source, index)) unguarded.push(`${file.path}: ${method}`)
        }
      }
    }
    expect(unguarded).toEqual([])
    expect(checked).toBeGreaterThanOrEqual(7)
  })

  it('guards every direct guarded RPC call outside repositories', () => {
    const unguarded: string[] = []
    for (const file of callerFiles) {
      for (const name of GUARDED_RPCS) {
        for (const index of callSites(file.source, `rpc('${name}'`)) {
          if (!guardedBeforeCall(file.source, index)) unguarded.push(`${file.path}: ${name}`)
        }
      }
    }
    expect(unguarded).toEqual([])
    expect(callerFiles.some(file => file.source.includes(`rpc('issue_and_pay'`))).toBe(true)
  })

  it('does not insert invoices directly outside repositories', () => {
    const offenders = callerFiles
      .filter(file => /from\('invoices'\)\s*\.insert\(/.test(file.source))
      .map(file => file.path)
    expect(offenders).toEqual([])
  })

  it('lists every checkout RPC whose latest definition inserts invoices', () => {
    const migrationsDir = resolve(root, 'supabase/migrations')
    const latest = new Map<string, string>()
    for (const name of readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort()) {
      const sql = readFileSync(resolve(migrationsDir, name), 'utf8')
      const chunks = sql.split(/create\s+(?:or\s+replace\s+)?function\s+public\./i).slice(1)
      for (const chunk of chunks) {
        const fn = chunk.match(/^(\w+)/)?.[1]
        if (fn) latest.set(fn, chunk.split(/\$\$\s*;/)[0] ?? chunk)
      }
    }
    const invoiceCreatingCheckoutRpcs = [...latest]
      .filter(([fn, body]) => fn.startsWith('contract_checkout_') && /insert\s+into\s+public\.invoices\s*\(/i.test(body))
      .map(([fn]) => fn)
      .sort()

    expect(invoiceCreatingCheckoutRpcs).toEqual(['contract_checkout_confirm', 'contract_checkout_issue_final'])
    for (const fn of invoiceCreatingCheckoutRpcs) expect(GUARDED_RPCS).toContain(fn)
  })
})
