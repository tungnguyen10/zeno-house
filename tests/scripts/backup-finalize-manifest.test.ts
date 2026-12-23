import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildExpected, countCopyRows, countFiles, countStorage, DUMP_EXCLUDED_TABLES } from '../../scripts/backup/finalize-manifest.mjs'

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
  const prod = {
    counts: { 'public.invoices': 99 },
    sums: { 'invoices.total_amount': '10.00' },
    digests: { 'public.invoices': 'abc' },
    objects: { docs: 10, avatars: 0 },
    objectBytes: { docs: 1000, avatars: 0 },
  }
  const after = { objects: { docs: 10, avatars: 0 }, objectBytes: { docs: 1000, avatars: 0 } }
  const full = { files: { docs: 10, avatars: 0 }, bytes: { docs: 1000, avatars: 0 } }
  const run = (over: Record<string, unknown> = {}) => buildExpected({
    before: prod, prod, objectsAfterCopy: after, copyCounts: { 'public.invoices': 5 }, storage: full, ...over,
  } as never)

  it('builds a version 2 manifest from the dump counts, production sums and copied storage', () => {
    const { manifest, missingTables, shortBuckets } = run()
    expect(manifest).toEqual({
      version: 2,
      tables: ['public.invoices'],
      counts: { 'public.invoices': 5 },
      sums: { 'invoices.total_amount': '10.00' },
      digests: { 'public.invoices': 'abc' },
      changed: [],
      storage: { docs: 10, avatars: 0 },
      storageBytes: { docs: 1000, avatars: 0 },
    })
    expect(missingTables).toEqual([])
    expect(shortBuckets).toEqual([])
  })

  it('lists sums and digests that differ before and after the dump', () => {
    const before = { ...prod, sums: { 'invoices.paid_amount': '10.00' }, digests: prod.digests }
    const after2 = { ...prod, sums: { 'invoices.paid_amount': '12.00' } }
    expect(run({ before, prod: after2 }).manifest.changed).toEqual(['sums.invoices.paid_amount'])
    const b2 = { ...prod, digests: { 'public.invoices': 'old' } }
    expect(run({ before: b2 }).manifest.changed).toEqual(['digests.public.invoices'])
  })

  it('records gaps in the manifest so the archive can still be uploaded', () => {
    const p = { ...prod, counts: { ...prod.counts, 'auth.users': 3 } }
    expect(run({ prod: p }).manifest.incomplete).toEqual(['table:auth.users'])
    expect(run().manifest).not.toHaveProperty('incomplete')
  })

  it('reports auth.users missing from the dump', () => {
    const p = { ...prod, counts: { 'public.invoices': 99, 'auth.users': 3 } }
    expect(run({ prod: p }).missingTables).toEqual(['auth.users'])
  })

  it('ignores tables the dump never contains', () => {
    expect(DUMP_EXCLUDED_TABLES).toEqual(['auth.schema_migrations'])
    const p = { ...prod, counts: { 'public.invoices': 99, 'auth.schema_migrations': 7 } }
    expect(run({ prod: p }).missingTables).toEqual([])
  })

  it('flags a bucket copied empty although production has objects', () => {
    expect(run({ storage: { files: { docs: 0, avatars: 0 }, bytes: { docs: 0, avatars: 0 } } }).shortBuckets).toEqual(['docs'])
  })

  it('flags 9 of 10 files copied', () => {
    expect(run({ storage: { files: { docs: 9, avatars: 0 }, bytes: full.bytes } }).shortBuckets).toEqual(['docs'])
  })

  it('tolerates an upload during the copy', () => {
    const afterUp = { objects: { docs: 11, avatars: 0 }, objectBytes: { docs: 1100, avatars: 0 } }
    expect(run({ objectsAfterCopy: afterUp }).shortBuckets).toEqual([])
  })

  it('tolerates a delete during the copy', () => {
    const afterDel = { objects: { docs: 9, avatars: 0 }, objectBytes: { docs: 900, avatars: 0 } }
    const storage = { files: { docs: 9, avatars: 0 }, bytes: { docs: 900, avatars: 0 } }
    expect(run({ objectsAfterCopy: afterDel, storage }).shortBuckets).toEqual([])
  })

  it('flags the same file count with missing bytes', () => {
    expect(run({ storage: { files: full.files, bytes: { docs: 900, avatars: 0 } } }).shortBuckets).toEqual(['docs'])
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

describe('countStorage', () => {
  let dir: string
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('sums file sizes per bucket', () => {
    dir = mkdtempSync(join(tmpdir(), 'storage-'))
    mkdirSync(join(dir, 'docs', 'a'), { recursive: true })
    mkdirSync(join(dir, 'avatars'))
    writeFileSync(join(dir, 'docs', 'one'), '12345')
    writeFileSync(join(dir, 'docs', 'a', 'two'), '123')
    expect(countStorage(dir)).toEqual({ files: { avatars: 0, docs: 2 }, bytes: { avatars: 0, docs: 8 } })
  })
})
