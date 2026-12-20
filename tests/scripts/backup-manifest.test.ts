import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BACKUP_BUCKETS } from '../../scripts/backup/buckets.mjs'
import { compareManifest } from '../../scripts/backup/compare-manifest.mjs'

const empty = { counts: {}, sums: {}, storage: {} }

describe('compareManifest', () => {
  it('passes identical manifests', () => {
    const m = { counts: { 'public.a': 2 }, sums: { 'invoices.total_amount': '10.00' }, storage: { docs: 1 } }
    expect(compareManifest(m, structuredClone(m))).toEqual([
      { key: 'counts.public.a', ok: true, verdict: 'PASS' },
      { key: 'storage.docs', ok: true, verdict: 'PASS' },
      { key: 'sums.invoices.total_amount', ok: true, verdict: 'PASS' },
    ])
  })

  it('skips storageBytes and digests when the expected manifest predates them', () => {
    const v1 = { counts: { 'public.a': 1 }, sums: {}, storage: { docs: 1 } }
    const actual = { ...structuredClone(v1), storageBytes: { docs: 10 }, digests: { 'public.a': 'x' } }
    expect(compareManifest(v1, actual).every(r => r.verdict === 'PASS')).toBe(true)
  })

  it('fails an archive flagged incomplete even when its contents match', () => {
    const m = { ...empty, incomplete: ['bucket:b'] }
    expect(compareManifest(m, structuredClone(m))).toEqual([{ key: 'incomplete.bucket:b', ok: false, verdict: 'FAIL' }])
  })

  it('fails a table missing on either side', () => {
    const r = compareManifest({ ...empty, counts: { 'public.a': 1 } }, { ...empty, counts: { 'public.b': 1 } })
    expect(r).toEqual([{ key: 'counts.public.a', ok: false, verdict: 'FAIL' }, { key: 'counts.public.b', ok: false, verdict: 'FAIL' }])
  })

  it('accepts an extra empty table that only exists after restore', () => {
    const r = compareManifest({ ...empty, counts: { 'public.a': 1 } }, { ...empty, counts: { 'public.a': 1, 'auth.new_table': 0 } })
    expect(r).toEqual([{ key: 'counts.auth.new_table', ok: true, verdict: 'PASS' }, { key: 'counts.public.a', ok: true, verdict: 'PASS' }])
  })

  it('requires exact sum equality as strings', () => {
    const r = compareManifest({ ...empty, sums: { 'invoices.paid_amount': '100.00' } },
      { ...empty, sums: { 'invoices.paid_amount': '100.0' } })
    expect(r).toEqual([{ key: 'sums.invoices.paid_amount', ok: false, verdict: 'FAIL' }])
  })

  it('compares storage file counts per bucket', () => {
    const r = compareManifest({ ...empty, storage: { docs: 3 } }, { ...empty, storage: { docs: 2 } })
    expect(r).toEqual([{ key: 'storage.docs', ok: false, verdict: 'FAIL' }])
  })
})

describe('compareManifest v2', () => {
  it('fails a production table that the restore only has empty', () => {
    const e = { version: 2, tables: ['auth.users', 'public.a'], counts: { 'public.a': 1 }, sums: {}, storage: {} }
    const r = compareManifest(e, { ...empty, counts: { 'public.a': 1, 'auth.users': 0 } })
    expect(r).toContainEqual({ key: 'counts.auth.users', ok: false, verdict: 'FAIL' })
  })

  it('still accepts a new empty platform table that production never had', () => {
    const e = { version: 2, tables: ['public.a'], counts: { 'public.a': 1 }, sums: {}, storage: {} }
    const r = compareManifest(e, { ...empty, counts: { 'public.a': 1, 'auth.new_table': 0 } })
    expect(r).toContainEqual({ key: 'counts.auth.new_table', ok: true, verdict: 'PASS' })
  })

  it('compares storage bytes per bucket', () => {
    const r = compareManifest({ ...empty, storageBytes: { docs: 1000 } }, { ...empty, storageBytes: { docs: 900 } })
    expect(r).toEqual([{ key: 'storageBytes.docs', ok: false, verdict: 'FAIL' }])
  })

  it('keeps the v1 rule for archives without a version', () => {
    const r = compareManifest({ ...empty, tables: ['auth.users'], counts: {} }, { ...empty, counts: { 'auth.users': 0 } })
    expect(r).toEqual([{ key: 'counts.auth.users', ok: true, verdict: 'PASS' }])
  })
})

describe('compareManifest digests and changed keys', () => {
  it('detects the same row count with different content', () => {
    const base = { counts: { 'public.invoices': 3 }, sums: {}, storage: {} }
    const r = compareManifest(
      { ...base, digests: { 'public.invoices': 'aaa' } },
      { ...base, digests: { 'public.invoices': 'bbb' } },
    )
    expect(r).toContainEqual({ key: 'digests.public.invoices', ok: false, verdict: 'FAIL' })
    expect(r).toContainEqual({ key: 'counts.public.invoices', ok: true, verdict: 'PASS' })
  })

  it('skips digests for archives without digests', () => {
    const base = { counts: { 'public.invoices': 3 }, sums: {}, storage: {} }
    const r = compareManifest(base, { ...base, digests: { 'public.invoices': 'bbb' } })
    expect(r).toEqual([{ key: 'counts.public.invoices', ok: true, verdict: 'PASS' }])
  })

  it('marks a key listed in expected.changed as CHANGED even when it differs', () => {
    const r = compareManifest(
      { ...empty, sums: { 'invoices.paid_amount': '1.00' }, changed: ['sums.invoices.paid_amount'] },
      { ...empty, sums: { 'invoices.paid_amount': '2.00' } },
    )
    expect(r).toEqual([{ key: 'sums.invoices.paid_amount', ok: false, verdict: 'CHANGED' }])
  })
})

