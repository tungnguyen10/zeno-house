#!/usr/bin/env node
// Builds the manifests the restore drill compares. Output never contains counts or amounts.
//
//   expected <work>                 (backup job) rewrites <work>/manifest.json:
//       counts  = rows per COPY block in <work>/db/data.sql (exactly what the dump holds)
//       sums    = money sums read from production by manifest.sql
//       storage / storageBytes = files and bytes copied per bucket under <work>/storage
//       tables  = every table production had, so the drill can tell a lost table from a new empty one
//     reads <work>/manifest.before.json (read before the dump) to list keys that changed during the backup,
//     and <work>/objects-after-copy.json (production counted again after the copy).
//     never exits 1 for `table missing from dump` or `bucket copied short`: it records them in the manifest
//     (`incomplete`) and in <work>/incomplete.txt so the workflow still encrypts and uploads, then fails afterwards.
//   actual <restoreDir> <file.json> (restore drill) adds storage file counts and bytes to the restored-DB manifest.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Tables production has but the dump never contains.
export const DUMP_EXCLUDED_TABLES = ['auth.schema_migrations']

const SCHEMAS = new Set(['public', 'auth'])
const COPY_LINE = /^COPY\s+("?)([^".\s]+)\1\.("?)([^".\s]+)\3\s.*FROM stdin;$/

export function countCopyRows(sqlText) {
  const counts = {}
  let current = null
  for (const line of sqlText.split('\n')) {
    if (current === null) {
      const m = line.match(COPY_LINE)
      if (m) current = { key: `${m[2]}.${m[4]}`, rows: 0, keep: SCHEMAS.has(m[2]) }
      continue
    }
    if (line === '\\.') {
      if (current.keep) counts[current.key] = current.rows
      current = null
    }
    else {
      current.rows++
    }
  }
  return counts
}

export function countStorage(storageDir) {
  const files = {}
  const bytes = {}
  for (const bucket of readdirSync(storageDir).sort()) {
    files[bucket] = 0
    bytes[bucket] = 0
    for (const e of readdirSync(join(storageDir, bucket), { withFileTypes: true, recursive: true })) {
      if (!e.isFile()) continue
      files[bucket]++
      bytes[bucket] += statSync(join(e.parentPath, e.name)).size
    }
  }
  return { files, bytes }
}

export function countFiles(storageDir) {
  return countStorage(storageDir).files
}

// Keys of sums.* and digests.* whose value differs between the read before the dump and the read after it.
export function changedKeys(before, prod) {
  const keys = []
  for (const section of ['sums', 'digests']) {
    const b = before?.[section] ?? {}
    const p = prod?.[section] ?? {}
    for (const name of new Set([...Object.keys(b), ...Object.keys(p)])) {
      if (String(b[name]) !== String(p[name])) keys.push(`${section}.${name}`)
    }
  }
  return keys.sort()
}

// before: manifest.before.json read before the dump;
// prod: manifest.json read after the dump; objectsAfterCopy: { objects, objectBytes } read after the copy.
export function buildExpected({ before, prod, objectsAfterCopy, copyCounts, storage }) {
  const tables = Object.keys(prod.counts ?? {}).sort()
  const missingTables = tables.filter(t => !Object.hasOwn(copyCounts, t) && !DUMP_EXCLUDED_TABLES.includes(t))
  // Production changes during the copy, so the copy must cover the smaller of the two readings.
  const buckets = new Set([
    ...Object.keys(prod.objects ?? {}),
    ...Object.keys(objectsAfterCopy.objects ?? {}),
  ])
  const n = (map, b) => Number(map?.[b] ?? 0)
  const shortBuckets = [...buckets].filter((b) => {
    const files = Math.min(n(prod.objects, b), n(objectsAfterCopy.objects, b))
    const bytes = Math.min(n(prod.objectBytes, b), n(objectsAfterCopy.objectBytes, b))
    return n(storage.files, b) < files || n(storage.bytes, b) < bytes
  }).sort()
  const incomplete = [...missingTables.map(t => `table:${t}`), ...shortBuckets.map(b => `bucket:${b}`)]
  return {
    manifest: {
      version: 2,
      tables,
      counts: copyCounts,
      sums: prod.sums ?? {},
      digests: prod.digests ?? {},
      changed: changedKeys(before, prod),
      storage: storage.files,
      storageBytes: storage.bytes,
      ...(incomplete.length ? { incomplete } : {}),
    },
    missingTables,
    shortBuckets,
  }
}

function readJson(path) {
  if (!existsSync(path)) {
    process.stderr.write(`manifest missing: ${path}\n`)
    process.exit(1)
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  }
  catch {
    // Parse errors would quote file content (counts) into the public log.
    process.stderr.write(`manifest unreadable: ${path}\n`)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, a, b] = process.argv.slice(2)
  if (mode === 'expected' && a) {
    const { manifest, missingTables, shortBuckets } = buildExpected({
      before: readJson(join(a, 'manifest.before.json')),
      prod: readJson(join(a, 'manifest.json')),
      objectsAfterCopy: readJson(join(a, 'objects-after-copy.json')),
      copyCounts: countCopyRows(readFileSync(join(a, 'db', 'data.sql'), 'utf8')),
      storage: countStorage(join(a, 'storage')),
    })
    writeFileSync(join(a, 'manifest.json'), JSON.stringify(manifest))
    for (const key of manifest.changed) process.stderr.write(`changed during backup: ${key}\n`)
    for (const key of missingTables) process.stderr.write(`table missing from dump: ${key}\n`)
    for (const bucket of shortBuckets) process.stderr.write(`bucket copied short: ${bucket}\n`)
    // A gap is flagged, not fatal here: an archive with a flagged gap beats no archive. The workflow fails after upload.
    if (manifest.incomplete) writeFileSync(join(a, 'incomplete.txt'), `${manifest.incomplete.join('\n')}\n`)
    process.exit(0)
  }
  else if (mode === 'actual' && a && b) {
    const manifest = readJson(b)
    const { files, bytes } = countStorage(join(a, 'storage'))
    manifest.storage = files
    manifest.storageBytes = bytes
    writeFileSync(b, JSON.stringify(manifest))
  }
  else {
    process.stderr.write('usage: finalize-manifest.mjs expected <work> | actual <restoreDir> <file.json>\n')
    process.exit(2)
  }
}
