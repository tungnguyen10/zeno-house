import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildExpected, countCopyRows, countFiles } from '../../scripts/backup/finalize-manifest.mjs'

describe('countCopyRows', () => {
  it('counts rows per COPY block, quoted or not, including empty tables', () => {
    const sql = [
      'SET session_replication_role = replica;',
      'COPY "auth"."users" ("id", "email") FROM stdin;',
      'a\tx@example.com',
      'b\ty@example.com',
      '\\.',
      '',
      'COPY public.invoices (id) FROM stdin;',
      '\\.',
      'COPY "public"."contract_payments" ("id") FROM stdin;',
      '1',
      '\\.',
    ].join('\n')
    expect(countCopyRows(sql)).toEqual({ 'auth.users': 2, 'public.invoices': 0, 'public.contract_payments': 1 })
  })

  it('ignores tables outside public and auth', () => {
    const sql = 'COPY "storage"."objects" ("id") FROM stdin;\n1\n\\.\n'
    expect(countCopyRows(sql)).toEqual({})
  })
})

describe('buildExpected', () => {
  const prod = { counts: { 'public.invoices': 99 }, sums: { 'invoices.total_amount': '10.00' }, objects: { docs: 3, avatars: 0 } }

  it('uses dump row counts, production sums and copied storage counts', () => {
    const { manifest, emptyBuckets } = buildExpected(prod, { 'public.invoices': 5 }, { docs: 3, avatars: 0 })
    expect(manifest).toEqual({ counts: { 'public.invoices': 5 }, sums: { 'invoices.total_amount': '10.00' }, storage: { docs: 3, avatars: 0 } })
    expect(emptyBuckets).toEqual([])
  })

  it('flags a bucket copied empty although production has objects', () => {
    expect(buildExpected(prod, {}, { docs: 0, avatars: 0 }).emptyBuckets).toEqual(['docs'])
  })

  it('tolerates small differences from writes during the copy', () => {
    expect(buildExpected(prod, {}, { docs: 2, avatars: 1 }).emptyBuckets).toEqual([])
  })
})

describe('countFiles', () => {
  let dir: string
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('counts files per bucket directory recursively', () => {
    dir = mkdtempSync(join(tmpdir(), 'storage-'))
    mkdirSync(join(dir, 'docs', 'a', 'b'), { recursive: true })
    mkdirSync(join(dir, 'avatars'))
    writeFileSync(join(dir, 'docs', 'one'), '')
    writeFileSync(join(dir, 'docs', 'a', 'b', 'two'), '')
    expect(countFiles(dir)).toEqual({ avatars: 0, docs: 2 })
  })
})