describe('compare-manifest CLI', () => {
  let dir: string
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function run(expected: object, actual: object) {
    dir = mkdtempSync(join(tmpdir(), 'manifest-'))
    writeFileSync(join(dir, 'e.json'), JSON.stringify(expected))
    writeFileSync(join(dir, 'a.json'), JSON.stringify(actual))
    try {
      return { code: 0, stdout: execFileSync('node', ['scripts/backup/compare-manifest.mjs', join(dir, 'e.json'), join(dir, 'a.json')], { encoding: 'utf8' }) }
    }
    catch (error) {
      const e = error as { status: number, stdout: string }
      return { code: e.status, stdout: e.stdout }
    }
  }

  it('prints only key and verdict, never data values', () => {
    const m = { counts: { 'public.a': 123456 }, sums: { 'invoices.total_amount': '987654.00' }, storage: {} }
    const { code, stdout } = run(m, { ...m, counts: { 'public.a': 123455 } })
    expect(code).toBe(1)
    expect(stdout).not.toMatch(/12345|98765/)
    expect(stdout.trim().split('\n')).toEqual(['counts.public.a FAIL', 'sums.invoices.total_amount PASS'])
  })

  it('reports a key that changed during the backup as CHANGED', () => {
    const e = { ...empty, sums: { 'invoices.paid_amount': '555.00' }, changed: ['sums.invoices.paid_amount'] }
    const { code, stdout } = run(e, { ...empty, sums: { 'invoices.paid_amount': '777.00' } })
    expect(code).toBe(1)
    expect(stdout).toContain('sums.invoices.paid_amount CHANGED\n')
    expect(stdout).not.toMatch(/555|777/)
  })

  it('exits 0 when everything matches', () => {
    expect(run(empty, empty).code).toBe(0)
  })
})

describe('manifest.sql', () => {
  const sql = readFileSync('scripts/backup/manifest.sql', 'utf8').replace(/--.*$/gm, '')

  it('is read-only', () => {
    expect(sql).toMatch(/begin transaction read only/i)
    expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|truncate|grant|revoke)\b|create\s+(table|function|or)/i)
  })

  it('covers both schemas and the required money sums', () => {
    expect(sql).toMatch(/'public'/)
    expect(sql).toMatch(/'auth'/)
    expect(sql).toMatch(/total_amount/)
    expect(sql).toMatch(/paid_amount/)
    expect(sql).toMatch(/contract_payments/)
    expect(sql).toMatch(/payment_type/)
    expect(sql).not.toMatch(/reltuples/)
  })

  it('skips auth.schema_migrations, which the dump excludes and each GoTrue version fills itself', () => {
    expect(sql).toMatch(/not \(t\.table_schema = 'auth' and t\.table_name = 'schema_migrations'\)/)
  })

  it('pins UTC and digests the money and identity tables', () => {
    expect(sql).toMatch(/set local timezone = 'utc'/i)
    for (const t of ['public.invoices', 'public.invoice_payments', 'public.contract_payments', 'public.contracts', 'public.tenants', 'auth.users']) {
      expect(sql).toContain(t)
    }
    expect(sql).toMatch(/'digests'/)
    expect(sql).toMatch(/row\(u\.id, u\.email, u\.raw_app_meta_data\)/)
    expect(sql).not.toMatch(/encrypted_password/)
  })

  it('lists exactly BACKUP_BUCKETS and sums object bytes', () => {
    expect(sql).toMatch(/'objects'/)
    expect(sql).toMatch(/'objectBytes'/)
    expect(sql).toMatch(/from storage\.objects/)
    expect(sql).toMatch(/sum\(coalesce\(\(metadata->>'size'\)::bigint, 0\)\)/)
    expect(bucketsIn(sql)).toEqual([...BACKUP_BUCKETS].sort())
  })
})

function bucketsIn(sql: string) {
  const list = sql.match(/bucket_id in \(([^)]*)\)/i)?.[1] ?? ''
  return [...list.matchAll(/'([^']+)'/g)].map(m => m[1]).sort()
}

describe('objects.sql', () => {
  const sql = readFileSync('scripts/backup/objects.sql', 'utf8').replace(/--.*$/gm, '')

  it('is read-only', () => {
    expect(sql).toMatch(/begin transaction read only/i)
    expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|truncate|grant|revoke)\b|create\s+(table|function|or)/i)
  })

  it('prints objects and objectBytes for the same bucket list', () => {
    expect(sql).toMatch(/'objects'/)
    expect(sql).toMatch(/'objectBytes'/)
    expect(bucketsIn(sql)).toEqual([...BACKUP_BUCKETS].sort())
  })
})
