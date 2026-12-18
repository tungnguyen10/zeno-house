import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { compareManifest } from '../../scripts/backup/compare-manifest.mjs'

const empty = { counts: {}, sums: {}, storage: {} }

describe('compareManifest', () => {
  it('passes identical manifests', () => {
    const m = { counts: { 'public.a': 2 }, sums: { 'invoices.total_amount': '10.00' }, storage: { docs: 1 } }
    expect(compareManifest(m, structuredClone(m))).toEqual([
      { key: 'counts.public.a', ok: true },
      { key: 'storage.docs', ok: true },
      { key: 'sums.invoices.total_amount', ok: true },
    ])
  })

  it('fails a table missing on either side', () => {
    const r = compareManifest({ ...empty, counts: { 'public.a': 1 } }, { ...empty, counts: { 'public.b': 1 } })
    expect(r).toEqual([{ key: 'counts.public.a', ok: false }, { key: 'counts.public.b', ok: false }])
  })

  it('accepts an extra empty table that only exists after restore', () => {
    const r = compareManifest({ ...empty, counts: { 'public.a': 1 } }, { ...empty, counts: { 'public.a': 1, 'auth.new_table': 0 } })
    expect(r).toEqual([{ key: 'counts.auth.new_table', ok: true }, { key: 'counts.public.a', ok: true }])
  })

  it('requires exact sum equality as strings', () => {
    const r = compareManifest({ ...empty, sums: { 'invoices.paid_amount': '100.00' } },
      { ...empty, sums: { 'invoices.paid_amount': '100.0' } })
    expect(r).toEqual([{ key: 'sums.invoices.paid_amount', ok: false }])
  })

  it('compares storage file counts per bucket', () => {
    const r = compareManifest({ ...empty, storage: { docs: 3 } }, { ...empty, storage: { docs: 2 } })
    expect(r).toEqual([{ key: 'storage.docs', ok: false }])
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

  it('records production object counts for the five buckets', () => {
    expect(sql).toMatch(/'objects'/)
    expect(sql).toMatch(/from storage\.objects/)
  })
})
